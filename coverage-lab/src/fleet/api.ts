import type { IncomingMessage, ServerResponse } from "node:http";
import { Worker } from "node:worker_threads";
import type { Feed } from "../stations/feed.ts";
import type { Stations } from "../stations/manager.ts";
import type { Monitor } from "../server/monitor.ts";
import { checkSameOrigin, HttpError, readJson } from "../server/markers-api.ts";
import { sendJson } from "../server/send.ts";
import {
  defaults,
  freshness,
  manual,
  profile,
  put,
  setting,
  type Profile,
} from "./tracks.ts";
import { metrics } from "./study.ts";
import { field, measured } from "./field.ts";
import {
  channelState,
  policy,
  validatePolicy,
  localChannelCheck,
} from "./policy.ts";
import type { Work, Result } from "./worker.ts";
import { DAY, type Report } from "../server/analysis.ts";
import {
  listDocuments,
  manageDocument,
  persistPolicy,
  sendDocument,
} from "./documents.ts";
export { scheduled } from "./documents.ts";

let workers = 0;
export async function runWork(job: Work) {
  if (workers >= 3) throw new HttpError(429, "busy");
  workers++;
  try {
    return await new Promise<Result | Report[]>((resolve, reject) => {
      const worker = new Worker(
        new URL(
          import.meta.url.endsWith(".js") ? "./worker.js" : "./worker.ts",
          import.meta.url,
        ),
        {
          workerData: { fleet: job },
          resourceLimits: { maxOldGenerationSizeMb: 512 },
        },
      );
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new HttpError(422, "limit"));
      }, 60000);
      worker.on("error", () => reject(new HttpError(500, "study")));
      worker.on("exit", () => {
        clearTimeout(timer);
        reject(new HttpError(500, "worker"));
      });
      worker.on("message", (m) =>
        m.error ? reject(new HttpError(422, m.error)) : resolve(m.data),
      );
    });
  } finally {
    workers--;
  }
}
const recent = new WeakMap<
  Feed,
  { t: number; metric: ReturnType<typeof metrics>; spark: (number | null)[] }
