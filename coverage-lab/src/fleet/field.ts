// Local field measurements and read-only access to the optional site DEM.
import { createHmac, randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { existsSync, readFileSync, createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Stations } from "../stations/manager.ts";
import type { Feed } from "../stations/feed.ts";
import { checkSameOrigin, HttpError, readJson } from "../server/markers-api.ts";
import { esriKeyless, onlineMaps } from "../server/online-maps.ts";
import { sendJson } from "../server/send.ts";
import { manual, setting, put } from "./tracks.ts";
import { distanceBearing } from "../collector/geo.ts";
import type DB from "better-sqlite3";
type Sample = {
  t: number;
  cpu: number | null;
  rss: number;
  bps: number | null;
  bytes: number;
  lat: number;
  ok: boolean;
  last: number | null;
  pid: number;
  n: number;
  map?: number;
  study?: number;
  report?: number;
};
type Plan = { start: number; days: number };
const file = (f: Feed, s: string) => join(dirname(f.store.db.name), s);
const atlasFiles = {
  context: "context.geojson.gz",
  near: "near.geojson.gz",
  far: "far.geojson.gz",
  ortho: "ortho.jpeg",
  overview: "overview.jpeg",
} as const;
function atlasMetadata(f: Feed, key: "imagery" | "vectors") {
  const name = file(f, key + ".json");
  if (!existsSync(name)) return null;
  try {
    const data = JSON.parse(readFileSync(name, "utf8"));
    return key === "imagery"
      ? { date: data.date, bounds: data.bounds, license: data.license }
      : { counts: data.counts, generated: data.generated };
  } catch {
    return null;
  }
}
const bytes = (db: DB.Database) =>
  Number(db.pragma("page_size", { simple: true })) *
  Number(db.pragma("page_count", { simple: true }));
const prepared = new WeakSet<DB.Database>();
function prepare(f: Feed) {
  const db = f.store.db;
  if (prepared.has(db)) return;
  db.exec(
    "CREATE TABLE IF NOT EXISTS campaign(t INTEGER PRIMARY KEY, sample TEXT NOT NULL)",
  );
  const seed = file(f, "campaign.ndjson");
  if (!setting<Plan | null>(db, "campaign", null) && existsSync(seed)) {
    const rows: Sample[] = readFileSync(seed, "utf8")
      .trim()
      .split(/\r?\n/)
      .flatMap((x) => {
        try {
          return [JSON.parse(x)];
        } catch {
          return [];
        }
      });
    if (rows.length)
      db.transaction(() => {
        const stmt = db.prepare("INSERT OR IGNORE INTO campaign VALUES(?,?)");
        for (const row of rows) stmt.run(row.t, JSON.stringify(row));
        put(db, "campaign", { start: rows[0]!.t, days: 30 });
      })();
  }
  prepared.add(db);
}
const timings = new WeakMap<
  DB.Database,
  { map?: number; study?: number; report?: number }
>();
export function measured(
  db: DB.Database,
  k: "map" | "study" | "report",
  ms: number,
) {
  if (Number.isFinite(ms) && ms >= 0 && ms < 600000)
    timings.set(db, { ...timings.get(db), [k]: +ms.toFixed(2) });
}
export function campaign(stations: Stations, log: (s: string) => void) {
  let cpu = process.cpuUsage(),
    since = performance.now();
  function tick() {
    const now = Math.floor(Date.now() / 1000),
      diff = process.cpuUsage(cpu),
      elapsed = performance.now() - since;
    cpu = process.cpuUsage();
    since = performance.now();
    const feeds = stations.feeds();
    for (const f of feeds)
      try {
        if (
          f.status().address.startsWith("demo:") ||
          stations.saving()?.stopped
        )
          continue;
        const db = f.store.db;
        prepare(f);
        const plan = setting<Plan | null>(db, "campaign", null);
        if (!plan || now >= plan.start + plan.days * 86400) continue;
        const t = performance.now();
        const result = db
          .prepare(
            "SELECT finish FROM flight_chunks ORDER BY start DESC LIMIT 1",
          )
          .get() as { finish: number } | undefined;
        const lat = performance.now() - t,
          status = f.status();
        const ok = !!(
          status.state === "recording" &&
          status.feed.ok &&
          f.tracks.near.length &&
          !status.saveError &&
          !f.tracks.failure &&
          f.tracks.source &&
          Math.abs(now - f.tracks.source) < 21 &&
          result &&
          now - result.finish < 35
        );
        const row: Sample = {
          t: now,
          cpu:
            elapsed < 1000
              ? null
              : +((diff.system + diff.user) / 10 / elapsed).toFixed(3),
          rss: process.memoryUsage().rss,
          bytes: bytes(db),
          bps: status.bytesPerSecond ?? null,
          lat: +lat.toFixed(4),
          pid: process.pid,
          last: result?.finish ?? null,
          ok,
          n: feeds.length,
          ...timings.get(db),
        };
        db.prepare("INSERT OR IGNORE INTO campaign VALUES(?,?)").run(
          now,
          JSON.stringify(row),
        );
        timings.delete(db);
      } catch {
        log("Performance sample unavailable");
      }
  }
  const first = setTimeout(tick, 15000),
    timer = setInterval(tick, 60000);
  return () => {
    clearInterval(timer);
    clearTimeout(first);
  };
}
const quant = (xs: number[], q: number) =>
  xs.length
    ? xs.sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * q) - 1)]!
    : null;
