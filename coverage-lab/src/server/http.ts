// Serves the built web page and a small JSON API on the local network.

import { createServer as createSecureServer } from "node:https";
import type { OwnerAccess } from "./access.ts";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { Stations } from "../stations/manager.ts";
import type { Feed } from "../stations/feed.ts";
import { allowedHost } from "./hosts.ts";
import { handleMarkers } from "./markers-api.ts";
import { onlineMaps } from "./online-maps.ts";
import { sendJson } from "./send.ts";
import { pair } from "./pair.ts";
import { positionsByRing, reachExtent } from "../collector/grid.ts";
import { handleStations } from "./stations-api.ts";
import {handleFleet} from "../fleet/api.ts";
import type { Monitor } from "./monitor.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm":"application/wasm",
  ".jpg":"image/jpeg",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

export interface ServerOptions {
  access?: OwnerAccess;
  monitor?: Monitor;
  stations: Stations;
  /** Folder with the built page (index.html and assets). */
  webDir: string;
  now?: () => number;
  /** Host names to answer besides IP addresses, localhost and local-only names (ALLOWED_HOSTS). */
  allowedHosts?: readonly string[];
  log?: (msg: string) => void;
}

const MAX_SPAN_S = 400 * 86400;
/** Two stations side by side: a month at most (it reads every block of both). */
const MAX_PAIR_S = 31 * 86400;

/** Reads and checks ?from=&to= (epoch seconds). */
export function timeSpan(url: URL): { from: number; to: number } | { error: string } {
  const from = Number(url.searchParams.get("from"));
  const to = Number(url.searchParams.get("to"));
  if (!Number.isFinite(from) || !Number.isFinite(to) || !url.searchParams.has("from") || !url.searchParams.has("to")) {
    return { error: "from and to must be epoch seconds" };
  }
  if (to <= from) return { error: "to must be after from" };
  if (to - from > MAX_SPAN_S) return { error: "span too long" };
  return { from: Math.floor(from), to: Math.ceil(to) };
}

/**
 * Sent with every response. The page loads only its own files and talks only to this server; no
 * other site may frame it (so nobody can trick a click on Remove or Pause through a frame of it).
 * React sets styles through the DOM, which style-src doesn't restrict.
 */
const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' data: blob:; font-src 'self'; " +
    "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

/** Services the 3D map streams from, directly to the browser and only once the user starts it. */
const MAP_IMAGES = " https://tiles.maps.eox.at https://ibasemaps-api.arcgis.com https://server.arcgisonline.com https://tiles.mapterhorn.com";
const MAP_HOSTS = " https://tiles.openfreemap.org https://tiles.overturemaps.org https://stac.overturemaps.org" + MAP_IMAGES;

