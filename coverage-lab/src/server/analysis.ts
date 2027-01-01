import { periodOf, utcOffset } from "../collector/periods.ts";
import type { ReachRow, CellRow } from "../collector/accumulator.ts";
import type { StatsRow, MarkerRecord } from "../store/db.ts";
import type { History, BlockSummary } from "./history.ts";

export const DAY = 86400;
export const dirs = Array.from({ length: 8 }, (_, i) => i);
export function direction(slice: number) {
  return Math.floor(((slice + 5) % 72) / 9);
}
export const numeric = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export function median(values: (number | null)[]): number | null {
  const v = values.filter(numeric).sort((a, b) => a - b);
  return v.length ? (v[Math.floor((v.length - 1) / 2)]! + v[Math.floor(v.length / 2)]!) / 2 : null;
}
export function good(b: BlockSummary | undefined, demo = false) {
  // Real receivers are polled once a second. Synthetic history has 2-second ticks.
  // An interrupted recorder can miss polls without counting any failed requests.
  return (
    !!b &&
    b.end - b.start === 600 &&
    b.pollsOk !== null &&
    b.pollsOk >= (demo ? 285 : 570) &&
    b.pollsFailed !== null &&
    b.pollsOk / (b.pollsOk + b.pollsFailed) >= 0.95
  );
}
export function sectors(rows: ReachRow[], band = -1) {
  return dirs.map((dir) => {
    const data = rows.filter((r) => r.band === band && direction(r.slice) === dir && r.positions > 0);
    const samples = data.filter((r) => r.positions >= 20);
    return {
      dir,
      positions: data.reduce((s, r) => s + r.positions, 0),
      max: data.length ? Math.max(...data.map((r) => r.maxKm)) : null,
      reach: samples.length >= 5 ? median(samples.map((r) => r.p995Km)) : null,
      slices: samples.length,
    };
  });
}