export function forecast(a: Sample[]) {
  let gaps = 0,
    restarts = 0,
    recoveries = 0,
    span = 0,
    delta = 0;
  const rates: number[] = [];
  for (let i = 1; i < a.length; i++) {
    const x = a[i - 1]!,
      y = a[i]!,
      dt = y.t - x.t;
    if (dt > 95) gaps += dt - 60;
    if (y.pid !== x.pid) restarts++;
    if (y.ok && !x.ok) recoveries++;
  }
  // Use disjoint complete hourly intervals, or provisional ten-minute intervals for a short campaign.
  const unit = a.length >= 180 ? 3600 : 600;
  let p = 0;
  for (let i = 1; i < a.length; i++) {
    const x = a[p]!,
      y = a[i]!,
      dt = y.t - x.t;
    if (dt < unit) continue;
    if (dt <= unit + 95 && i - p >= (unit / 60) * 0.85 && y.bytes >= x.bytes) {
      span += dt;
      delta += y.bytes - x.bytes;
      rates.push(((y.bytes - x.bytes) * 86400) / dt);
    }
    p = i;
  }
  const stats = (
    k: "cpu" | "rss" | "bps" | "lat" | "map" | "report" | "study",
  ) => {
    const values = a
      .map((v) => v[k])
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    return {
      n: values.length,
      p50: quant(values, 0.5),
      p95: quant(values, 0.95),
    };
  };
  return {
    samples: a.length,
    first: a[0]?.t,
    last: a.at(-1)?.t,
    successful: a.filter((x) => x.ok).length,
    gaps,
    restarts,
    recoveries,
    span,
    unit,
    windows: rates.length,
    daily: span ? (delta * 86400) / span : null,
    low: rates.length >= 3 ? quant(rates, 0.1) : null,
    high: rates.length >= 3 ? quant(rates, 0.9) : null,
    metrics: {
      cpu: stats("cpu"),
      rss: stats("rss"),
      bps: stats("bps"),
      lat: stats("lat"),
      map: stats("map"),
      study: stats("study"),
      report: stats("report"),
    },
    trend: a
      .filter((_, i) => i % Math.ceil(a.length / 100) === 0)
      .map((r) => [r.t, r.bytes, r.rss, r.cpu]),
  };
}
function storage(f: Feed, days: number) {
  prepare(f);
  const db = f.store.db,
    plan = setting<Plan | null>(db, "campaign", null);
  const a = (
    db
      .prepare("SELECT sample FROM campaign WHERE t>=? ORDER BY t")
      .all(Math.floor(Date.now() / 1000) - 86400 * days) as { sample: string }[]
  ).map((x) => JSON.parse(x.sample) as Sample);
  return {
    plan,
    bytes: bytes(db),
    atlas: Object.values(atlasFiles).reduce(
      (n, key) =>
        n + (existsSync(file(f, key)) ? statSync(file(f, key)).size : 0),
      0,
    ),
    terrain: existsSync(file(f, "terrain.bin"))
      ? statSync(file(f, "terrain.bin")).size
      : 0,
    ...forecast(a),
  };
}
export type StorageInfo = ReturnType<typeof storage>;
export type Grid = {
  left: number;
  top: number;
  scale: number;
  n: number;
  res: number;
  offset: number;
};
type Fix = { t: number; lat: number; lon: number };
/**
 * Direction of travel in degrees from recent positions, oldest first. Null when the aircraft has not
 * moved far enough in the last minute for the direction to mean anything.
 */
export function headingOf(fixes: Fix[]): number | null {
  const last = fixes.at(-1);
  if (!last) return null;
  for (let i = fixes.length - 2; i >= 0; i--) {
    const a = fixes[i]!;
    if (last.t - a.t > 60) break;
    const { km, bearing } = distanceBearing(a, last);
    if (km >= 0.2) return Math.round(bearing) % 360;
  }
  return null;
}
// Lets the map count an aircraft heard by two stations once. It changes with every start and
// cannot be turned back into the aircraft's address.
const salt = randomBytes(16);
const alias = (addr: number) => createHmac("sha256", salt).update(String(addr)).digest("base64url").slice(0, 10);