>();
function snapshot(
  feed: Feed,
  monitor: Monitor | undefined,
  t: number,
  mask: boolean,
  slot: number,
) {
  const status = feed.status(),
    live = feed.live.snapshot(t, 600),
    tr = feed.tracks,
    db = feed.store.db;
  const last = live.feed.lastOk,
    valid = last !== undefined && t - last <= 20;
  const state =
    status.state === "paused"
      ? "paused"
      : live.feed.reason?.includes("Stale") || (live.feed.ok && !valid)
        ? "stale"
        : freshness(t, tr.source, valid && live.feed.ok);
  const ok = state === "fresh";
  const stats =
    ok && live.stats && t - live.stats.time < 100 ? live.stats : null;
  const obs = monitor?.records.get(feed);
  let item = recent.get(feed);
  if (!item || t - item.t >= 5) {
    const near = tr.near.filter((f) => t - f.t <= 600);
    const spark = Array.from({ length: 20 }, (_, i) => {
      const fs = near.filter(
        (f) => t - f.t >= i * 30 && t - f.t < (i + 1) * 30,
      );
      return fs.length >= 15
        ? fs.reduce((n, f) => n + f.points.length, 0) / fs.length
        : null;
    }).reverse();
    item = { t, metric: metrics(near.flatMap((f) => f.points)), spark };
    recent.set(feed, item);
  }
  const disk = db
    .prepare(
      "SELECT min(start) first,max(finish) last,sum(n) points,sum(length(payload)) bytes FROM flight_chunks WHERE start>=?",
    )
    .get(t - DAY) as {
    first: number | null;
    last: number | null;
    points: number | null;
    bytes: number | null;
  };
  const first = (
    db.prepare("SELECT min(start) first FROM flight_chunks").get() as {
      first: number | null;
    }
  ).first;
  const signals = stats?.strongSignals,
    noise = stats?.noiseDbfs,
    signal = stats?.signalDbfs;
  return {
    id: feed.id,
    slot,
    prefs: mask ? defaults : tr.prefs,
    state,
    saving: ok && !status.saveError && !tr.failure,
    empty: ok && live.aircraftCount === 0,
    age: last ? Math.max(0, t - last) : null,
    sourceAge: tr.source ? Math.max(0, t - tr.source) : null,
    today: ok ? feed.today : null,
    aircraft: ok ? live.aircraftCount : null,
    rate: stats?.messagesValid != null ? stats.messagesValid / 60 : null,
    gain: stats?.gainDb ?? null,
    noise: noise ?? null,
    signal: signal ?? null,
    snr: noise != null && signal != null ? signal - noise : null,
    strong:
      signals != null && stats?.messagesValid
        ? (signals * 100) / stats.messagesValid
        : null,
    uptime:
      ok && feed.receiverStartedAt && feed.receiverStartedAt <= t
        ? t - feed.receiverStartedAt
        : null,
    positions: ok ? live.positionsLastMinute : null,
    metric: ok ? item.metric : null,
    spark: item.spark,
    events: obs?.result.events ?? [],
    active: obs?.result.events.filter((e) => !e.end).length ?? null,
    disk,
    first,
    transfer: ok ? status.bytesPerSecond : null,
    duplicates: tr.duplicate,
    quiet: !!obs?.result.quiet,
    trackError: tr.failure,
    version: mask ? null : status.version,
    errors: [...(obs?.deliveryErrors ?? [])],
    policy: policy(feed),
    usual: obs?.usual ?? null,
    best: obs?.best ?? null,
    scheduled: setting<Report[]>(db, "scheduled", []).map((r) => ({
      weekly: r.weekly,
      start: r.start,
      end: r.end,
      positions: r.positions,
    })),
  };
}
export type Overview = ReturnType<typeof snapshot>;
export type LabRecord = {
  id: number;
  t: number;
  stop: number;
  category: string;
  marker: number;
  photo: number;
  detail: {
    title: string;
    before: string;
    after: string;
    notes: string;
    second: string;
    reference: string;
    kind: string;
  };
};
function text(v: unknown, n = 140) {
  return typeof v === "string" ? v.trim().slice(0, n) : "";
}
export function validateProfile(raw: Record<string, unknown>): Profile {
  const result = { ...defaults };
  for (const k of Object.keys(defaults) as (keyof Profile)[])
    result[k] = text(raw[k], k === "notes" ? 2000 : 100);
  if ((result.lat || result.lon) && !manual(result))
    throw new HttpError(400, "location");
  if (!["fixed", "auto", "unknown"].includes(result.mode))
    throw new HttpError(400, "mode");
  for (const key of ["height", "length"] as const)
    if (result[key] && !(+result[key] >= 0 && +result[key] < 10000))
      throw new HttpError(400, "number");
  return result;
}
export function records(feed: Feed, mask: boolean) {
  const rows = feed.store.db
    .prepare(
      "SELECT id,t,stop,category,detail,marker,photo IS NOT NULL AS photo FROM lab_events ORDER BY t DESC LIMIT 500",
    )
    .all() as (Omit<LabRecord, "detail"> & { detail: string })[];
  return rows.map((x) => ({
    ...x,
    photo: mask ? 0 : x.photo,
    detail: mask
      ? {
          title: "",
          before: "",
          after: "",
          notes: "",
          kind: "",
          second: "",
          reference: "",
        }
      : JSON.parse(x.detail),
  })) as LabRecord[];
}
export function saveEvent(feed: Feed, input: Record<string, unknown>) {
  const t = Number(input.t),
    stop = Number(input.stop);
  const category = text(input.category);
  const detail = {
    title: text(input.title, 110),
    notes: text(input.notes, 2000),
    before: text(input.before, 1800),
    after: text(input.after, 1800),
    second: text(input.second),
    reference: text(input.reference),
    kind: text(input.kind),
  };
  if (
    !Number.isSafeInteger(t) ||
    !Number.isSafeInteger(stop) ||
    t < 1 ||
    t > Date.now() / 1e3 + 86400 ||
    stop < t ||
    stop - t > 31 * DAY ||
    !detail.title ||
    !["experiment", "maintenance", "configuration"].includes(category)
  )
    throw new HttpError(400, "period");
  const photo =
    typeof input.photo === "string" &&
    input.photo.startsWith("data:image/png;base64,")
      ? Buffer.from(input.photo.slice(22), "base64")
      : null;
  if (
    input.photo &&
    (!photo ||
      photo.length > 3000000 ||
      photo.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
  )
    throw new HttpError(400, "photo");
  const db = feed.store.db;
  return db.transaction(() => {
    const kind = [
      "gain",
      "antenna",
      "cable",
      "filter",
      "sdr",
      "location",
    ].includes(detail.kind)
      ? detail.kind
      : "other";
    const marker = feed.store.addMarker({
      time: t,
      kind,
      label: detail.title,
      notes: detail.notes || null,
    });
    const row = db
      .prepare(
        "INSERT INTO lab_events(t,stop,category,detail,photo,marker) VALUES(?,?,?,?,?,?)",
      )
      .run(t, stop, category, JSON.stringify(detail), photo, marker.id);
    return { id: Number(row.lastInsertRowid), marker: marker.id };
  })();
}
export function query(url: URL, stations: Stations, t: number) {
  const p = url.searchParams;
  const number = (k: string, fallback: number) =>
    p.has(k) ? Number(p.get(k)) : fallback;
  const q = {
    from: number("from", t - 3600),
    to: Math.min(t + 1, number("to", t)),
    low: number("low", -2000),
    high: number("high", 100000),
    min: number("min", 0),
    max: number("max", 1301),
    step: number("step", 15),
    direct: p.has("direct"),
    private: p.has("mask") || !stations.showAircraft,
    replay: p.has("replay"),
    ref: p.has("ref"),
    zone: stations.timeZone().zone,
  };
  if (
    !Object.values(q).every(
      (x) => typeof x !== "number" || Number.isFinite(x),
    ) ||
    q.from <= 0 ||
    q.from >= q.to ||
    q.to - q.from > 32 * DAY ||
    q.low >= q.high ||
    q.min < 0 ||
    q.max <= q.min ||
    ![5, 10, 15, 30, 45].includes(q.step)
  )
    throw new HttpError(400, "period");
  return q;
}
export async function handleFleet(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  stations: Stations,
  monitor?: Monitor,
) {
  const path = url.pathname.slice(11),
    t = Math.floor(Date.now() / 1000),
    p = url.searchParams,
    mask = p.has("mask");
  const send = (value: unknown, status = 200) =>
    sendJson(req, res, status, value);
  try {
    if (await field(req, res, url, stations)) return;
    const feeds = stations.feeds();
    if (req.method === "GET" && path === "health") {
      const list = feeds.map((f, i) => ({
        slot: i + 1,
        state: f.status().state,
        age:
          f.tracks.source && f.status().feed.ok && f.tracks.near.length
            ? Math.max(0, Date.now() / 1000 - f.tracks.source)
            : null,
        saved: f.tracks.last || null,
        failed: f.tracks.failure || !!f.status().saveError,
      }));
      const healthy =
        list.length > 0 &&
        !stations.saving()?.stopped &&
        list.every(
          (x) =>
            x.age !== null &&
            x.age < 21 &&
            !x.failed &&
            x.saved &&
            t - x.saved < 35 &&
            x.state === "recording",
        );
      return send(
        {
          healthy,
          time: t,
          stations: list,
          uptime: process.uptime(),
          rss: process.memoryUsage().rss,
        },
        healthy ? 200 : 503,
      );
    }
    if (req.method === "GET" && path === "overview") {
      return send({
        time: t,
        channels: channelState(),
        sites: feeds.map((f, i) => snapshot(f, monitor, t, mask, i + 1)),
        retention:
          process.env.CONFIRM_RETENTION === "yes"
            ? Number(process.env.TRACK_RETENTION_DAYS) || 0
            : 0,
      });
    }
    if (req.method === "GET" && (path === "study" || path === "report")) {
      const ids = p.get("ids")?.split(",") ?? [];
      if (!ids.length || ids.length > 12 || new Set(ids).size !== ids.length)
        throw new HttpError(400, "stations");
      const chosen = ids.map((id) => {
        const f = feeds.find((a) => a.id === id);
        if (!f) throw new HttpError(404, "station");
        return f;
      });
      const q = query(url, stations, t);
      if (
        q.ref &&
        (chosen.length < 2 ||
          chosen[0]!.status().address === chosen[1]!.status().address ||
          (chosen[0]!.receiverStartedAt &&
            chosen[0]!.receiverStartedAt === chosen[1]!.receiverStartedAt))
      )
        q.ref = false;
      if (
        chosen.some((f) => f.status().address.startsWith("demo:")) &&
        chosen.some((f) => !f.status().address.startsWith("demo:"))
      )
        throw new HttpError(400, "mixed");
      const start = performance.now();
      const result = await runWork({
        files: chosen.map((f) => f.store.db.name),
        query: q,
        reports: path === "report",
      });
      const elapsed = performance.now() - start;
      for (const f of chosen)
        measured(f.store.db, path === "report" ? "report" : "study", elapsed);
      return send(result);
    }
    const f = feeds.find((v) => v.id === p.get("id"));
    if (!f) throw new HttpError(404, "station");
    const db = f.store.db;
    if (req.method === "GET") {
      if (path === "records") return send(records(f, mask));
      if (path === "archive") return send(setting(db, "scheduled", []));
      if (path === "files") return send(listDocuments(f));
      if (path === "file") return await sendDocument(f, p, res);
      if (path === "photo" && !mask) {
        const row = db
          .prepare("SELECT photo FROM lab_events WHERE id=?")
          .get(+p.get("event")!) as { photo: Buffer | null } | undefined;
        if (!row?.photo) throw new HttpError(404, "missing");
        res.writeHead(200, {
          "Content-Type": "image/png",
          "cache-control": "no-store",
        });
        res.end(row.photo);
        return;
      }
      throw new HttpError(404, "missing");
    }
    if (req.method !== "POST" || stations.locked || mask)
      throw new HttpError(403, "locked");
    checkSameOrigin(req);
    const input = await readJson(req, path === "records" ? 4300000 : 16384);
    if (!stations.feeds().includes(f)) throw new HttpError(409, "station");
    if (path === "records") send(saveEvent(f, input));
    else if (path === "files") {
      if (stations.saving()?.stopped) throw new HttpError(507, "storage");
      await manageDocument(f, input, t, stations.timeZone().zone);
      send({ ok: true });
    } else if (path === "channel-check") {
      if (
        typeof input.channel !== "string" ||
        !Object.hasOwn(channelState(), input.channel)
      )
        throw new HttpError(400, "channel");
      return send({
        ok: await localChannelCheck(input.channel),
        simulated: true,
      });
    } else if (path === "profile") {
      const before = profile(db),
        after = validateProfile(input);
      db.transaction(() => {
        if (JSON.stringify(before) !== JSON.stringify(after))
          saveEvent(f, {
            t,
            stop: t,
            category: "configuration",
            title: "Equipment profile",
            before: JSON.stringify(before),
            after: JSON.stringify(after),
            kind: before.firmware !== after.firmware ? "firmware" : "other",
          });
        put(db, "profile", after);
      })();
      f.tracks.prefs = after;
      send({ ok: true });
    } else if (path === "policy") {
      let rule;
      try {
        rule = validatePolicy(input);
      } catch {
        throw new HttpError(400, "policy");
      }
      persistPolicy(f, rule, t, stations.timeZone().zone);
      send({ ok: true });
    } else throw new HttpError(404, "missing");
    monitor?.update?.();
  } catch (e) {
    if (res.headersSent) return;
    send(
      { error: e instanceof HttpError ? e.message : "unavailable" },
      e instanceof HttpError ? e.status : 500,
    );
  }
}
