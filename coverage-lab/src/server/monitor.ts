import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { Feed } from "../stations/feed.ts";
import type { Stations } from "../stations/manager.ts";
import { periodOf } from "../collector/periods.ts";
import {
  calendar,
  comparison,
  DAY,
  dirs,
  gainStudy,
  trafficMix,
  good,
  median,
  report,
  sectors,
  type Report,
  type Comparison,
} from "./analysis.ts";
import { Gate, evidence, policy, broadcast, night, type kinds } from "../fleet/policy.ts";
import { metrics } from "../fleet/study.ts";
import { usualHour, type Usual } from "./usual.ts";
import { scheduled } from "../fleet/api.ts";
import { isDemoAddress } from "../demo/source.ts";

export interface Finding {
  kind: (typeof kinds)[number] | "gap";
  dir?: number;
  baseline?: number;
  current?: number;
}
export type Incident = Finding & { start: number; end: number | null };
interface Archive {
  zone: string;
  events: Incident[];
  reports: Report[];
  lastSeen: number;
}
export interface Insights {
  updated: number;
  events: Incident[];
  reports: Report[];
  gain: ReturnType<typeof gainStudy>;
  baseline: number | null;
  automatic: Comparison | null;
  persistent: boolean;
  quiet?: boolean;
}
type Direction = ReturnType<typeof sectors>[number];
export function directionalLoss(history: Direction[][]): Finding[] {
  if (history.length < 6) return [];
  const baseline = history.slice(0, -2),
    recent = history.slice(-2);
  const typical = median(baseline.map((group) => group.reduce((sum, d) => sum + d.positions, 0))) ?? 0;
  // Avoid reporting a dead sector when all traffic or the receiver has disappeared.
  if (typical < 600 || recent.some((group) => group.reduce((sum, d) => sum + d.positions, 0) < typical * 0.6)) return [];
  const result: Finding[] = [];
  for (const dir of dirs) {
    const prior = baseline.map((g) => g[dir]!).filter((d) => d.reach !== null && d.positions >= 200);
    if (prior.length < 4) continue;
    const before = median(prior.map((d) => d.reach))!;
    const latest = recent.map((g) => g[dir]!);
    const reduced = latest.every((d) => d.reach !== null && d.reach <= before * 0.7 && before - d.reach >= 30);
    if (reduced || latest.every((d) => d.positions === 0)) {
      result.push({ kind: "direction", dir, baseline: before, current: reduced ? median(latest.map((d) => d.reach))! : 0 });
    }
  }
  return result;
}

function key(f: Finding) {
  return f.kind + ":" + (f.dir ?? "");
}
export function reconcile(log: Incident[], findings: Finding[], now: number) {
  for (const old of log) if (old.end === null && !findings.some((f) => key(f) === key(old))) old.end = now;
  for (const f of findings) {
    const open = log.find((x) => x.end === null && key(x) === key(f));
    if (open) Object.assign(open, f);
    else log.unshift({ ...f, start: now, end: null });
  }
  return [...log.filter((e) => e.end === null), ...log.filter((e) => e.end !== null)].slice(0, 200);
}
export function sudden(recent: number[], reference: number | null) {
  return reference !== null && reference >= 100 && recent.length >= 2 && recent.slice(-2).every((x) => x < reference * 0.5);
}

class Observer {
  feed: Feed;
  zone: string;
  file: string;
  archive: Archive;
  result: Insights;
  lastBlock = -1;
  lastMinute = -1;
  lastArchive = "";
  started: number;
  references: number[] = [];
  recent: number[] = [];
  directional: Finding[] = [];
  weak: Finding | null = null;
  cached = new Map<string, Comparison>();
  geometry = new Map<number, ReturnType<typeof trafficMix>>();
  autoKey = "";
  gate = new Gate();
  usual: Usual | null = null;
  /** Farthest aircraft of the day under way. */
  best: { km: number; dir: number } | null = null;

