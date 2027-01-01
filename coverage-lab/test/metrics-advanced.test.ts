import { describe, it, expect } from "vitest";
import { metrics, study, coobserved, type StudyQuery } from "../src/fleet/study.ts";
import type { Frame, Point } from "../src/fleet/tracks.ts";
import { gainStudy, trafficMix } from "../src/server/analysis.ts";
import type { CellRow } from "../src/collector/accumulator.ts";
import type { StatsRow } from "../src/store/db.ts";

const epoch = 1800000000;
const query: StudyQuery = {
  from: epoch,
  to: epoch + 120,
  step: 10,
  min: 0,
  max: 350,
  low: -2000,
  high: 100000,
  private: true,
  ref: true,
  direct: true,
  replay: false,
  zone: "UTC",
};
function p(i: number, t: number, d = 50): Point {
  return [i, epoch + t, d, 20, 22000, -13, 1.1 + i * 0.0001, 1.05 + t * 0.001, "ABC", "adsb_icao"];
}
function frame(sec: number, size = 22, delay = 0, skew = 0): Frame {
  return {
    t: epoch + sec + delay,
    s: epoch + sec + skew,
    g: 34,
    mode: "fixed",
    origin: { lat: 1, lon: 1 },
    points: Array.from({ length: size }, (_, i) => {
      const v = p(i + 1, sec);
      v[1] += skew;
      return v;
    }),
  };
}
const arr = (num: number, create: (i: number) => Frame) => Array.from({ length: num }, (_, i) => create(i));
describe("Range weighting", () => {
  it("counts every position but one peak per aircraft or pass", () => {
    const m = metrics([...Array.from({ length: 100 }, (_, i) => p(1, i, 10)), p(2, 10, 125), p(1, 161, 90)]);
    expect(m.ranges.position).toEqual({ n: 102, p50: 10, p95: 10 });
    expect(m.ranges.aircraft).toEqual({ n: 2, p50: 90, p95: 125 });
    expect(m.ranges.pass).toEqual({ n: 3, p50: 90, p95: 125 });
    expect(m.max).toBe(125);
  });
  it("replaces earlier peaks, keeps separate altitude and direction samples and separates outages", () => {
    const stream = arr(3, (i) => frame(i === 2 ? 16 : i, 2));
    for (const [i, f] of stream.entries()) {
      f.points[0]![2] = i === 2 ? 145 : 60 + 30 * i;
      f.points[1]![3] = 203;
      f.points[1]![4] = 5100;
    }
    const s = study([stream], query).sites[0]!;
    expect(s.sectors[2]!.ranges.pass).toEqual({ n: 2, p50: 90, p95: 145 });
    expect(s.heights[1]!.ranges.pass.n).toBe(2);
    expect(s.heights[3]!.ranges.pass.p50).toBe(90);
    expect(s.heights[0]!.ranges.pass).toEqual({ n: 0, p50: null, p95: null });
    expect(s.total.ranges.aircraft.n).toBe(2);
  });
  it("does not split one visit for a delayed source or a 60 s interval", () => {
    const samples = arr(4, (i) => frame(i, 3, 7));
    expect(study([samples], query).sites[0]!.total.passes).toBe(3);
    expect(metrics([p(2, 0), p(2, 60), p(2, 121)]).ranges.pass.n).toBe(2);
  });
});
describe("Detection validity", () => {
  it("aligns slow irregular remote arrivals by source and position time", () => {
    const a = arr(42, (i) => frame(i, 20)),
      b = arr(14, (i) => frame(3 * i, 25, 8 + (i % 3) * 0.85));
    const result = study([a, b], query);
    expect(result.pairedSeconds).toBe(39);
    expect(result.timing?.skew).toBe(0);
    expect(result.sites[0]!.total.ref).toMatchObject({ matched: 20, total: 25, rate: 80, confidence: "low" });
    expect(result.sites[1]!.timing.age95).toBeGreaterThan(9);
  });
  it("suppresses a confirmed source offset without converting network delay into clock correction", () => {
    const r = study([arr(35, (i) => frame(i, 20)), arr(35, (i) => frame(i, 25, 0.2, 6))], query);
    expect(r.timing).toMatchObject({ skew: 6, unsuitable: "clock" });
    expect(r.sites[0]!.total.ref.rate).toBeNull();
  });
  it("withholds an ambiguous high-lag comparison without coincident location evidence", () => {
    const r = study(
      [
        arr(10, (i) => frame(i, 20)),
        arr(10, (i) => {
          const f = frame(i, 25, 7);
          f.points.forEach((x) => (x[6]! += 0.004));
          return f;
        }),
      ],
      query,
    );
    expect(r.timing).toMatchObject({ skew: null, unsuitable: "clock" });
    expect(r.sites[0]!.total.ref.rate).toBeNull();
  });
  it("rejects identical repeated feeds even if configured through two different names", () => {
    const r = study(
      [
        arr(20, (i) => frame(i)),
        arr(20, (i) => {
          const f = frame(i, 22, 3);
          f.points.reverse();
          return f;
        }),
      ],
      query,
    );
    expect(r.timing?.unsuitable).toBe("duplicate");
    expect(r.sites[0]!.total.ref).toMatchObject({ rate: null, ci: null });
  });
  it("ignores repeated files and repeated fixes at independent times", () => {
    const v = frame(1);
    v.points = frame(0).points;
    const copy = frame(0, 22, 0.25);
    const r = study([[frame(0), copy, v, frame(2)], arr(3, (i) => frame(i, 26))], query);
    expect(r.sites[0]!.timing).toMatchObject({ duplicates: 1, repeatedFixes: 22 });
    expect(r.sites[0]!.total.n).toBe(44);
  });
  it("excludes stale positions, non-ICAO, mixed sources, invalid coordinates and outlying altitude", () => {
    const direct = p(10, 1);
    for (const patch of [{ 9: "mlat" }, { 9: "adsr_icao" }, { 9: "adsb_other" }, { 0: 0 }, { 6: 95 }, { 7: 181 }, { 4: 30000 }]) {
      expect(coobserved(direct, Object.assign(p(10, 1), patch))).toBe(false);
    }
    const r = study(
      [
        arr(5, (i) => frame(i, 25)),
        arr(5, (i) => {
          const f = frame(i);
          f.points.forEach((x) => (x[1] -= 16));
          return f;
        }),
      ],
      query,
    );
    expect(r.sites[0]!.total.ref.rate).toBeNull();
  });
  it("gates temporal overlap independently from the visit count", () => {
    const r = study([arr(55, (i) => frame(i, 25)), arr(14, (i) => frame(i, 35))], query);
    expect(r.timing?.unsuitable).toBe("overlap");
    expect(r.sites[0]!.total.ref).toMatchObject({ total: 35, rate: null });
  });
  it("limits distant receivers to an explicit shared intersection", () => {
    const far = arr(10, (i) => ({ ...frame(i, 26), origin: { lat: 1, lon: 5 } }));
    const one = arr(10, (i) => frame(i));
    const unrestricted = study([one, far], { ...query, max: 1301 });
    expect(unrestricted.timing?.unsuitable).toBe("volume");
    expect(study([one, far], query).sites[0]!.total.ref.total).toBe(0);
    expect(study([one, far], { ...query, max: 480 }).sites[0]!.total.ref.total).toBe(26);
  });
  it("limits effective sample size and widens intervals for repeated visits", () => {
    const cluster = (k: number) => arr(8, (i) => frame(Math.floor(i / 2) * 24 + (i % 2), k));
    const r = study([cluster(8), cluster(10)], query);
    const values = r.sites[0]!.total.ref;
    expect(values).toMatchObject({ total: 40, effective: 10, aircraft: 10, rate: 80 });
    const independent = study([arr(6, (i) => frame(i, 32)), arr(6, (i) => frame(i, 40))], query).sites[0]!.total.ref;
    expect(values.ci![1]! - values.ci![0]!).toBeGreaterThan(independent.ci![1]! - independent.ci![0]!);
  });
  it("downgrades the same sample when lag quality or time coverage changes", () => {
    const a = arr(75, (i) => frame(i, 22)),
      b = arr(75, (i) => frame(i, 26));
    const one = study([a, b], { ...query, to: epoch + 80 });
    expect(one.sites[0]!.total.ref.confidence).toBe("moderate");
    const delayed = study([a, arr(75, (i) => frame(i, 26, 6))], { ...query, to: epoch + 90 });
    expect(delayed.sites[0]!.total.ref.confidence).toBe("low");
  });
});
function trials() {
  const blocks = Array.from({ length: 6 }, (_, i) => ({
    start: epoch + i * 600,
    end: epoch + i * 600 + 600,
    positions: 900,
    uniqueAircraft: 22,
    pollsOk: 600,
    pollsFailed: 0,
    maxKm: 215,
  }));
  const stats = blocks.flatMap(({ start }, i) =>
    Array.from({ length: 10 }, (_, j): StatsRow => {
      const n = i < 4 ? 10 : 24;
      return {
        time: start + j * 60,
        gainDb: i % 2 ? 41 : 33,
        aircraftWithPos: n,
        messagesValid: n * 60 * (i % 2 ? 12 : 10),
        positions: n * 35,
        maxDistanceM: 210000,
        strongSignals: n * 6,
        signalDbfs: -10,
        peakSignalDbfs: -5,
        noiseDbfs: -30,
      };
    }),
  );
  return { blocks, stats };
}
const cell: CellRow = {
  slice: 0,
  ring: 2,
  positions: 1500,
  uniqueAircraft: 52,
  minAltFt: 11000,
  rssiSum: 0,
  rssiCount: 0,
  bandPositions: [0, 1500, 0],
  aircraftSeconds: 2000,
  messages: 22000,
};
describe("Geometry-controlled gain", () => {
  it("requires matched altitude, distance and direction mixes before suggesting a trial", () => {
    const { blocks, stats } = trials();
    const r = gainStudy(stats, blocks, "UTC", false, () => trafficMix([cell]));
    expect(r).toMatchObject({ stage: 5, suggested: 41, pairs: 3, observed: 60, geometryChecked: true });
    expect(r.samples.map((x) => x.matched)).toEqual([3, 3]);
    for (const patch of [{ slice: 20 }, { ring: 31 }, { bandPositions: [1500, 0, 0] as [number, number, number] }]) {
      const v = gainStudy(stats, blocks, "UTC", false, (x) => trafficMix([x % 1200 ? { ...cell, ...patch } : cell]));
      expect(v).toMatchObject({ stage: 3, reason: "traffic", pairs: 0, suggested: null });
    }
  });
  it("withholds a result on absent geometry, missing safeguards and repeated minutes", () => {
    const { blocks, stats } = trials();
    expect(gainStudy(stats, blocks, "UTC", false, () => null).reason).toBe("geometry");
    const noRange = stats.map((x) => ({ ...x, maxDistanceM: null }));
    expect(gainStudy(noRange, blocks, "UTC", false, () => trafficMix([cell]))).toMatchObject({
      reason: "incomplete",
      suggested: null,
    });
    const repeated = stats.flatMap((x) => [x, x]);
    expect(gainStudy(repeated, blocks, "UTC").observed).toBe(60);
    expect(gainStudy([], blocks, "UTC")).toMatchObject({ observed: 0, suggested: null, stage: 0 });
  });
});
