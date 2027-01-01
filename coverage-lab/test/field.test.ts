import { describe, it, expect } from "vitest";
import { forecast } from "../src/fleet/field.ts";
import {
  sample,
  forward,
  pathModel,
  world,
  fieldOfView,
  type DemSet,
} from "../web/src/lab/ground.ts";
import { distanceBearing } from "../src/collector/geo.ts";
const o = { lat: 12, lon: 6 };
const d: DemSet = {
  data: new Int16Array(101 * 101).fill(30),
  grids: [{ left: 5.5, top: 12.5, n: 101, res: 90, scale: 100, offset: 0 }],
};
describe("Geographic and elevation model", () => {
  it("plots real geodesic offsets at all quadrants", () => {
    for (const deg of [0, 20, 90, 125, 180, 265, 350]) {
      const [lon, lat] = forward(o, deg, 456),
        back = distanceBearing(o, { lat, lon });
      expect(back.km).toBeCloseTo(456, 6);
      expect(back.bearing).toBeCloseTo(deg, 5);
    }
    expect(world(o, 0, 0)[0]).toBeCloseTo(o.lon);
  });
  it("uses finer coverage when available and falls back to a valid coarser cell", () => {
    const pack = {
      grids: [...d.grids, { ...d.grids[0]!, offset: d.data.length }],
      data: new Int16Array([...d.data, ...Array.from(d.data, () => 55)]),
    };
    expect(sample(pack, 6, 12)).toBe(55);
    pack.data.fill(-32768, d.data.length);
    expect(sample(pack, 6, 12)).toBe(30);
    expect(sample(pack, 9, 15)).toBeNull();
  });
  it("does not mistake terrain gaps for clear paths", () => {
    expect(pathModel(d, o, 2, 90, 110, 20000)?.complete).toBe(false);
    expect(pathModel(d, o, 2, 90, 110, 20000)?.required).toBeNull();
    expect(pathModel(d, { lat: 8, lon: 5 }, 2, 90, 50, 10000)).toBeNull();
    expect(pathModel(d, o, 2, 90, 0, 10000)).toBeNull();
  });
  it("separates ground, MSL and propagation assumptions", () => {
    const a = pathModel(d, o, 9, 90, 40, 5000)!,
      b = pathModel(d, o, 9, 90, 40, 5000, 1)!;
    expect(a.start).toBe(39);
    expect(a.ground).toBe(30);
    expect(a.horizon).toBeCloseTo(12.3654, 3);
    expect(a.horizon).toBeGreaterThan(b.horizon);
    expect(a.points.at(-1)!.line).toBeCloseTo(1524);
    expect(a.obstruction).toBeNull();
  });
  it("detects the blocked ray without affecting the reverse bearing", () => {
    const mountain = { ...d, data: d.data.slice() };
    mountain.data[50 * 101 + 65] = 2300;
    const v = fieldOfView(mountain, o, 5, 40, 5000, 4 / 3);
    expect(v[9]!.obstruction).toBeGreaterThan(14);
    expect(v[9]!.required).toBeGreaterThan(5000);
    expect(v[27]!.obstruction).toBeNull();
  });
});
const samples = Array.from({ length: 61 }, (_, i) => ({
  t: 600 + i * 60,
  cpu: 1,
  rss: 1024,
  bps: 5,
  bytes: 1024 + i * 100,
  lat: 0.1,
  ok: true,
  last: 100,
  pid: 1,
  n: 2,
}));
describe("Endurance observations", () => {
  it("withholds early storage projections", () => {
    expect(forecast(samples.slice(0, 9)).daily).toBeNull();
    expect(forecast([]).metrics.rss.p50).toBeNull();
  });
  it("predicts incremental growth independent of starting size", () => {
    const f = forecast(samples);
    expect(f.daily).toBe(144000);
    expect(f.low).toBe(144000);
    expect(f.windows).toBe(6);
    expect(f.metrics.study.n).toBe(0);
  });
  it("reports sampling interruption, restart and recovery separately", () => {
    const f = forecast([
      { ...samples[0]!, ok: false },
      { ...samples[7]!, pid: 2 },
    ]);
    expect(f.restarts).toBe(1);
    expect(f.recoveries).toBe(1);
    expect(f.gaps).toBe(360);
    expect(f.successful).toBe(1);
  });
});