  alarms: Finding[] = [];
  deliveryErrors = new Set<string>();
  index = 0;
  lowDisk = false;
  constructor(feed: Feed, dir: string, zone: string, t: number) {
    this.feed = feed;
    this.zone = zone;
    this.started = t;
    this.file = join(dir, "stations", feed.id, "insights-v1.json");
    this.archive = { zone, events: [], reports: [], lastSeen: 0 };
    if (existsSync(this.file)) {
      const a = JSON.parse(readFileSync(this.file, "utf8")) as Archive;
      if (a.zone !== zone) a.reports = [];
      this.archive = { ...a, zone };
      if (a.lastSeen > 0 && t - a.lastSeen > 150) {
        this.archive.events.unshift({ kind: "gap", start: a.lastSeen, end: t });
      }
    }
    this.result = {
      updated: 0,
      events: [],
      reports: [],
      baseline: null,
      automatic: null,
      persistent: true,
      gain: gainStudy([], [], zone),
    };
  }
  lookup(id: number, days: 2 | 7, t: number) {
    const m = this.feed.store.getMarker(id);
    if (!m) return null;
    const k = [id, days, m.time, m.data?.lastTime, this.lastBlock, this.autoKey].join("/");
    const old = this.cached.get(k);
    if (old) return old;
    const item = comparison(this.feed.history, m, days, t, this.zone, isDemoAddress(this.feed.status().address));
    if (this.cached.size >= 12) this.cached.clear();
    this.cached.set(k, item);
    return item;
  }
  refresh(t: number, block: number) {
    const h = this.feed.history;
    const demo = isDemoAddress(this.feed.status().address);
    const from = block - 7 * DAY;
    const records = h.series(from, block).blocks;
    for (const key of this.geometry.keys()) if (key < from) this.geometry.delete(key);
    this.result.gain = gainStudy(h.receiverMinutes(from, t), records, this.zone, demo, (start) => {
      if (!this.geometry.has(start)) this.geometry.set(start, trafficMix(h.window(start, start + 600).cells));
      return this.geometry.get(start)!;
    });
    const last = records.slice(-8);
    this.references = last.filter((b) => good(b, demo) && b.start >= block - 3600).map((b) => b.positions / 10);
    this.directional = [];
    if (last.length >= 6 && last.every((b, i) => good(b, demo) && b.end === block - (last.length - i - 1) * 600)) {
      this.directional = directionalLoss(last.map((b) => sectors(h.window(b.start, b.end).reach)));
    }
    const reports: Report[] = [];
    for (const weekly of [false, true]) {
      const current = calendar(t, this.zone, weekly);
      reports.push(report(h, current.start, current.end, weekly, t, demo));
      // Backfill recent completed periods one by one. Retain frozen reports independently of raw 10-minute history.
      let boundary = current.start;
      for (let k = 0; k < (weekly ? 4 : 7); k++) {
        const prior = calendar(boundary - 1, this.zone, weekly);
        if (!records.length || prior.end <= records[0]!.start) break;
        if (!this.archive.reports.some((r) => r.weekly === weekly && r.start === prior.start)) {
          this.archive.reports.unshift(report(h, prior.start, prior.end, weekly, prior.end, demo));
        }
        boundary = prior.start;
      }
    }
    this.archive.reports = this.archive.reports.sort((a, b) => b.start - a.start).slice(0, 100);
    this.result.reports = reports.concat(this.archive.reports);
    this.usual = usualHour(h, block, demo);
    const far = reports[0]!.dirs.filter((d) => d.max !== null).sort((a, b) => b.max! - a.max!)[0];
    this.best = far ? { km: far.max!, dir: far.dir } : null;
    this.lastBlock = block;
    this.cached.clear();
    this.autoKey = "";
  }
  tick(t: number, driveStopped: boolean) {
    // After system sleep the same process resumes, so startup alone cannot detect this gap.
    if (this.result.updated > 0 && t - this.result.updated > 150) {
      this.archive.events.unshift({ kind: "gap", start: this.result.updated, end: t });
      this.recent = [];
      this.weak = null;
      this.started = t;
      this.lastBlock = -1;
    }
    const status = this.feed.status(),
      live = this.feed.live.snapshot(t, 600);
    const block = periodOf("block", t, this.zone).start;
    const minute = Math.floor(t / 60);
    const unavailable = status.state !== "recording" || !live.feed.ok || !live.feed.lastOk || t - live.feed.lastOk > 20;
    const paused = status.state === "paused";
    const failed = driveStopped || !!status.saveError;
    const findings: Finding[] = [];
    const p = policy(this.feed);
    if (this.feed.tracks.failure) findings.push({ kind: "tracks" });
    if (this.lowDisk) findings.push({ kind: "disk" });
    if (paused) findings.push({ kind: "paused" });
    else if (unavailable && t - (live.feed.failingSince ?? this.started) >= 20)
      findings.push({ kind: this.feed.tracks.prefs.connection.toLowerCase().includes("tailscale") ? "remote" : "feed" });
    if (failed) findings.push({ kind: "save" });
    const stamp = this.feed.history.range().last;
    if (t - this.started > 750 && (!stamp || t - stamp > 750) && !failed && !unavailable) findings.push({ kind: "stale" });
    const changed = this.lastBlock < 0 || (block !== this.lastBlock && t - block >= 12);
    if (changed) this.refresh(t, block);
    const markers = this.feed.store.listMarkers(t - 32 * DAY, t + 1);
    const latest = markers.find((m) => m.source === "manual" || m.kind === "gain");
    const fingerprint = [markers.length, latest?.id, latest?.time, latest?.data?.lastTime, markers[0]?.id].join("/");
    if (this.autoKey !== fingerprint) {
      this.autoKey = fingerprint;
      this.result.automatic = latest ? this.lookup(latest.id, 2, t) : null;
    }
    if (unavailable || failed || live.filledSeconds < 60) {
      this.recent = [];
      this.weak = null;
    } else if (this.lastMinute !== minute) {
      if (minute - this.lastMinute > 1) this.recent = [];
      const normal =
        this.references.length >= 3
          ? median(this.references)
          : this.recent.length >= 5
            ? median(this.recent.slice(-6, -1))
            : null;
      const base = this.weak?.baseline ?? normal;
      this.result.baseline = base;
      this.recent.push(live.positionsLastMinute);
      this.recent = this.recent.slice(-8);
      if (sudden(this.recent, base === null ? null : base * p.sensitivity))
        this.weak = { kind: "weak", baseline: base!, current: live.positionsLastMinute };
      else if (base === null || live.positionsLastMinute >= base * 0.65) this.weak = null;
    }
    if (this.weak) findings.push(this.weak);
    if (!failed && !unavailable) findings.push(...this.directional);
    if (this.lastMinute !== minute) {
      this.alarms = evidence(this.feed, t, p.sensitivity);
      const near = this.feed.tracks.near;
      if (near.length >= 510 && near.every((f, i) => i === 0 || f.t - near[i - 1]!.t < 4)) {
        const early = metrics(near.filter((f) => f.t < t - 180).flatMap((f) => f.points)),
          now = metrics(near.filter((f) => f.t >= t - 180).flatMap((f) => f.points));
        if (early.n > 500 && now.n > 200 && now.aircraft! >= early.aircraft! * 0.5 && early.aircraft! >= 8) {
          if (early.signals > 400 && now.signals > 150 && Math.abs(early.rssi! - now.rssi!) > 6 / p.sensitivity)
            this.alarms.push({ kind: "rssi", baseline: early.rssi!, current: now.rssi! });
          if (early.intervals > 300 && now.intervals > 100 && early.continuity! - now.continuity! > 20 / p.sensitivity)
            this.alarms.push({ kind: "continuity", baseline: early.continuity!, current: now.continuity! });
        }
      }
    }
    if (!failed && !unavailable) findings.push(...this.alarms);
    const prev = this.archive.events.map((e) => e.start + "-" + e.end).join();
    const before = new Set(this.archive.events.map((e) => [e.kind, e.dir, e.start, e.end].join("/")));
    this.archive.events = reconcile(this.archive.events, this.gate.apply(findings, p, t), t);
    const delta = this.archive.events.filter((e) => !before.has([e.kind, e.dir, e.start, e.end].join("/")));
    for (const ch of this.deliveryErrors) if (!p.channels.includes(ch)) this.deliveryErrors.delete(ch);
    if (delta.length)
      broadcast(
        p, delta, t, this.zone, "Station " + (this.index + 1),
        (ch) => this.deliveryErrors.add(ch),
        (ch) => this.deliveryErrors.delete(ch),
      );
    this.result.quiet = night(
      new Intl.DateTimeFormat("en-GB", { timeZone: this.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
        t * 1000,
      ),
      p,
    );
    this.result.events = this.archive.events;
    this.result.updated = t;
    if (changed || this.lastMinute !== minute || this.archive.events.map((e) => e.start + "-" + e.end).join() !== prev) {
      this.archive.lastSeen = t;
      if (!driveStopped) {
        try {
          const text = JSON.stringify(this.archive);
          if (this.lastArchive !== text) {
            writeFileSync(this.file + ".tmp", text);
            renameSync(this.file + ".tmp", this.file);
            this.lastArchive = text;
          }
          this.result.persistent = true;
        } catch {
          this.result.persistent = false;
        }
      }
    }
    this.lastMinute = minute;
  }
}

export class Monitor {
  records = new Map<Feed, Observer>();
  // Capture short manual pauses and saved changes even between scheduled checks.
  update?: () => void;
  start(stations: Stations, dir: string, log: (s: string) => void) {
    const update = () => {
      const t = Math.floor(Date.now() / 1000);
      const feeds = stations.feeds(),
        zone = stations.timeZone().zone;
      for (const [f, value] of this.records) if (!feeds.includes(f) || zone !== value.zone) this.records.delete(f);
      for (const feed of feeds) {
        try {
          const obs = this.records.get(feed) ?? new Observer(feed, dir, zone, t);
          this.records.set(feed, obs);
          obs.index = feeds.indexOf(feed);
          const disk = stations.saving();
          obs.lowDisk = !!disk && disk.freeBytes < disk.resumeBytes;
          const due = Math.floor(t / 60) !== obs.lastMinute;
          obs.tick(t, !!disk?.stopped);
          if (due && !disk?.stopped) void scheduled(feed, t, zone).catch(() => log("Scheduled report deferred"));
        } catch (err) {
          log("Analysis: " + String(err));
        }
      }
    };
    this.update = update;
    update();
    return setInterval(update, 10000);
  }
}