export function fieldInfo(f: Feed, show: boolean) {
  const prefs = f.tracks.prefs;
  // Some receivers publish a position rounded to about 1 km. An exact one typed by the user wins then.
  const typed = manual(prefs), published = f.receiverPosition;
  const rounded = !!published && [published.lat, published.lon].every((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6);
  const loc =
    (rounded ? typed : null) ?? published ?? typed ?? f.tracks.near.at(-1)?.origin ?? null;
  const record = existsSync(file(f, "field-site.json"))
    ? JSON.parse(readFileSync(file(f, "field-site.json"), "utf8"))
    : null;
  const linked = !!(
    record?.origin &&
    loc &&
    distanceBearing(record.origin, loc).km < 0.05
  );
  const grids: Grid[] =
    linked &&
    existsSync(file(f, "terrain.json")) &&
    existsSync(file(f, "terrain.bin"))
      ? JSON.parse(readFileSync(file(f, "terrain.json"), "utf8")).grids
      : [];
  const at = f.tracks.near.at(-1);
  const types = { baro: 0, geom: 0, ground: 0, unknown: 0 };
  const live = new Map<
    number,
    { key: string; lat: number; lon: number; ft: number | null; type: string; heading: number | null }
  >();
  const now = Date.now() / 1000;
  for (const frame of f.tracks.near.slice(-15)) {
    for (const p of frame.points) {
      types[p[10] ?? "unknown"]++;
      if (show && now - p[1] <= 10 && p[6] !== null && p[7] !== null)
        live.set(p[0], {
          key: "",
          lat: p[6],
          lon: p[7],
          ft: p[4],
          type: p[10] ?? "unknown",
          heading: null,
        });
    }
  }
  if (live.size) {
    const fixes = new Map<number, Fix[]>();
    for (const frame of f.tracks.near) {
      if (frame.t < now - 75) continue;
      for (const p of frame.points) {
        if (!live.has(p[0]) || p[6] === null || p[7] === null) continue;
        const list = fixes.get(p[0]) ?? [];
        if (list.at(-1)?.t !== p[1]) list.push({ t: p[1], lat: p[6], lon: p[7] });
        fixes.set(p[0], list);
      }
    }
    for (const [addr, a] of live) {
      a.key = alias(addr);
      a.heading = headingOf(fixes.get(addr) ?? []);
    }
  }
  return {
    loc,
    online: onlineMaps(),
    esriKeyless: esriKeyless(),
    grids,
    atlas: linked
      ? {
          imagery: atlasMetadata(f, "imagery"),
          vectors: atlasMetadata(f, "vectors"),
          cloud: process.env.CL_ATLAS_REMOTE === "1",
        }
      : null,
    height: prefs.height.trim()
      ? Number(prefs.height)
      : linked
        ? Number(record.height)
        : null,
    estimated: linked && !prefs.height,
    types,
    at: at?.t,
    live: Array.from(live.values()),
  };
}
export type FieldInfo = ReturnType<typeof fieldInfo>;
export async function field(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  stations: Stations,
) {
  const path = url.pathname.slice(11);
  if (!["field", "dem", "storage", "atlas"].includes(path)) return false;
  const p = url.searchParams,
    f = stations.feeds().find((x) => x.id === p.get("id"));
  if (!f) throw new HttpError(404, "station");
  const send = (v: unknown) => {
    sendJson(req, res, 200, v);
    return true;
  };
  if (path === "storage") {
    if (req.method === "GET")
      return send(storage(f, p.get("days") === "7" ? 7 : 30));
    if (req.method !== "POST" || stations.locked)
      throw new HttpError(403, "locked");
    checkSameOrigin(req);
    const body = await readJson(req, 1024);
    if (!stations.feeds().includes(f)) throw new HttpError(409, "station");
    if (typeof body.map === "number") measured(f.store.db, "map", body.map);
    else if (
      [7, 30, 0].includes(Number(body.days)) &&
      typeof body.days === "number"
    ) {
      prepare(f);
      put(f.store.db, "campaign", {
        start: Math.floor(Date.now() / 1000),
        days: body.days,
      });
    } else throw new HttpError(400, "days");
    return send({ ok: true });
  }
  if (req.method !== "GET" || p.has("mask")) throw new HttpError(403, "locked");
  const site = fieldInfo(f, stations.showAircraft && !p.has("hide"));
  if (path === "field") return send(site);
  if (path === "atlas") {
    const item = p.get("part") || "";
    if (!site.atlas || !Object.hasOwn(atlasFiles, item))
      throw new HttpError(404, "atlas");
    const key = atlasFiles[item as keyof typeof atlasFiles],
      src = file(f, key);
    if (!existsSync(src)) throw new HttpError(404, "atlas");
    const stream = createReadStream(src);
    res.writeHead(200, {
      "cache-control": "private, no-store",
      ...(key.endsWith(".gz")
        ? { "content-type": "application/geo+json", "content-encoding": "gzip" }
        : { "content-type": "image/jpeg" }),
    });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
    return true;
  }
  if (!site.grids.length) throw new HttpError(404, "terrain");
  const stream = createReadStream(file(f, "terrain.bin"));
  res.writeHead(200, {
    "content-type": "application/octet-stream",
    "cache-control": "no-store",
  });
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
  return true;
}
