import { distanceBearing, type LatLon } from "../collector/geo.ts";
import { FeedTiming, PairTiming, type PairQuality } from "./timing.ts";
import type { Frame, Point } from "./tracks.ts";
export type StudyQuery = {
  from: number;
  to: number;
  step: number;
  low: number;
  high: number;
  min: number;
  max: number;
  private: boolean;
  replay: boolean;
  direct: boolean;
  zone: string;
  ref: boolean;
};
export const bands = [-Infinity, 5000, 10000, 20000, 30000, Infinity];
const rad = Math.PI / 180;
const avg = (n: number, d: number) => (d ? n / d : null);
const round = (x: number) => Math.round(x * 100) / 100;
/** Eight directions are centred on their names, so north is 337.5° to 22.5°. Finer ones start at 0°. */
export const sectorOf = (bearing: number, step: number) =>
  step === 45 ? Math.floor(((bearing + 22.5) % 360) / 45) : Math.floor(bearing / step);
const group = (p: Point, step: number) => sectorOf(p[3], step);
const band = (h: number | null) => (h === null ? 5 : bands.findIndex((b, i) => h >= b && h < bands[i + 1]!));
function inVolume(p: Point, q: StudyQuery) {
  return (
    p[2] >= q.min &&
    p[2] < q.max &&
    (p[4] === null ? q.low === -2000 && q.high === 100000 : p[4] >= q.low && p[4] < q.high) &&
    (!q.direct || p[9].startsWith("adsb"))
  );
}
export function percentile(hist: Map<number, number>, n: number, ratio: number) {
  if (!n) return null;
  let need = Math.ceil(n * ratio);
  for (const x of [...hist.keys()].sort((a, b) => a - b)) {
    need -= hist.get(x)!;
    if (need <= 0) return x;
  }
  return null;
}
function inc(m: Map<number, number>, i: number) {
  m.set(i, (m.get(i) ?? 0) + 1);
}
// A pass is a visit to one cell. A gap over a minute or a recorder outage ends it.
// Continuity measures adjacent updates within 5 s among intervals <=60 s.
export type RangeMethod = "position" | "aircraft" | "pass";
function rangeStats(hist: Map<number, number>, n: number) {
  const rank = (v: number) => {
    const x = percentile(hist, n, v);
    return x === null ? null : x / 10;
  };
  return { n, p50: rank(0.5), p95: rank(0.95) };
}
// Within each filter, one maximum per unique address or per contiguous visit.
// Update the peak histogram in place. Memory does not grow with the number of fixes.
function updatePeak(hist: Map<number, number>, peak: number, prior?: number) {
  if (prior !== undefined) {
    if (peak <= prior) return prior;
    const k = hist.get(prior)!;
    if (k === 1) hist.delete(prior);
    else hist.set(prior, k - 1);
  }
  inc(hist, peak);
  return peak;
}
class Bin {
  n = 0;
  sum = 0;
  peak = 0;
  signals = 0;
  db = 0;
  visits = 0;
  close = 0;
  steps = 0;
  last = new Map<number, { time: number; edge: number; pass: number; aircraft: number }>();
  hist = new Map<number, number>();
  aircraft = new Map<number, number>();
  passes = new Map<number, number>();
  add(p: Point, edge: number) {
    const [a, t, d, , , r] = p;
    const prev = this.last.get(a);
    const start = !prev || prev.edge !== edge || t - prev.time > 60;
    if (start) this.visits++;
    else if (t > prev.time) {
      this.steps++;
      if (t - prev.time <= 5) this.close++;
    }
    const v = Math.round(d * 10);
    if (prev) {
      prev.time = t;
      prev.edge = edge;
      prev.aircraft = updatePeak(this.aircraft, v, prev.aircraft);
      prev.pass = updatePeak(this.passes, v, start ? undefined : prev.pass);
    } else {
      inc(this.aircraft, v);
      inc(this.passes, v);
      this.last.set(a, { time: t, edge, aircraft: v, pass: v });
    }
    this.n++;
    this.sum += d;
    this.peak = Math.max(d, this.peak);
    inc(this.hist, v);
    if (r !== null && r <= 0 && r >= -120) {
      this.db += r;
      this.signals++;
    }
  }
  value() {
    const ranges = {
      position: rangeStats(this.hist, this.n),
      aircraft: rangeStats(this.aircraft, this.last.size),
      pass: rangeStats(this.passes, this.visits),
    };
    return {
      n: this.n,
      aircraft: this.n ? this.last.size : null,
      passes: this.n ? this.visits : null,
      max: this.n ? this.peak : null,
      mean: avg(this.sum, this.n),
      p50: ranges.position.p50,
      p95: ranges.position.p95,
      ranges,
      basis: "position" as RangeMethod,
      sampleSize: this.n,
      rssi: avg(this.db, this.signals),
      signals: this.signals,
      continuity: avg(100 * this.close, this.steps),
      intervals: this.steps,
    };
  }
}
export type Metric = ReturnType<Bin["value"]>;
export function metrics(points: Point[]) {
  const b = new Bin();
  for (const p of points) b.add(p, 0);
  return b.value();
}
type Visit = { edge: number; time: number; hit: boolean; observed: number };
class Reference {
  visits = new Map<number, Visit>();
  count = 0;
  hits = 0;
  perId = new Map<number, number>();
  add(id: number, time: number, matched: boolean, edge: number) {
    let v = this.visits.get(id);
    if (!v || v.edge !== edge || time - v.time > 60) {
      v = { time, edge, hit: false, observed: 0 };
      this.visits.set(id, v);
    }
    if (v.observed && time <= v.time) return;
    v.observed++;
    v.time = time;
    if (v.observed === 2) {
      this.count++;
      inc(this.perId, id);
      if (v.hit) this.hits++;
    }
    if (matched && !v.hit) {
      v.hit = true;
      if (v.observed >= 2) this.hits++;
    }
  }
  value(quality?: PairQuality) {
    const n = this.count,
      p = this.hits / Math.max(1, n),
      z = 1.96;
    // Wilson with a conservative effective sample size for repeated visits by the
    // same ICAO, treating all visits within a cluster as fully correlated.
    let sum = 0;
    for (const k of this.perId.values()) sum += k * k;
    const effective = sum ? (n * n) / sum : 0;
    const usable = n >= 20 && effective >= 5 && !!quality && !quality.unsuitable;
    const m = Math.max(1, effective),
      den = 1 + (z * z) / m,
      mid = (p + (z * z) / (2 * m)) / den,
      span = (z * Math.sqrt((p * (1 - p)) / m + (z * z) / (4 * m * m))) / den;
    return {
      matched: this.hits,
      total: n,
      aircraft: this.perId.size,
      effective: round(effective),
      rate: usable ? 100 * p : null,
      ci: usable ? [Math.max(0, 100 * (mid - span)), Math.min(100, 100 * (mid + span))] : null,
      confidence: !usable
        ? "few"
        : effective >= 100 && quality.high
          ? "high"
          : effective >= 20 && quality.moderate
            ? "moderate"
            : "low",
    };
  }
}
const bucket = () => ({ b: new Bin(), ref: new Reference() });
const pack = (a: ReturnType<typeof bucket>, quality?: PairQuality) => ({ ...a.b.value(), ref: a.ref.value(quality) });
type Tile = { x: number; y: number; n: number; sum: number; db: number; alt: number; h: number; low: number | null };
const tiles = (m: Map<string, Tile>) =>
  Array.from(m.values(), (v) => ({ x: v.x, y: v.y, n: v.n, rssi: avg(v.sum, v.db), alt: avg(v.alt, v.h), low: v.low }));
