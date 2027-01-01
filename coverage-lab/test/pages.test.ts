import { describe, expect, it } from "vitest";
import { answer, limit, octants, profile, reach, STEP } from "../web/src/lab/antenna.ts";
import { named, pointAt, sectorAt, sectorMiddle, sectorName, takeAim } from "../web/src/lab/bearing.ts";
import { against, grouped, health } from "../web/src/lab/health.ts";
import { busy, byAircraft, flightAt, opening, silences, type Fix } from "../web/src/lab/playback.ts";
import { darkPaint, heatAt, inkOn, lightPaint } from "../web/src/lab/palette.ts";
import { sectorOf } from "../src/fleet/study.ts";
import { p95Of } from "../src/server/usual.ts";
import type { Overview } from "../src/fleet/api.ts";
import type { Incident } from "../src/server/monitor.ts";

const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

describe("Directions", () => {
  it("centres eight directions on their names and starts finer ones at north", () => {
    expect([350, 10, 22.4, 22.6, 337.4].map((b) => sectorOf(b, 45))).toEqual([0, 0, 0, 1, 7]);
    expect(sectorOf(10, 10)).toBe(1);
    for (const [b, step] of [[0, 45], [359, 45], [135, 15], [355, 5]] as const) expect(sectorAt(b, step)).toBe(sectorOf(b, step));
    expect(sectorMiddle(0, 45)).toBe(0);
    expect(sectorMiddle(3, 45)).toBe(135);
    expect(sectorName(1, 10, dirs)).toBe("10°–20°");
    expect(named(-44, dirs)).toBe("NW");
  });
  it("hands a place to the next page once", () => {
    pointAt({ bearing: 90, km: 50 });
    expect(takeAim()).toEqual({ bearing: 90, km: 50 });
    expect(takeAim()).toBeNull();
  });
});

