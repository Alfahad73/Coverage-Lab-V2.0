import { describe, expect, it } from "vitest";
import { buildingHeight, describeBuilding, detail, latestRelease, lighting, views } from "../web/src/lab/reliefModel.ts";
import { validateProfile } from "../src/fleet/api.ts";
import { onlineMaps } from "../src/server/online-maps.ts";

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
    for (const v of Object.values(views)) expect(v.pitch).toBeLessThanOrEqual(80);
  });
  it("accepts the location the add-station form sends, and refuses half a position", () => {
    const form = { lat: "48.8584", lon: "2.2945", height: "12", mode: "unknown" };
    expect(validateProfile(form)).toMatchObject(form);
    expect(() => validateProfile({ ...form, lon: "" })).toThrow();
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