function pointLoc(p: Point) {
  return p[6] === null || p[7] === null ? null : { lat: p[6], lon: p[7] };
}
function xy(from: LatLon, v: LatLon) {
  const { km, bearing } = distanceBearing(from, v);
  return [round(km * Math.sin(rad * bearing)), round(km * Math.cos(rad * bearing))] as const;
}
export function coobserved(a: Point, b: Point) {
  const x = pointLoc(a),
    y = pointLoc(b);
  return (
    !!x &&
    !!y &&
    a[0] === b[0] &&
    comparable(a) &&
    comparable(b) &&
    Math.abs(a[1] - b[1]) <= 3 &&
    distanceBearing(x, y).km <= 2.5 &&
    (a[4] === null || b[4] === null || Math.abs(a[4] - b[4]) <= 1500)
  );
}
function comparable(p: Point) {
  return (
    p[0] > 0 &&
    p[0] <= 0xffffff &&
    p[6] !== null &&
    p[7] !== null &&
    Math.abs(p[6]) <= 90 &&
    Math.abs(p[7]) <= 180 &&
    (p[9] === "adsb_icao" || p[9] === "adsb_icao_nt")
  );
}
type Trail = {
  id: string;
  call: string;
  altitudeType?: string;
  t: number;
  x: number;
  y: number;
  ft: number | null;
  rssi: number | null;
  source: string;
  gap: number;
};
const TRAIL_MAX = 100000;
type Drawn = { trail: Trail[]; trailStep: number; drawn: Map<string, Trail> };
/** Whether a fix is far enough in time from the last one drawn for its aircraft. A fix after a gap always is. */
function drawable(s: Drawn, p: Trail): boolean {
  const last = s.drawn.get(p.id);
  if (last && last.gap === p.gap && p.t >= last.t && p.t - last.t < s.trailStep) return false;
  s.drawn.set(p.id, p);
  return true;
}
/** Too many fixes to draw: keep fewer per aircraft. Dots last 5 s in the replay, so 4 s still moves without blinking. */
function thin(s: Drawn): void {
  while (s.trail.length > TRAIL_MAX / 2) {
    if (s.trailStep >= 4) {
      if (s.trail.length > TRAIL_MAX) throw Error("REPLAY_LIMIT");
      return;
    }
    s.trailStep = s.trailStep ? s.trailStep * 2 : 2;
    s.drawn.clear();
    s.trail = s.trail.filter((p) => drawable(s, p));
  }
}
type GainBin = { value: Bin; near: Bin; far: Bin; dirs: Bin[]; heights: Bin[]; seconds: number };
const bins = (n: number) => Array.from({ length: n }, () => new Bin());
function station(q: StudyQuery) {
  return {
    total: bucket(),
    sectors: Array.from({ length: 360 / q.step }, bucket),
    cells: new Map<number, ReturnType<typeof bucket>>(),
    heights: bins(6),
    distances: bins(12),
    hours: bins(24),
    rss: new Map<number, number>(),
    byGain: new Map<string, GainBin>(),
    grid: new Map<string, Tile>(),
    trail: [] as Trail[],
    /** Seconds between drawn fixes of one aircraft: 0 keeps them all, more once the period is busy. */
    trailStep: 0,
    drawn: new Map<string, Trail>(),
    seen: new Map<number, number>(),
    sourceAt: 0,
    timing: new FeedTiming(),
    previous: 0,
    edge: 0,
    origin: null as LatLon | null,
    segments: [] as [number, number][],
    gaps: [] as [number, number][],
    frames: 0,
    legacy: 0,
    first: 0,
    last: 0,
    step: 0,
    covered: 0,
    recent: new Map<number, Point[]>(),
    shared: new Set<number>(),
    perAircraft: new Map<number, { last: number; good: number; n: number }>(),
    only: 0,
    extra: 0,
    common: 0,
    sources: new Map<string, number>(),
  };
}
type Site = ReturnType<typeof station>;
const ring = (d: number) => Math.min(11, Math.floor(d / 50));
function cell(s: Site, p: Point, q: StudyQuery) {
  const k = group(p, q.step) * 12 + ring(p[2]);
  if (!s.cells.has(k)) s.cells.set(k, bucket());
  return s.cells.get(k)!;
}
function gainGroup(s: Site, f: Frame) {
  if (f.g === null) return;
  const k = f.mode + " " + f.g;
  if (!s.byGain.has(k))
    s.byGain.set(k, { value: new Bin(), near: new Bin(), far: new Bin(), seconds: 0, dirs: bins(8), heights: bins(6) });
  return s.byGain.get(k)!;
}
const isReal = (f: Frame) => f.s !== null && f.t - f.s <= 20 && f.s - f.t <= 10;
export function study(streams: Iterable<Frame>[], q: StudyQuery, origins: (LatLon | null)[] = []) {
  const sites = streams.map(() => station(q)),
    it = streams.map((s) => s[Symbol.iterator]()),
    next = it.map((s) => s.next());
  let origin = origins[0] ?? (next[0]?.value?.origin as LatLon | null);
  const hourAt = new Intl.DateTimeFormat("en-GB", { timeZone: q.zone, hourCycle: "h23", hour: "2-digit" });
  const hcache = new Map<number, number>(),
    all = new Map<number, Set<number>>(),
    handovers: { t: number; from: number; to: number; id: string; x: number; y: number }[] = [];
  const pending: { p: Point; index: number; expire: number }[] = [];
  const pair = new PairTiming(),
    pairTracks = new Set<number>();
  let spatialLimit = false;
  const lastOwner = new Map<number, { index: number; p: Point }>(),
    lastSwitch = new Map<number, number>();

  const current = new Map<number, { observed: Set<number>; points: Map<number, Set<number>> }>();
  function settle(second: number) {
    for (const [key, v] of current) {
      if (key >= second) continue;
      if (v.observed.size === sites.length && sites.length > 1) {
        for (const group of v.points.values()) if (group.size === 1) sites[[...group][0]!]!.extra++;
      }
      current.delete(key);
    }
  }
  function match(item: (typeof pending)[number]) {
    const { p, index } = item;
    const s = sites[index]!;
    for (let i = 0; i < sites.length; i++) {
      if (i === index) continue;
      const target = sites[i]!;
      const matches = target.recent.get(p[0])?.filter((o) => Math.abs(o[1] - p[1]) <= 3 && coobserved(p, o));
      if (matches && inVolume(p, q) && matches.some((o) => inVolume(o, q))) {
        s.shared.add(p[0]);
        target.shared.add(p[0]);
      }
      if (i !== 0 || index !== 1 || !q.ref || !target.origin || !target.frames || !s.frames) continue;
      // Both stations must have an actual source snapshot close to this observation, including empty frames.
      pair.add(p, target.recent.get(p[0]) ?? []);
      const x = target.timing.covering(p[1]),
        y = s.timing.covering(p[1]);
      if (x === null || y === null || p[1] < q.from || p[1] >= q.to) continue;
      const loc = pointLoc(p)!;
      if (!s.origin || (q.max > 600 && distanceBearing(target.origin, s.origin).km > 25)) {
        spatialLimit = true;
        continue;
      }
      // Evaluate the same observed reference location against both station
      // radii. Do not use the tested receiver's successes to choose that area.
      const refDistance = distanceBearing(s.origin, loc).km;
      if (refDistance < q.min || refDistance >= q.max) continue;
      const { km, bearing } = distanceBearing(target.origin, loc);
      const other: Point = [...p];
      other[2] = km;
      other[3] = bearing;
      if (!inVolume(other, q)) continue;
      const edge = Math.max(x, y);
      const detected = matches?.some((o) => inVolume(o, q)) ?? false;
      if (detected) pairTracks.add(p[0]);
      for (const b of [target.total, target.sectors[group(other, q.step)]!, cell(target, other, q)])
        b.ref.add(p[0], p[1], detected, edge);
    }
  }
  // Per-second bounded merge. No matrix of every aircraft multiplied by every timestamp.
  let head = 0,
    lastSec = 0;
  for (;;) {
    let index = -1,
      t = Infinity;
    for (let i = 0; i < next.length; i++) {
      const entry = next[i]!;
      if (!entry.done && entry.value.t < t) {
        index = i;
        t = entry.value.t;
      }
    }
    if (index < 0) break;
    const f = next[index]!.value as Frame,
      s = sites[index]!;
    next[index] = it[index]!.next();
    if (t < q.from || t >= q.to) continue;
    if (t <= s.previous || (f.s !== null && s.sourceAt >= f.s)) {
      s.timing.duplicates++;
      continue;
    }
    if (f.s !== null && !isReal(f)) {
      s.timing.rejected++;
      continue;
    }
    const second = Math.floor(t);
    if (second !== lastSec) {
      settle(second - 35);
      lastSec = second;
      while (head < pending.length && pending[head]!.expire < t) match(pending[head++]!);
      if (head > 5000) {
        pending.splice(0, head);
        head = 0;
      }
      if (second % 30 === 0)
        for (const x of sites) {
          for (const [k, v] of x.recent) if (v.at(-1)![1] < t - 100) x.recent.delete(k);
        }
    }
    const legacy = f.s === null;
    if (!legacy) {
      s.timing.observe(f);
      if (q.ref) pair.fingerprint(f, index);
      s.sourceAt = f.s!;
    }
    const diff = t - s.previous;
    if (!s.previous || (legacy ? diff > 5 : s.timing.spans.at(-1)?.[0] === f.s)) {
      if (s.previous) s.gaps.push([s.previous, t]);
      s.edge = f.s ?? t;
      s.segments.push([t, t]);
    } else if (!legacy && diff <= 5) s.covered += diff;
    s.previous = t;
    s.last = t;
    s.first ||= t;
    if (legacy) s.legacy++;
    else s.frames++;
    s.segments.at(-1)![1] = t;
    s.origin = f.origin ?? s.origin ?? origins[index] ?? null;
    origin ??= sites[0]?.origin ?? null;
    const gain = gainGroup(s, f);
    if (gain && diff <= 5) gain.seconds += diff;
    const k = Math.floor(t / 900);
    if (!hcache.has(k)) hcache.set(k, +hourAt.format(t * 1000));
    const hour = hcache.get(k)!;
    const ts = Math.floor(f.s ?? t);
    if (!current.has(ts)) current.set(ts, { observed: new Set(), points: new Map() });
    const tick = current.get(ts)!;
    if (!legacy) tick.observed.add(index);
    for (const p of f.points) {
      const [id, pt, d, b, h, r] = p;
      if (
        !Number.isFinite(pt) ||
        !Number.isFinite(b) ||
        !Number.isFinite(id) ||
        !Number.isFinite(d) ||
        d < 0 ||
        b < 0 ||
        b >= 360 ||
        (!legacy && (f.s! - pt > 15 || pt > f.s! + 1))
      )
        continue;
      if ((s.seen.get(id) ?? -Infinity) >= pt - 0.15) {
        s.timing.repeatedFixes++;
        continue;
      }
      s.seen.set(id, pt);
      const eligible = !legacy && comparable(p);
      if (!legacy) {
        s.timing.fixAge.add(f.s! - pt);
        s.timing.fixes++;
        if (eligible) s.timing.direct++;
      }
      if (eligible && sites.length > 1) {
        const recent = s.recent.get(id) ?? [];
        recent.push(p);
        while (recent[0]![1] < pt - 100) recent.shift();
        s.recent.set(id, recent);
        pending.push({ p, index, expire: t + 48 });
      }
      if (!inVolume(p, q)) continue;
      const a = band(h),
        z = ring(d);
      for (const bin of [
        s.total.b,
        s.sectors[group(p, q.step)]!.b,
        cell(s, p, q).b,
        s.heights[a]!,
        s.distances[z]!,
        s.hours[hour]!,
      ])
        bin.add(p, s.edge);
      if (gain) {
        gain.value.add(p, s.edge);
        gain.dirs[Math.floor(b / 45)]!.add(p, s.edge);
        gain.heights[a]!.add(p, s.edge);
        if (d < 50) gain.near.add(p, s.edge);
        if (d >= 150) gain.far.add(p, s.edge);
      }
      if (r !== null && r >= -120 && r <= 0) inc(s.rss, Math.floor(r / 3) * 3);
      s.sources.set(p[9], (s.sources.get(p[9]) ?? 0) + 1);
      const local = pointLoc(p),
        geographic = !!(origin && local);
      const [x, y] = geographic ? xy(origin!, local!) : [round(d * Math.sin(b * rad)), round(d * Math.cos(b * rad))];
      if (geographic || index === 0) {
        const i = Math.floor(x / 10) * 10,
          j = Math.floor(y / 10) * 10,
          code = i + "/" + j;
        let tile = s.grid.get(code);
        if (!tile) {
          tile = { x: i, y: j, n: 0, sum: 0, db: 0, alt: 0, h: 0, low: null };
          s.grid.set(code, tile);
        }
        tile.n++;
        if (r !== null) {
          tile.sum += r;
          tile.db++;
        }
        if (h !== null) {
          tile.alt += h;
          tile.h++;
          if (tile.low === null || h < tile.low) tile.low = h;
        }
      }
      const token = q.private ? "" : id.toString(16).padStart(6, "0").toUpperCase();
      if (q.replay && !q.private && (geographic || index === 0)) {
        const fix: Trail = { id: token, call: p[8], altitudeType: p[10] ?? 'unknown', t: pt, x, y, ft: h, rssi: r, source: p[9], gap: s.gaps.length };
        if (drawable(s, fix)) s.trail.push(fix);
        if (s.trail.length > TRAIL_MAX) thin(s);
      }
      if (!eligible) continue;
      const per = s.perAircraft.get(id) ?? { last: 0, good: 0, n: 0 };
      if (per.last >= s.edge && pt > per.last && pt - per.last <= 60) {
        per.n++;
        if (pt - per.last <= 5) per.good++;
      }
      per.last = pt;
      s.perAircraft.set(id, per);
      if (!all.has(id)) all.set(id, new Set());
      all.get(id)!.add(index);
      if (!tick.points.has(id)) tick.points.set(id, new Set());
      tick.points.get(id)!.add(index);
      const last = lastOwner.get(id);
      if (
        last &&
        last.index !== index &&
        pt - last.p[1] >= 6 &&
        pt - last.p[1] <= 60 &&
        pt - (lastSwitch.get(id) ?? 0) > 60 &&
        geographic &&
        distanceBearing(pointLoc(last.p)!, local!).km <= 2 + (pt - last.p[1]) * 0.4
      ) {
        if (handovers.length < 2000) handovers.push({ t: pt, from: last.index, to: index, id: token, x, y });
        lastSwitch.set(id, pt);
      }
      if (!last || pt > last.p[1]) lastOwner.set(id, { index, p });
    }
  }
  settle(Infinity);
  while (head < pending.length) match(pending[head++]!);
  const owners = new Map<string, number>();
  for (const s of sites) for (const key of s.grid.keys()) owners.set(key, (owners.get(key) ?? 0) + 1);
  const timing =
    sites.length >= 2
      ? pair.quality(sites[0]!.timing, sites[1]!.timing, q.to - q.from, pairTracks.size, spatialLimit)
      : undefined;
  const vals = (vs: Bin[]) => vs.map((v) => v.value());
  const sharedTracks = [...all].filter(([id, group]) => group.size === sites.length && sites.every((s) => s.shared.has(id)));
  const commonContinuity = sites.map((s) => {
    let steps = 0,
      near = 0;
    for (const [id] of sharedTracks) {
      const item = s.perAircraft.get(id)!;
      steps += item.n;
      near += item.good;
    }
    return avg(near * 100, steps);
  });
  return {
    from: q.from,
    to: q.to,
    step: q.step,
    unique: all.size,
    common: [...all.values()].filter((x) => x.size === sites.length).length,
    pairedSeconds: timing?.seconds ?? 0,
    timing,
    handovers,
    commonContinuity,
    matchedTracks: sharedTracks.length,
    sites: sites.map((s, i) => ({
      center: origin && s.origin ? xy(origin, s.origin) : i === 0 ? [0, 0] : null,
      first: s.first,
      last: s.last,
      frames: s.frames,
      legacy: s.legacy,
      covered: s.covered,
      gaps: s.gaps.slice(0, 5000),
      segments: s.segments.slice(0, 5000),
      timing: s.timing.summary(),
      total: pack(s.total, timing),
      sectors: s.sectors.map((b) => pack(b, timing)),
      cells: Object.fromEntries([...s.cells.entries()].map(([k, b]) => [k, pack(b, timing)])),
      heights: vals(s.heights),
      distances: vals(s.distances),
      hours: vals(s.hours),
      gains: Array.from(s.byGain, ([key, v]) => ({
        key,
        seconds: v.seconds,
        all: v.value.value(),
        near: v.near.value(),
        far: v.far.value(),
        dirs: vals(v.dirs),
        heights: vals(v.heights),
      })),
      histogram: [...s.rss.entries()].sort((a, b) => a[0] - b[0]),
      sources: Object.fromEntries(s.sources),
      tiles: tiles(s.grid).map((t) => ({ ...t, shared: (owners.get(t.x + "/" + t.y) ?? 0) > 1 })),
      trail: s.trail,
      trailStep: s.trailStep,
      extra: s.extra,
      shared: s.shared.size,
      only: [...all.values()].filter((set) => set.size === 1 && set.has(i)).length,
    })),
  };
}
export type Study = ReturnType<typeof study>;