export function createAppServer(options: ServerOptions): Server {
  const webDir = resolve(options.webDir);
  const now = options.now ?? (() => Date.now() / 1000);
  const scaleCache = new Map<string, { at: number; km: number | null }>();
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const log = options.log ?? ((msg: string) => console.error(msg));

  // Nothing a request does may stop the server: every error ends as a response.
  const listener = (req: IncomingMessage, res: ServerResponse) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    if (onlineMaps())
      res.setHeader("content-security-policy", SECURITY_HEADERS["content-security-policy"]!.replace("connect-src 'self'", "connect-src 'self'" + MAP_HOSTS).replace("img-src 'self'", "img-src 'self'" + MAP_IMAGES));
    // Off by default. Remote tiles require both operator opt-in and a per-view session key.
    if(process.env.CL_ATLAS_REMOTE==="1"){
      const net=" https://tile.googleapis.com https://api.cesium.com https://assets.cesium.com https://assets.ion.cesium.com";
      res.setHeader("content-security-policy",String(res.getHeader("content-security-policy"))
        .replace("connect-src 'self'", "connect-src 'self'"+net).replace("img-src 'self'", "img-src 'self'"+net));
    }
    handle(req, res).catch((e: unknown) => {
      log(`request ${req.method} ${(req.url ?? "").split("?")[0]?.slice(0, 200)} failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
      if (!res.headersSent) json(res, 500, { error: "something went wrong; the server log says what" });
      else res.destroy();
    });
  };
  return options.access?.tls ? createSecureServer(options.access.tls, listener) : createServer(listener);

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!allowedHost(req.headers.host, options.allowedHosts)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }).end(
        `This server doesn't answer to the name "${String(req.headers.host).slice(0, 100)}". ` +
          "Use its IP address, or add the name to ALLOWED_HOSTS.",
      );
      return;
    }
    let url: URL;
    let path: string;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
      path = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    if (options.access && await options.access.handle(req, res, url)) return;
    const sharePort = req.headers.host?.match(/:(\d+)$/)?.[1] ?? (options.access?.tls ? "443" : "80");
    const sharing = req.headers.cookie?.split(";").some(v => v.trim() === "cl_share_" + sharePort + "=1");
    if (sharing && url.pathname.startsWith("/api/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 403, { error: "Exit privacy mode to edit settings." });
      url.searchParams.set("mask", "1");
      url.searchParams.delete("aircraft");
      if (url.pathname.startsWith("/api/stations/") && url.pathname !== "/api/stations/demo")
        return json(res, 403, { error: "Unavailable in privacy mode." });
      if (url.pathname === "/api/stations") {
        const stations = options.stations.statuses().map((s, i) => ({
          ...s,
          name: "Station " + (i + 1),
          feeds: s.feeds.map(f => ({
            id: f.id, type: f.type, state: f.state, format: f.format, bytesPerSecond: f.bytesPerSecond,
            aircraft: f.aircraft, pinned: f.pinned, diskBytes: f.diskBytes, feed: { ok: f.feed.ok }, address: "••••",
            saveError: f.saveError ? { since: f.saveError.since, message: "" } : undefined,
          })),
        }));
        return json(res, 200, { locked: true, showAircraft: false, stations, saving: options.stations.saving(),
          demo: options.stations.demoStatus(), timeZone: options.stations.timeZone() });
      }
    }
    if(url.pathname.startsWith("/api/fleet/"))return handleFleet(req,res,url,options.stations,options.monitor);
    const changed = () => req.method !== "GET" && req.method !== "HEAD" && res.statusCode < 300;
    if (await handleStations(req, res, url, options.stations, log)) {
      if (changed() && url.pathname !== "/api/stations/test") options.monitor?.update?.();
      return;
    }

    // Everything else under /api/ is about one feed of one station: ?station=<id>&feed=<type>.
    // Without feed, the station's first; without station, the first station's.
    let feed: Feed | undefined;
    if (url.pathname.startsWith("/api/")) {
      const id = url.searchParams.get("station");
      const type = url.searchParams.get("feed");
      feed = options.stations.resolve(id, type);
      if (!feed) {
        if (!id && !options.stations.hasStations) json(res, 404, { error: "no stations yet", noStations: true });
        else json(res, 404, { error: type ? "no such feed" : "no such station" });
        return;
      }
    }

    if (url.pathname.startsWith("/api/markers")) {
      await handleMarkers(req, res, url, feed!.store, now(), options.stations.locked, log);
      if (changed()) options.monitor?.update?.();
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }

    if (url.pathname === "/api/insights" || url.pathname === "/api/insights/change") {
      const observer = options.monitor?.records.get(feed!);
      if (!observer || !observer.result.updated) return json(res, 503, { error: "Analysis warming up" });
      if (url.pathname === "/api/insights") return sendJson(req, res, 200, observer.result);
      const id = Number(url.searchParams.get("id"));
      const days = Number(url.searchParams.get("days") ?? 2);
      if (!Number.isSafeInteger(id) || id <= 0 || (days !== 2 && days !== 7)) return json(res, 400, { error: "Invalid comparison" });
      const change = observer.lookup(id, days, Math.floor(now()));
      if (!change) return json(res, 404, { error: "No such marker" });
      return sendJson(req, res, 200, change);
    }
    if (url.pathname === "/api/live") {
      const t = now();
      let scale = scaleCache.get(feed!.id);
      if (!scale || t - scale.at > 60) {
        // How far the last day reached, leaving out stray positions far beyond the rest.
        const { km } = reachExtent(positionsByRing(feed!.history.window(t - 86400, t).cells, (c) => c.positions));
        scale = { at: t, km: km || null };
        scaleCache.set(feed!.id, scale);
      }
      const windowSeconds = Number(url.searchParams.get("window") ?? 600);
      // The aircraft themselves only when asked for and allowed (SHOW_AIRCRAFT); the count always.
      const aircraft = url.searchParams.get("aircraft") === "1" && options.stations.showAircraft;
      sendJson(req, res, 200, { ...feed!.live.snapshot(t, windowSeconds, { aircraft }), scaleKm: scale.km });
      return;
    }
    if (url.pathname.startsWith("/api/history/")) {
      const send = (status: number, body: unknown) => sendJson(req, res, status, body);
      try {
        if (url.pathname === "/api/history/range") return send(200, feed!.history.range());
        const span = timeSpan(url);
        if ("error" in span) return send(400, span);
        if (url.pathname === "/api/history/series") return send(200, feed!.history.series(span.from, span.to));
        if (url.pathname === "/api/history/distance") return send(200, feed!.history.distance(span.from, span.to));
        if (url.pathname === "/api/history/window") return send(200, feed!.history.window(span.from, span.to));
        if (url.pathname === "/api/history/altitude") return send(200, feed!.history.altitude(span.from, span.to));
        if (url.pathname === "/api/history/low") return send(200, feed!.history.low(span.from, span.to));
        if (url.pathname === "/api/history/pair") {
          // The station on show against another station's feed of the same type, over the time both recorded.
          if (span.to - span.from > MAX_PAIR_S) return send(400, { error: "span too long" });
          const otherId = url.searchParams.get("other");
          const other = otherId ? options.stations.resolve(otherId, feed!.type) : undefined;
          if (!other) return send(404, { error: "no such station to compare with" });
          if (other === feed) return send(400, { error: "pick another station" });
          return send(200, pair(feed!.history, other.history, span.from, span.to, { a: feed!.receiverPosition, b: other.receiverPosition }));
        }
      } catch (e) {
        log(`${url.pathname} failed: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
        return send(500, { error: "couldn't read the history; the server log says why" });
      }
    }
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: "not found" }));
      return;
    }

    // Static files; anything unknown gets index.html so client-side routes work.
    let file = normalize(join(webDir, path));
    if (file !== webDir && !file.startsWith(webDir + sep)) {
      res.writeHead(400).end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(webDir, "index.html");
    if (!existsSync(file)) {
      res.writeHead(503, { "content-type": "text/plain" }).end("The web page hasn't been built. Run: npm run build");
      return;
    }
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    const immutable = file.includes(`${sep}assets${sep}`);
    res.writeHead(200, {
      "content-type": type,
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).on("error", () => res.destroy()).pipe(res);
  }
}