export interface GainSample {
  gain: number;
  count: number;
  stable: number;
  matched: number;
  rate: number | null;
  strong: number | null;
  noise: number | null;
  signal: number | null;
  range: number | null;
}
type Mix = number[] | null;
// Assign recorded fixes to 8 bearing × 3 distance × 3 altitude bins. These
// are local traffic proxies. A change in reception can itself reshape this mix.
export function trafficMix(cells: CellRow[]): Mix {
  const v = Array<number>(8 * 3 * 3).fill(0);
  let total = 0,
    known = 0;
  for (const c of cells) {
    total += c.positions;
    const r = c.ring < 5 ? 0 : c.ring < 15 ? 1 : 2,
      offset = 9 * direction(c.slice) + r * 3;
    for (const [i, x] of c.bandPositions.entries()) {
      known += x;
      v[offset + i]! += x;
    }
  }
  return total >= 100 && known >= 0.8 * total ? v.map((x) => x / known) : null;
}
type BlockEvidence = {
  start: number;
  stratum: string;
  traffic: number;
  rate: number;
  strong: number;
  pos: number | null;
  distance: number | null;
  mix?: Mix;
};
function pairCost(a: BlockEvidence, b: BlockEvidence) {
  if (a.stratum !== b.stratum) return Infinity;
  const load = Math.min(a.traffic, b.traffic) / Math.max(a.traffic, b.traffic);
  if (load < 0.75) return Infinity;
  if (a.mix === undefined && b.mix === undefined) return 1 - load;
  if (!a.mix || !b.mix || a.mix.length !== b.mix.length) return Infinity;
  const v = b.mix;
  const tv = a.mix.reduce((z, x, i) => z + Math.abs(x - v[i]!), 0) / 2;
  return tv <= 0.35 ? tv + 1 - load : Infinity;
}
export function gainStudy(rows: StatsRow[], blocks: BlockSummary[], zone: string, demo = false, mix?: (start: number) => Mix) {
  const observed = new Map<number, StatsRow[]>(),
    groups = new Map<number, StatsRow[]>();
  const eligible = new Map<number, BlockEvidence[]>();
  const ok = new Set(blocks.filter((b) => good(b, demo)).map((b) => b.start));
  const seen = new Set<number>();
  let first = Infinity,
    last = -Infinity;
  for (const r of [...rows].sort((a, b) => a.time - b.time)) {
    if (!Number.isFinite(r.time) || seen.has(r.time)) continue;
    seen.add(r.time);
    if (numeric(r.gainDb)) {
      if (!observed.has(r.gainDb)) observed.set(r.gainDb, []);
      observed.get(r.gainDb)!.push(r);
      first = Math.min(r.time, first);
      last = Math.max(r.time, last);
    }
    const start = Math.floor(r.time / 600) * 600;
    const t = ok.has(start) ? start : start + (r.time - start >= 300 ? 300 : -300);
    if (!ok.has(t)) continue;
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t)!.push(r);
  }
  let missingMix = 0;
  for (const [start, rs] of groups) {
    const gain = rs[0]?.gainDb;
    if (!numeric(gain) || rs.some((r) => r.gainDb !== gain)) continue;
    // A receiver's last1min is a rolling statistic. Overlapping repeats do not
    // create independent minutes. Require eight distinct, spread-out samples.
    const useful: StatsRow[] = [];
    for (const r of rs) {
      if (
        (r.aircraftWithPos ?? 0) < 5 ||
        (r.messagesValid ?? 0) <= 0 ||
        !numeric(r.strongSignals) ||
        r.strongSignals < 0 ||
        r.strongSignals > r.messagesValid! ||
        r.time - (useful.at(-1)?.time ?? -Infinity) < 50
      )
        continue;
      useful.push(r);
    }
    if (useful.length < 8 || useful.at(-1)!.time - useful[0]!.time < 410) continue;
    const traffic = median(useful.map((r) => r.aircraftWithPos))!;
    const geometry = mix?.(start);
    if (geometry === null) missingMix++;
    if (!eligible.has(gain)) eligible.set(gain, []);
    eligible.get(gain)!.push({
      start,
      traffic,
      mix: geometry,
      stratum: Math.floor(((start + utcOffset(start, zone)) % DAY) / 14400) + "-" + Math.floor(Math.log2(traffic / 5)),
      rate: median(useful.map((r) => r.messagesValid! / 60 / r.aircraftWithPos!))!,
      strong: median(useful.map((r) => (100 * r.strongSignals!) / r.messagesValid!))!,
      pos:
        useful.filter((r) => numeric(r.positions)).length >= 8
          ? median(useful.map((r) => (r.positions === null ? null : r.positions / r.aircraftWithPos!)))
          : null,
      distance: useful.filter((r) => numeric(r.maxDistanceM)).length >= 8 ? median(useful.map((r) => r.maxDistanceM)) : null,
    });
  }
  const samples: GainSample[] = Array.from(observed, ([gain, rs]) => {
    const stable = eligible.get(gain) ?? [];
    return {
      gain,
      count: rs.length,
      stable: stable.length,
      matched: 0,
      rate: median(stable.map((x) => x.rate)),
      strong: median(
        rs.map((r) => (r.messagesValid && r.strongSignals !== null ? (100 * r.strongSignals) / r.messagesValid : null)),
      ),
      signal: median(rs.map((r) => r.signalDbfs)),
      noise: median(rs.map((r) => r.noiseDbfs)),
      range: median(rs.map((r) => (r.maxDistanceM === null ? null : r.maxDistanceM / 1000))),
    };
  }).sort((a, b) => a.gain - b.gain);
  const candidates = samples.filter((x) => x.stable >= 3);
  let suggested: number | null = null,
    advantage: number | null = null;
  const evidence = new Map<number, number[]>(),
    matched = new Map<number, Set<number>>();
  for (const s of samples) {
    evidence.set(s.gain, []);
    matched.set(s.gain, new Set());
  }
  let complete = 0,
    pairs = 0,
    qualified = 0,
    missingSafeguard = false;
  // Within a comparison each stable block can be used at most once. Match
  // nearest traffic/geometry first and evaluate the exact same pairs both ways.
  for (const [k, a] of samples.entries())
    for (const b of samples.slice(k + 1)) {
      if (!a.stable || !b.stable) continue;
      const edges: { x: BlockEvidence; y: BlockEvidence; cost: number }[] = [];
      for (const x of eligible.get(a.gain)!)
        for (const y of eligible.get(b.gain)!) {
          const cost = pairCost(x, y);
          if (Number.isFinite(cost)) edges.push({ x, y, cost });
        }
      const used = new Set<number>();
      const chosen = edges
        .sort((a, b) => a.cost - b.cost)
        .filter(({ x, y }) => {
          if (used.has(x.start) || used.has(y.start)) return false;
          used.add(x.start);
          used.add(y.start);
          matched.get(a.gain)!.add(x.start);
          matched.get(b.gain)!.add(y.start);
          return true;
        });
      pairs += chosen.length;
      if (chosen.length < 3 || new Set(chosen.map((p) => p.x.stratum)).size < 2) continue;
      qualified++;
      if (
        !chosen.every(({ x, y }) => [x, y].every((m) => numeric(m.pos) && m.pos > 0 && numeric(m.distance) && m.distance > 0))
      ) {
        missingSafeguard = true;
        continue;
      }
      complete++;
      for (const reverse of [false, true]) {
        const arm = reverse ? b : a;
        const effect = (fn: (x: BlockEvidence, y: BlockEvidence) => number) =>
          median(chosen.map(({ x, y }) => (reverse ? fn(y, x) : fn(x, y))))!;
        const lift = effect((x, y) => 100 * (x.rate / y.rate - 1));
        if (
          lift >= 5 &&
          effect((x, y) => x.pos! / y.pos!) >= 0.98 &&
          effect((x, y) => x.distance! / y.distance!) >= 0.95 &&
          effect((x, y) => x.strong - y.strong) <= 1
        )
          evidence.get(arm.gain)!.push(lift);
      }
    }
  for (const s of samples) s.matched = matched.get(s.gain)!.size;
  if (candidates.length >= 2)
    for (const a of candidates) {
      const wins = evidence.get(a.gain)!;
      if (wins.length === candidates.length - 1) {
        suggested = a.gain;
        advantage = Math.min(...wins);
        break;
      }
    }
  const expected = (candidates.length * (candidates.length - 1)) / 2;
  const stage = !samples.length
    ? 0
    : samples.length < 2
      ? 1
      : candidates.length < 2
        ? 2
        : qualified < expected
          ? 3
          : complete < expected
            ? 4
            : 5;
  const reason =
    stage === 0
      ? "samples"
      : stage === 1
        ? "single"
        : stage === 2
          ? "stable"
          : stage === 3
            ? missingMix
              ? "geometry"
              : "traffic"
            : stage === 4
              ? "incomplete"
              : suggested === null
                ? "safeguards"
                : "trial";
  return {
    samples,
    suggested,
    advantage,
    comparable: complete > 0,
    eligible: candidates.length,
    elapsed: Number.isFinite(first) ? last - first : 0,
    observed: samples.reduce((n, x) => n + x.count, 0),
    pairs,
    qualified,
    stage,
    reason,
    missingMix,
    missingSafeguard,
    geometryChecked: !!mix,
  };
}

