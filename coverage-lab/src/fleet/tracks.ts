import type Database from "better-sqlite3";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { AircraftFeed } from "../collector/feed.ts";
import { validLatLon, type LatLon } from "../collector/geo.ts";
import { parseAddr, type Position } from "../collector/positions.ts";
import type { JournalBatch } from "../server/journal.ts";

// Times are UTC seconds. t = arrival, s = source snapshot, p[1] = observation.
// A legacy journal contains only recorder time. It cannot establish simultaneous detection.
export type Point = [
  number,
  number,
  number,
  number,
  number | null,
  number | null,
  number | null,
  number | null,
  string,
  string,
  ("baro" | "geom" | "ground" | "unknown")?,
];
export type Frame = {
  t: number;
  s: number | null;
  g: number | null;
  mode: string;
  origin: LatLon | null;
  points: Point[];
};
export type Profile = {
  device: string;
  antenna: string;
  height: string;
  cable: string;
  length: string;
  mode: string;
  gain: string;
  lat: string;
  lon: string;
  connection: string;
  notes: string;
  firmware: string;
};
export const defaults: Profile = {
  device: "",
  antenna: "",
  height: "",
  cable: "",
  length: "",
  mode: "unknown",
  gain: "",
  lat: "",
  lon: "",
  connection: "",
  notes: "",
  firmware: "",
};
export function setting<T>(db: Database.Database, key: string, empty: T): T {
  const item = db
    .prepare("SELECT value FROM settings WHERE key=?")
    .get("fleet." + key) as { value: string } | undefined;
  return item ? JSON.parse(item.value) : empty;
}
export function put(db: Database.Database, key: string, value: unknown) {
  db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)").run(
    "fleet." + key,
    JSON.stringify(value),
  );
}
export function profile(db: Database.Database): Profile {
  return setting(db, "profile", defaults);
}
export function manual(p: Profile) {
  return p.lat.trim() && p.lon.trim() ? validLatLon(+p.lat, +p.lon) : null;
}
export function* frames(
  db: Database.Database,
  a: number,
  b: number,
): Generator<Frame> {
  const stmt = db.prepare(
    "SELECT payload FROM flight_chunks WHERE start>=? AND start<? AND finish>=? ORDER BY start",
  );
  for (const item of stmt.iterate(Math.floor(a) - 120, b, a) as Iterable<{
    payload: Buffer;
  }>) {
    const batch = JSON.parse(
      inflateRawSync(item.payload, {
        maxOutputLength: 64 * 1024 * 1024,
      }).toString(),
    ) as Frame[];
    for (const f of batch) if (f.t >= a && f.t < b) yield f;
  }
}
const fixed = (v: number, d = 10) => Math.round(v * d) / d;
export function freshness(
  now: number,
  source: number | undefined,
  successful: boolean,
) {
  if (!successful) return "offline";
  if (!Number.isFinite(source)) return "unavailable";
  return now - source! > 20 || source! - now > 10 ? "stale" : "fresh";
}
export class Tracks {
  db: Database.Database;
  queue: Frame[] = [];
  failure = false;
  last = 0;
  source?: number;
  gain: number | null = null;
  gainTime = 0;
  prefs: Profile;
  near: Frame[] = [];
  duplicate = 0;
  bytes = 0;
  constructor(db: Database.Database) {
    this.db = db;
    db.exec(
      "CREATE TABLE IF NOT EXISTS flight_chunks(start REAL PRIMARY KEY,finish REAL NOT NULL,n INTEGER NOT NULL,payload BLOB NOT NULL) WITHOUT ROWID;CREATE TABLE IF NOT EXISTS lab_events(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, stop INTEGER NOT NULL, category TEXT NOT NULL, detail TEXT NOT NULL, photo BLOB, marker INTEGER);CREATE INDEX IF NOT EXISTS lab_time ON lab_events(t);",
    );
    this.prefs = profile(db);
    const last = db
      .prepare("SELECT finish FROM flight_chunks ORDER BY start DESC LIMIT 1")
      .get() as { finish: number } | undefined;
    if (last) {
      this.last = last.finish;
      const tail = [...frames(db, last.finish - 1, last.finish + 1)].at(-1);
      if (tail?.s != null) this.source = tail.s;
    }
  }
  legacy(batches: JournalBatch[]) {
    if (this.last || !batches.length) return;
    for (const b of batches) {
      if (!b.positions.length) continue;
      this.queue.push({
        t: b.t,
        s: null,
        g: null,
        mode: "unknown",
        origin: null,
        points: b.positions.map((p) => [
          p.addr,
          b.t,
          p.distKm,
          p.bearing,
          p.altFt,
          p.rssi,
          null,
          null,
          "",
          "legacy",
        ]),
      });
      if (this.queue.length >= 60 || b.t - this.queue[0]!.t > 55) this.flush();
    }
    this.flush();
  }
  capture(
    t: number,
    feed: AircraftFeed,
    list: Position[],
    origin: LatLon | null,
  ) {
    if (
      t <= this.last ||
      (this.source !== undefined &&
        feed.now <= this.source &&
        feed.now > this.source - 30)
    ) {
      this.duplicate++;
      return;
    }
    this.source = feed.now;
    const meta = new Map(feed.aircraft.map((a) => [parseAddr(a.hex), a]));
    const points: Point[] = [];
    for (const p of list) {
      const a = meta.get(p.addr),
        loc = validLatLon(a?.lat, a?.lon);
      if (
        feed.now - p.time > 15 ||
        p.time > feed.now + 1 ||
        !Number.isFinite(p.distKm) ||
        p.distKm < 0 ||
        p.distKm > 1300 ||
        !Number.isFinite(p.bearing)
      )
        continue;
      points.push([
        p.addr,
        fixed(p.time, 1000),
        fixed(p.distKm, 1000),
        fixed(p.bearing, 1000) % 360,
        p.altFt,
        p.rssi,
        loc?.lat ?? null,
        loc?.lon ?? null,
        (a?.flight ?? "").trim().slice(0, 12),
        (a?.type ?? "unknown").slice(0, 20),
        a?.alt_baro === "ground"
          ? "ground"
          : typeof a?.alt_baro === "number"
            ? "baro"
            : typeof a?.alt_geom === "number"
              ? "geom"
              : "unknown",
      ]);
    }
    const f: Frame = {
      t,
      s: feed.now,
      g: t - this.gainTime < 95 ? this.gain : null,
      mode: this.prefs.mode,
      origin: origin ?? manual(this.prefs),
      points,
    };
    this.queue.push(f);
    this.near.push(f);
    while (this.near.length && t - this.near[0]!.t > 600) this.near.shift();
    if (this.queue.length >= 10 || t - this.queue[0]!.t > 10) this.flush();
  }
  flush() {
    if (!this.queue.length) return;
    const list = this.queue;
    try {
      const buf = deflateRawSync(JSON.stringify(list), { level: 2 });
      this.db
        .prepare("INSERT OR IGNORE INTO flight_chunks VALUES(?,?,?,?)")
        .run(
          list[0]!.t,
          list.at(-1)!.t,
          list.reduce((s, f) => s + f.points.length, 0),
          buf,
        );
      this.last = list.at(-1)!.t;
      this.bytes += buf.length;
      this.queue = [];
      this.failure = false;
    } catch {
      this.failure = true;
      if (list.length > 60 || list.at(-1)!.t - list[0]!.t > 90)
        this.queue = list.slice(-10);
    }
  }
  trim(t: number) {
    const days = Number(process.env.TRACK_RETENTION_DAYS);
    if (
      Number.isInteger(days) &&
      days >= 1 &&
      process.env.CONFIRM_RETENTION === "yes"
    )
      this.db
        .prepare("DELETE FROM flight_chunks WHERE finish<?")
        .run(t - days * 86400);
  }
}
