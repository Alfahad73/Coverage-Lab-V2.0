import { describe, expect, it } from "vitest";
import { calendar, comparison, direction, gainStudy, good, match, sectors, summarize } from "../src/server/analysis.ts";
import { directionalLoss, reconcile, sudden } from "../src/server/monitor.ts";
import type { StatsRow, MarkerRecord } from "../src/store/db.ts";
import type { BlockSummary, History } from "../src/server/history.ts";

const block = (start: number): BlockSummary => ({
  start,
  end: start + 600,
  positions: 1000,
  pollsOk: 600,
  pollsFailed: 0,
  maxKm: 130,
  uniqueAircraft: 15,
});
const points = (km: number) =>
  Array.from({ length: 72 }, (_, slice) => ({ slice, band: -1, positions: 120, maxKm: km + 10, p995Km: km }));
const minute = (t: number, gain: number, aircraft: number, rate: number, strong = 1): StatsRow => ({
  time: t,
  gainDb: gain,
  aircraftWithPos: aircraft,
  positions: 1000,
  signalDbfs: -16,
  noiseDbfs: -30,
  peakSignalDbfs: -5,
  messagesValid: rate * aircraft * 60,
  strongSignals: (rate * aircraft * 60 * strong) / 100,
  maxDistanceM: 108000,
});
function signals(large = 12, penalty = 1, shift = false) {
  const blocks = Array.from({ length: 6 }, (_, i) => block(i * 600));
  const rows = blocks.flatMap((b, i) =>
    Array.from({ length: 10 }, (_, j) =>
      minute(b.start + j * 60, i % 2 ? 40 : 35, shift && i % 2 ? 80 : i >= 4 ? 30 : 10, i % 2 ? large : 10, i % 2 ? penalty : 1),
    ),
  );
  return { rows, blocks };
}

describe("Gain trials", () => {
  it("only suggests a measured gain with repeated matched improvements", () => {
    const { rows, blocks } = signals();
    expect(gainStudy(rows, blocks, "UTC").suggested).toBe(40);
    expect(gainStudy(rows, blocks, "UTC").advantage).toBeCloseTo(20);
    rows[1]!.gainDb = 39;
    const g = gainStudy(rows, blocks, "UTC");
    expect(g.suggested).toBeNull();
    expect(g.samples.map((x) => x.gain)).toEqual([35, 39, 40]);
  });
  it("abstains for ties, different traffic, degraded polling and strong-signal penalty", () => {
    for (const { rows, blocks } of [signals(10), signals(12, 4), signals(13, 1, true)])
      expect(gainStudy(rows, blocks, "UTC").suggested).toBeNull();
    const { rows, blocks } = signals();
    blocks[1]!.pollsOk = 0;
    expect(gainStudy(rows, blocks, "UTC").suggested).toBeNull();
  });
});

describe("Coverage comparisons", () => {
  it("matches headings including north wraparound and excludes incomplete samples", () => {
    expect(direction(67)).toBe(0);
    expect(direction(3)).toBe(0);
    expect(direction(4)).toBe(1);
    const a = { valid: true, reach: points(200) },
      b = { valid: true, reach: points(245) };
    const one = match(a, b, -1, 0);
    expect(one.n).toBe(9);
    expect(one.diff).toBe(45);
    expect(match(a, b, 1, 0).diff).toBeNull();
    expect(match({ ...a, valid: false }, b, -1, 0).why).toBe("gaps");
    expect(summarize(Array(3).fill(one)).delta).toBeNull();
    expect(summarize(Array(4).fill(one)).state).toBe("up");
    expect(summarize([...Array(5).fill(one), match(b, a, -1, 0)]).state).toBe("mixed");
  });
  it("compares the same six periods, excludes missing blocks, and waits for the end of gain runs", () => {
    const when = 1798564260;
    const m: MarkerRecord = {
      id: 7,
      time: when,
      kind: "gain",
      label: "test",
      notes: null,
      source: "auto",
      data: { firstTime: when, lastTime: when + 3600 },
    };
    const fake = {
      range: () => ({ first: when - 10 * 86400, last: when + 3 * 86400 }),
      series: (from: number, to: number) => ({
        blocks: Array.from({ length: Math.ceil((to - from) / 600) }, (_, i) => block(from + i * 600)).slice(1),
        markers: [m],
      }),
      window: (from: number) => ({ reach: points(from >= when ? 300 : 250) }),
      receiverMinutes: () => [],
    } as unknown as History;
    const r = comparison(fake, m, 2, when + 2 * 86400, "UTC");
    expect(r.after).toBeGreaterThan(when + 3600);
    expect(r.data[0]![2]!.count).toBe(5);
    expect(r.data[0]![2]!.delta).toBe(50);
    expect(comparison(fake, m, 2, when + 4800, "UTC").progress).toBe(0);
  });
});
describe("Monitoring", () => {
  it("detects repeated weakness, ignores normal quiet hours and isolated changes", () => {
    expect(sudden([20, 40], 150)).toBe(true);
    expect(sudden([20, 40], 90)).toBe(false);
    expect(sudden([170, 40], 150)).toBe(false);
    expect(good({ ...block(0), pollsOk: 94, pollsFailed: 6 })).toBe(false);
    expect(good({ ...block(0), pollsOk: 300 })).toBe(false);
    expect(good({ ...block(0), pollsOk: 300 }, true)).toBe(true);
    expect(good({ ...block(0), pollsOk: 570 })).toBe(true);
  });
  it("detects a sustained directional drop without blaming a general loss of traffic", () => {
    const normal = sectors(points(200));
    const low = normal.map((d) => (d.dir === 3 ? { ...d, reach: 100 } : d));
    const baseline = Array(5).fill(normal);
    expect(directionalLoss([...baseline, low])).toEqual([]);
    expect(directionalLoss([...baseline, low, low])).toMatchObject([{ dir: 3, kind: "direction", baseline: 200, current: 100 }]);
    expect(directionalLoss([...baseline, sectors([]), sectors([])])).toEqual([]);
  });
  it("keeps one incident until recovery, then reopens on a new outage", () => {
    const log = reconcile([], [{ kind: "feed" }], 100);
    expect(reconcile(log, [{ kind: "feed" }], 120)).toHaveLength(1);
    const ended = reconcile(log, [], 160);
    expect(ended[0]).toMatchObject({ start: 100, end: 160 });
    expect(reconcile(ended, [{ kind: "feed" }], 180)).toHaveLength(2);
  });
  it("uses station-local midnight and Monday including a 23-hour day", () => {
    const t = Date.parse("2026-03-08T12:00:00Z") / 1000;
    const d = calendar(t, "America/New_York", false);
    expect(d.end - d.start).toBe(23 * 3600);
    const w = calendar(t, "America/New_York", true);
    expect(w.end - w.start).toBe(167 * 3600);
    expect(new Date(w.start * 1000).getUTCDay()).toBe(1);
    const local = calendar(t, "Asia/Muscat", false);
    expect(new Date(local.start * 1000).getUTCHours()).toBe(20);
  });
});