export interface PeriodData {
  valid: boolean;
  reach: ReachRow[];
}
export function match(a: PeriodData, b: PeriodData, band: number, dir: number) {
  const slices = (p: PeriodData) =>
    new Map(
      p.reach
        .filter((r) => r.band === band && direction(r.slice) === dir && r.positions >= 20 && numeric(r.p995Km))
        .map((r) => [r.slice, r.p995Km]),
    );
  const x = slices(a),
    y = slices(b),
    shared = [...x.keys()].filter((k) => y.has(k));
  const why = !a.valid || !b.valid ? "gaps" : shared.length < 5 ? "sample" : null;
  const before = why ? null : median(shared.map((k) => x.get(k)!)),
    after = why ? null : median(shared.map((k) => y.get(k)!));
  return { before, after, diff: before !== null && after !== null ? after - before : null, n: shared.length, why };
}
export function summarize(pairs: ReturnType<typeof match>[]) {
  const v = pairs.map((p) => p.diff).filter(numeric);
  const plus = v.filter((n) => n >= 20).length,
    minus = v.filter((n) => n <= -20).length;
  const state = v.length < 4 ? "few" : plus >= 4 && !minus ? "up" : minus >= 4 && !plus ? "down" : "mixed";
  return { pairs, count: v.length, plus, minus, state, delta: v.length >= 4 ? median(v) : null };
}
export function comparison(h: History, marker: MarkerRecord, days: 2 | 7, now: number, zone: string, demo = false) {
  const last = marker.source === "auto" && numeric(marker.data?.lastTime) ? marker.data.lastTime : marker.time;
  const after = periodOf("hour", last, zone).end;
  const before = after - days * DAY;
  const end = after + DAY;
  const range = h.range();
  const available = Math.min(now, range.last ?? 0);
  const progress = Math.max(0, Math.min(6, Math.floor((available - after) / 14400)));
  const first = marker.source === "auto" && numeric(marker.data?.firstTime) ? marker.data.firstTime : marker.time;
  const missing = range.first === null || range.first >= before + DAY || before + DAY > first;
  const context = h.series(before, Math.min(end, Math.max(before + 1, now)));
  const index = new Map(context.blocks.map((b) => [b.start, b]));
  const window = (start: number): PeriodData => {
    const valid =
      start + 14400 <= available && Array.from({ length: 24 }, (_, i) => good(index.get(start + i * 600), demo)).every(Boolean);
    return { valid, reach: valid ? h.window(start, start + 14400).reach : [] };
  };
  const periods = Array.from({ length: 6 }, (_, i) => {
    if (missing || i >= progress) return null;
    const a = window(before + i * 14400);
    return [a, a.valid ? window(after + i * 14400) : { valid: false, reach: [] }] as const;
  });
  const data = [-1, 0, 1, 2].map((band) =>
    dirs.map((dir) =>
      summarize(
        periods.map((p) =>
          p ? match(p[0], p[1], band, dir) : { before: null, after: null, diff: null, n: 0, why: missing ? "gaps" : "waiting" },
        ),
      ),
    ),
  );
  return {
    id: marker.id,
    days,
    before,
    after,
    end,
    progress,
    missing,
    data,
    other: context.markers.filter((m) => m.id !== marker.id).length,
    gains: [before, after].map(
      (t) =>
        Array.from(
          new Set(
            h
              .receiverMinutes(t, Math.min(t + DAY, now))
              .map((r) => r.gainDb)
              .filter(numeric),
          ),
        ).length,
    ),
  };
}

