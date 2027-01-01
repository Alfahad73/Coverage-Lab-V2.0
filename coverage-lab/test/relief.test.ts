import { describe, expect, it } from "vitest";
import { buildingHeight, describeBuilding, detail, imagery, latestRelease, levels, lighting, presets } from "../web/src/lab/reliefModel.ts";
import { between, fill, lineAt, plan } from "../web/src/lab/reliefDem.ts";
import { ids } from "../web/src/lab/atlasModel.ts";
import { sample } from "../web/src/lab/ground.ts";
import { validateProfile } from "../src/fleet/api.ts";
import { esriKeyless, onlineMaps } from "../src/server/online-maps.ts";

describe("Realistic 3D map", () => {
  it("prefers a recorded height, then floors, then a typical height, and says which", () => {
    expect(describeBuilding({ height: 41.5, num_floors: 9 })).toMatchObject({ m: 41.5, basis: "recorded" });
    expect(describeBuilding({ num_floors: 5 })).toMatchObject({ m: 16, basis: "floors" });
    expect(describeBuilding({ class: "apartments" })).toMatchObject({ m: 16, basis: "typical" });
    expect(describeBuilding({})).toMatchObject({ m: 7, basis: "typical" });
  });
  it("draws the same typical heights it reports", () => {
    const match = buildingHeight.at(-1) as unknown[];
    for (let i = 2; i < match.length - 1; i += 2)
      for (const kind of match[i] as string[]) expect(describeBuilding({ class: kind }).m).toBe(match[i + 1]);
    expect(describeBuilding({ class: "other" }).m).toBe(match.at(-1));
  });
  it("accepts only a well-formed release name from the catalog", () => {
    expect(latestRelease({ latest: "2026-12-16.0" })).toBe("2026-12-16.0");
    for (const bad of [null, {}, { latest: 3 }, { latest: "../x" }, { latest: "2026-12-16.0/../../a" }]) expect(latestRelease(bad)).toBeNull();
  });
  it("keeps the lighter levels lighter", () => {
    expect(detail.light.cache).toBeLessThan(detail.balanced.cache);
    expect(detail.balanced.ratio).toBeLessThan(detail.high.ratio);
    expect(Object.keys(lighting)).toEqual(["day", "sunset", "night"]);
    expect(Object.keys(detail)).toEqual(levels);
    for (const id of ids) expect(presets[id].pitch).toBeLessThanOrEqual(80);
  });
  it("accepts the location the add-station form sends, and refuses half a position", () => {
    const form = { lat: "48.8584", lon: "2.2945", height: "12", mode: "unknown" };
    expect(validateProfile(form)).toMatchObject(form);
    expect(() => validateProfile({ ...form, lon: "" })).toThrow();
  });
  it("sends an Esri key only to Esri, and needs the operator's choice to go without one", () => {
    expect(imagery("open", "secret").tiles[0]).not.toContain("secret");
    expect(imagery("detail", "a&b").tiles[0]).toMatch(/^https:\/\/ibasemaps-api\.arcgis\.com\/.*token=a%26b$/);
    expect(process.env.CL_ESRI_KEYLESS).toBeUndefined();
    expect(esriKeyless()).toBe(false);
  });
  it("can be switched off by the operator", () => {
    const old = process.env.CL_ONLINE_MAPS;
    try {
      delete process.env.CL_ONLINE_MAPS;
      expect(onlineMaps()).toBe(true);
      process.env.CL_ONLINE_MAPS = " Off ";
      expect(onlineMaps()).toBe(false);
    } finally {
      if (old === undefined) delete process.env.CL_ONLINE_MAPS;
      else process.env.CL_ONLINE_MAPS = old;
    }
  });
});

describe("Online terrain heights", () => {
  const o = { lat: 23, lon: 58 };
  it("interpolates between samples and holds the edge", () => {
    const h = Float32Array.from([0, 10, 20, 30]);
    expect(between(h, 2, 0.5, 0.5)).toBe(15);
    expect(between(h, 2, 9, -3)).toBe(10);
  });
  it("covers each ring around the station and packs the grids end to end", () => {
    for (const at of [o, { lat: -52, lon: 5 }]) {
      const parts = plan(at);
      let offset = 0;
      for (const { grid: g, tiles } of parts) {
        expect(g.offset).toBe(offset);
        offset += g.n * g.n;
        expect(g.left + (g.n - 1) / g.scale).toBeGreaterThanOrEqual(2 * at.lon - g.left - 1e-9);
        expect(tiles.length).toBeLessThanOrEqual(49);
      }
      expect(offset * 2).toBeLessThan(24e6);
    }
  });
  it("places tile heights at their true position and leaves the rest unknown", () => {
    const { grid, z, tiles } = plan(o)[2]!,
      g = { ...grid, offset: 0 },
      data = new Int16Array(g.n * g.n).fill(-32768);
    const x = Math.floor(((o.lon + 180) / 360) * 2 ** z),
      y = Math.floor(((1 - Math.asinh(Math.tan((o.lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
    expect(tiles).toContainEqual([x, y]);
    // Heights that rise by one metre per sample eastwards.
    fill(data, g, z, x, y, Float32Array.from({ length: 64 * 64 }, (_, i) => i % 64), 64);
    const west = (x / 2 ** z) * 360 - 180,
      wide = 360 / 2 ** z,
      lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z))) * 180) / Math.PI;
    const d = { grids: [g], data };
    expect(sample(d, west + wide / 2, lat)).toBeGreaterThanOrEqual(31);
    expect(sample(d, west + wide / 2, lat)).toBeLessThanOrEqual(32);
    expect(sample(d, west - wide / 2, lat)).toBeNull();
  });
  it("draws 20 m and 100 m contours, and none on the sea", () => {
    expect(lineAt(19, 21, 19, 20)).toBe(1);
    expect(lineAt(99, 101, 99, 20)).toBe(2);
    expect(lineAt(19, 21, 19, 100)).toBe(0);
    expect(lineAt(41, 42, 43, 20)).toBe(0);
    expect(lineAt(0, -1, 0, 20)).toBe(0);
  });
});