describe("Terrain reach", () => {
  const home = { lat: 51.5, lon: 0 };
  it("matches the radio horizon over flat ground", () => {
    const l = limit(profile(() => 0, home, 90), 10);
    expect(l.at).toBeNull();
    // 4.12 (√h₁ + √h₂) in metres and km, the usual rule for radio paths.
    expect(reach(l, 10, 10000)).toBeCloseTo(4.12 * (Math.sqrt(10) + Math.sqrt(3048)), -1);
  });
  it("is cut by a hill and grows when the antenna is raised", () => {
    const hill = profile((lon) => (lon > 0.14 && lon < 0.15 ? 200 : 0), home, 90);
    const low = limit(hill, 10),
      high = limit(hill, 60);
    expect(low.at?.m).toBe(200);
    expect(reach(low, 10, 10000)).toBeLessThan(reach(high, 60, 10000));
  });
  it("names one direction only when it really stands out", () => {
    const each = (f: (dir: number) => number) => Array.from({ length: 360 / STEP }, (_, i) => f(Math.floor(((i * STEP + 22.5) % 360) / 45)));
    expect(octants(each((d) => d))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(answer(each(() => 0.2)).kind).toBe("none");
    expect(answer(each(() => 9)).kind).toBe("even");
    expect(answer(each((d) => (d === 5 ? 30 : 4)))).toMatchObject({ kind: "one", dir: 5, km: 30 });
  });
});

const fix = (id: string, t: number, x: number, gap = 0) => ({ id, t, x, y: 0, gap, ft: 30000, rssi: -20, call: "", altitudeType: "baro" }) as unknown as Fix;
describe("Flight replay", () => {
  const track = [fix("a", 100, 0), fix("a", 110, 2), fix("a", 200, 20)];
  it("moves between close positions and never across a silence", () => {
    expect(flightAt(track, 105)).toMatchObject({ x: 1, heading: 90 });
    expect(flightAt(track, 115)?.x).toBe(2);
    expect(flightAt(track, 150)).toBeNull();
    expect(flightAt(track, 99)).toBeNull();
  });
  it("breaks the tail at a silence", () => {
    expect(flightAt(track, 202)?.tail.at(-1)).toEqual([[2, 0], [0, 0]]);
  });
  it("counts an aircraft once in each slice and opens on a busy moment", () => {
    const all = byAircraft([...track, fix("b", 205, 1), fix("b", 206, 1)]);
    expect(busy(all, 100, 300, 2)).toEqual([1, 2]);
    expect(opening(all, 100, 300)).toBeGreaterThan(100);
  });
  it("finds the gaps in a recording", () => {
    expect(silences([[10, 100], [110, 200], [300, 400]], 0, 500)).toEqual([[200, 300], [400, 500]]);
  });
});

describe("Station verdict", () => {
  const reachNow = Array<number>(8).fill(300),
    hour = { aircraft: 50, positions: 1000, p95: 280, reach: reachNow };
  const site = (now: object = {}, more: object = {}) =>
    ({ state: "fresh", saving: true, events: [], usual: { days: 7, usual: hour, now: { ...hour, ...now } }, ...more }) as unknown as Overview;
  const lost: Incident = { kind: "direction", dir: 3, baseline: 311, current: 214, start: 1, end: null };
  it("puts a station that is not receiving or saving first", () => {
    expect(health(undefined, false).level).toBe("bad");
    expect(health(site({}, { state: "stale" }), false).kind).toBe("offline");
    expect(health(site(), true).kind).toBe("save");
  });
  it("calls a weaker direction weaker, but not a quiet hour", () => {
    const weak = [...reachNow];
    weak[3] = 180;
    expect(health(site(), false).kind).toBe("normal");
    expect(health(site({ reach: weak }), false)).toMatchObject({ level: "warn", kind: "direction", dir: 3, now: 180 });
    expect(health(site({ reach: weak, positions: 400, aircraft: 20 }), false)).toMatchObject({ level: "calm", kind: "quiet" });
    expect(health(site({ positions: 400 }), false).kind).toBe("rate");
  });
  it("leaves out what the person put aside", () => {
    expect(health(site({}, { events: [lost] }), false)).toMatchObject({ kind: "direction", dir: 3 });
    expect(health(site({}, { events: [lost] }), false, () => true).kind).toBe("normal");
  });
  it("compares only when there is something to compare with", () => {
    expect(against(110, 100)).toBe(10);
    expect(against(110, null)).toBeNull();
    expect(health(site({}, { usual: null }), false).kind).toBe("learning");
  });
  it("puts repeats of one thing on one line", () => {
    const e = (kind: Incident["kind"], start: number, dir?: number): Incident => ({ kind, start, end: start + 1, dir });
    const g = grouped([e("gain", 1), e("direction", 2, 1), e("gain", 5), e("direction", 3, 2)].map((v) => ({ station: "a", e: v })));
    expect(g.map((v) => [v.kind, v.list.length])).toEqual([["gain", 2], ["direction", 1], ["direction", 1]]);
  });
  it("places P95 inside its ring", () => {
    expect(p95Of([])).toBeNull();
    expect(p95Of([{ ring: 0, positions: 90 }, { ring: 9, positions: 10 }])).toBeCloseTo(95);
  });
});

describe("Colours", () => {
  it("keeps both themes complete and text on a cell readable", () => {
    expect(Object.keys(lightPaint)).toEqual(Object.keys(darkPaint));
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    for (const p of [lightPaint, darkPaint]) {
      for (const c of p.heat) expect(contrast(c, inkOn(c))).toBeGreaterThan(4.5);
      expect(contrast(p.bg, p.ink)).toBeGreaterThan(7);
      expect(contrast(p.bg, p.sub)).toBeGreaterThan(4.5);
      expect(heatAt(p, 0)).toBe(p.heat[0]);
      expect(heatAt(p, 1)).toBe(p.heat.at(-1));
    }
  });
});