export function calendar(t: number, zone: string, weekly: boolean) {
  let { start, end } = periodOf("day", t, zone);
  if (weekly) {
    const weekday = (new Date((start + utcOffset(start, zone)) * 1000).getUTCDay() + 6) % 7;
    for (let i = 0; i < weekday; i++) start = periodOf("day", start - 1, zone).start;
    for (let i = weekday; i < 6; i++) end = periodOf("day", end + 1, zone).end;
  }
  return { start, end };
}
export function report(h: History, start: number, end: number, weekly: boolean, until: number, demo = false) {
  const to = Math.min(end, until);
  const series = h.series(start, Math.max(start + 1, to));
  const blocks = series.blocks.filter((b) => b.end <= to);
  const metrics = h.receiverMinutes(start, to);
  const attempts = blocks.reduce((s, b) => s + (b.pollsOk ?? 0) + (b.pollsFailed ?? 0), 0);
  const ok = blocks.reduce((s, b) => s + (b.pollsOk ?? 0), 0);
  const valid = blocks.filter((b) => good(b, demo));
  const positions = blocks.reduce((s, b) => s + b.positions, 0);
  const rows = blocks.length ? h.window(start, blocks.at(-1)!.end).reach : [];
  const perGain = metrics.map((r) => r.gainDb).filter(numeric);
  return {
    weekly,
    start,
    end,
    until: to,
    positions,
    blocks: blocks.length,
    expected: Math.floor((to - start) / 600),
    valid: valid.length,
    success: attempts ? (100 * ok) / attempts : null,
    attempts,
    errors: attempts - ok,
    max: positions ? Math.max(...blocks.map((b) => b.maxKm ?? 0)) : null,
    dirs: sectors(rows),
    gainMin: perGain.length ? Math.min(...perGain) : null,
    gainMax: perGain.length ? Math.max(...perGain) : null,
    changes: series.markers.filter((m) => m.source === "manual").length,
    peak: blocks.length ? Math.max(...blocks.map((b) => b.uniqueAircraft)) : null,
    messages: metrics.reduce((s, r) => s + (r.messagesValid ?? 0), 0),
    minutes: metrics.length,
  };
}
export type Report = ReturnType<typeof report>;
export type Comparison = ReturnType<typeof comparison>;
