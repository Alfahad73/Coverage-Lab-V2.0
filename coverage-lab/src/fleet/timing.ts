import type { Frame, Point } from "./tracks.ts";

// Quantised streaming distributions. No flight identification or positions leave this module.
class Distribution {
  counts = new Map<number, number>();
  n = 0;
  add(value: number) {
    const tick = Math.round(Math.max(-60, Math.min(60, value)) * 100);
    this.counts.set(tick, (this.counts.get(tick) ?? 0) + 1);
    this.n++;
  }
  q(p: number) {
    let left = Math.ceil(this.n * p);
    for (const k of [...this.counts.keys()].sort((a, b) => a - b)) {
      left -= this.counts.get(k)!;
      if (left <= 0) return k / 100;
    }
    return null;
  }
}
export class FeedTiming {
  duplicates = 0;
  repeatedFixes = 0;
  rejected = 0;
  fixes = 0;
  direct = 0;
  age = new Distribution();
  cadence = new Distribution();
  fixAge = new Distribution();
  spans: [number, number][] = [];
  private active = new Map<number, number>();
  private source = 0;
  private edge = 0;
  observe(f: Frame) {
    const t = f.s!;
    this.age.add(f.t - t);
    const gap = t - this.source;
    if (this.source && gap > 0) this.cadence.add(gap);
    if (!this.source || gap > 5 || gap <= 0) {
      this.edge = t;
      this.spans.push([t, t]);
    } else this.spans.at(-1)![1] = t;
    this.source = t;
    this.active.set(Math.floor(t), this.edge);
    if (this.active.size > 150) for (const x of this.active.keys()) if (x < t - 110) this.active.delete(x);
    return this.edge;
  }
  // Require source time coverage at this fix, not merely two near-by arrival times.
  // A gap over 5 s always breaks the overlap, including with slower remote feeds.
  covering(t: number) {
    const sec = Math.floor(t);
    for (let d = 0; d <= 5; d++) {
      const start = this.active.get(sec + d);
      if (start !== undefined && start <= t + 0.5) return start;
    }
    return null;
  }
  summary() {
    return {
      age: this.age.q(0.5),
      age95: this.age.q(0.95),
      cadence: this.cadence.q(0.5),
      cadence95: this.cadence.q(0.95),
      observationAge95: this.fixAge.q(0.95),
      duplicates: this.duplicates,
      repeatedFixes: this.repeatedFixes,
      rejected: this.rejected,
      directFraction: this.fixes ? this.direct / this.fixes : null,
    };
  }
}
function overlap(a: FeedTiming, b: FeedTiming) {
  let i = 0,
    j = 0,
    seconds = 0;
  while (i < a.spans.length && j < b.spans.length) {
    const x = a.spans[i]!,
      y = b.spans[j]!;
    seconds += Math.max(0, Math.min(x[1], y[1]) - Math.max(x[0], y[0]));
    if (x[1] < y[1]) i++;
    else j++;
  }
  return seconds;
}
// No assumption that network delay equals clock skew. Measure relative timestamps only
// at geolocated coincidences. An unresolved offset suppresses detection percentages.
export class PairTiming {
  private offsets = new Distribution();
  private aircraft = new Set<number>();
  private target = new Map<string, Frame>();
  private reference = new Map<string, Frame>();
  private same = 0;
  private counts = [0, 0];
  fingerprint(f: Frame, index: number) {
    if (index > 1 || !f.points.length || f.s === null) return;
    this.counts[index]!++;
    const local = index === 0 ? this.target : this.reference;
    const remote = index === 0 ? this.reference : this.target;
    const key = String(Math.round(f.s * 1000));
    local.set(key, f);
    if (local.size > 45) local.delete(local.keys().next().value!);
    const other = remote.get(key);
    if (!other || other.points.length !== f.points.length) return;
    const samples = new Map(f.points.map((p) => [p[0], p]));
    if (
      other.points.every((p) => {
        const x = samples.get(p[0]);
        return !!x && p[1] === x[1] && p[5] === x[5] && p[6] === x[6] && p[7] === x[7];
      })
    )
      this.same++;
  }
  add(ref: Point, near: Point[]) {
    let best: number | null = null;
    for (const p of near) {
      const dt = ref[1] - p[1];
      if (Math.abs(dt) > 12 || (best !== null && Math.abs(dt) >= Math.abs(best))) continue;
      if (Math.abs(ref[6]! - p[6]!) > 0.0001 || Math.abs(ref[7]! - p[7]!) > 0.0001) continue;
      if (ref[4] !== null && p[4] !== null && Math.abs(ref[4] - p[4]) > 150) continue;
      best = dt;
    }
    if (best !== null) {
      this.aircraft.add(ref[0]);
      this.offsets.add(best);
    }
  }
  quality(a: FeedTiming, b: FeedTiming, duration: number, shared: number, spatialLimit: boolean) {
    const span = (s: FeedTiming) => s.spans.reduce((n, [x, y]) => n + (y - x), 0);
    const seconds = overlap(a, b),
      fraction = Math.min(1, seconds / Math.max(1, duration));
    const union = span(a) + span(b) - seconds,
      sharedFraction = union > 0 ? Math.min(1, seconds / union) : 0;
    const reliable = this.aircraft.size >= 3 && this.offsets.n >= 12;
    const skew = reliable ? this.offsets.q(0.5) : null;
    const spread = reliable ? this.offsets.q(0.9)! - this.offsets.q(0.1)! : null;
    const delay = Math.abs((a.age.q(0.5) ?? 0) - (b.age.q(0.5) ?? 0));
    const duplicate = this.same >= 10 && this.same >= 0.95 * Math.min(this.counts[0]!, this.counts[1]!);
    const sparse = Math.max(a.cadence.q(0.5) ?? 0, b.cadence.q(0.5) ?? 0) > 5;
    const unsuitable = duplicate
      ? "duplicate"
      : !seconds || sharedFraction < 0.5
        ? "overlap"
        : spatialLimit
          ? "volume"
          : sparse
            ? "cadence"
            : (skew !== null ? Math.abs(skew) > 2 || spread! > 2 : delay > 3)
              ? "clock"
              : shared < 3
                ? "airspace"
                : null;
    const feeds = [a, b].map((s) => s.summary());
    const clean = feeds.every(
      (s, i) =>
        (s.directFraction ?? 0) >= 0.9 &&
        (s.age95 ?? 99) <= 3 &&
        (s.cadence95 ?? 99) <= 3 &&
        (s.observationAge95 ?? 99) <= 4 &&
        s.rejected + s.duplicates < Math.max(3, (i === 0 ? a : b).age.n * 0.05),
    );
    return {
      seconds,
      fraction,
      sharedFraction,
      spatialLimit,
      skew,
      spread,
      anchors: this.aircraft.size,
      shared,
      unsuitable,
      clean,
      high: !unsuitable && reliable && clean && fraction >= 0.9 && seconds >= 600 && shared >= 20,
      moderate: !unsuitable && clean && fraction >= 0.65 && seconds >= 60 && shared >= 5,
    };
  }
}
export type PairQuality = ReturnType<PairTiming["quality"]>;
