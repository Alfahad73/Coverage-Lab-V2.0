import { describe, it, expect } from "vitest";
import {
  skyline,
  airTracks,
  arcs,
  ring,
  filterLive,
  structureSet,
  altitudeColor,
  describeRay,
  fresnel,
  corners,
  fixture,
  cyclicPick,
} from "../web/src/lab/atlasModel.ts";
import { pathModel, forward, type DemSet } from "../web/src/lab/ground.ts";
import type { FeatureCollection } from "geojson";
import type { Study } from "../src/fleet/study.ts";
import type { FieldInfo } from "../src/fleet/field.ts";
const o = { lat: 20, lon: 10 };
const d: DemSet = {
  data: new Int16Array(101 * 101).fill(20),
  grids: [{ left: 9.5, top: 20.5, scale: 100, n: 101, offset: 0, res: 90 }],
};
const blocks: FeatureCollection = {
  type: "FeatureCollection",
  features: [0, 0.01, 0.04].map((v, i) => ({
    type: "Feature",
    properties: {
      x: 10 + v,
      y: 20,
      m: i + 3,
      kind: i === 0 ? "tower" : "building",
      quality: "unknown",
    },
    geometry: { type: "Point", coordinates: [10 + v, 20] },
  })),
};
describe("Atlas · radio geometry", () => {
  it("Fresnel peak at midpoint and zero at endpoints", () => {
    expect(fresnel(0.5, 1)).toBeCloseTo(8.292, 2);
    expect(fresnel(0, 1)).toBe(0);
    expect(fresnel(1, 1)).toBe(0);
  });
  it("rejects invalid paths", () => {
    expect(fresnel(-0.5, 1)).toBeNull();
    expect(fresnel(1, 0)).toBeNull();
    expect(fresnel(5, 1)).toBeNull();
  });
  it("keeps azimuth and apparent ground elevation separate from render scale", () => {
    const [lon, lat] = forward(o, 260, 1);
    const a = describeRay(d, o, 9, { lon, lat }, 4 / 3);
    expect(a.h).toBe(20);
    expect(a.angle).toBeCloseTo(-0.519, 2);
    expect(a.bearing).toBeCloseTo(260, 4);
    expect(describeRay(d, o, 9, o, 1).angle).toBeNull();
  });
  it("does not add an extruded height to the DSM", () => {
    const extra = { lat: 20, lon: 10.01, m: 100, quality: "unknown" };
    expect(describeRay(d, o, 4, extra, 1).h).toBe(20);
    expect(pathModel(d, o, 4, 90, 1, 100)?.start).toBe(24);
  });
  it("recomputes skyline by direction when the mast rises", () => {
    const ridge = { ...d, data: d.data.slice() };
    ridge.data[50 * 101 + 52] = 101;
    const rays = skyline(ridge, o, 9, 10, 5, 4 / 3);
    expect(rays).toHaveLength(72);
    const east = rays.find((a) => a.bearing === 90)!;
    expect(east.peak).toBeGreaterThan(1);
    expect(east.raised).toBeLessThan(east.peak);
    expect(east.range).toBeGreaterThan(1.4);
    expect(skyline(ridge, o, 9, 10, 400, 4 / 3)).toEqual([]);
  });
  it("reports missing ground as unknown", () => {
    expect(describeRay(d, o, 4, { lat: 22, lon: 11 }, 1).angle).toBeNull();
  });
  it("plots two distinct envelopes and preserves unknowns", () => {
    const a = arcs(
      o,
      [
        { bearing: 10, required: null },
        { bearing: 20, required: 1200 },
      ],
      [{ required: null }, { required: 950 }],
      10,
      1000,
    );
    expect(a).toHaveLength(4);
    expect(a[0]!.properties!.shade).toBe("#96a1b6");
    expect(a[2]!.properties!.shade).not.toBe(a[3]!.properties!.shade);
    expect(ring(o, 5).geometry.type).toBe("LineString");
  });
});
describe("Atlas · local features and recorded data", () => {
  it("keeps provider bounds in west north east south order", () =>
    expect(corners([1, 2, 3, 4])).toEqual([
      [1, 4],
      [3, 4],
      [3, 2],
      [1, 2],
    ]));
  it("keeps source identifiers encoded", () =>
    expect(fixture("a&part=bad", "near")).toBe(
      "/api/fleet/atlas?id=a%26part%3Dbad&part=near",
    ));
  it("limits near buildings by distance and quality, preserving originals", () => {
    expect(structureSet(blocks, o, 2, 10)).toHaveLength(2);
    expect(structureSet(blocks, o, 20, 1)[0]!.geometry.type).toBe("Polygon");
    expect(blocks.features[0]!.geometry.type).toBe("Point");
    expect(cyclicPick(blocks.features, o)).toEqual([10.01, 20]);
  });
  const tracks = (items: object[]) =>
    airTracks(
      {
        sites: [
          {
            trail: items.map((q, i) => ({
              x: 1,
              y: 1,
              id: "x",
              t: i,
              ft: 10000,
              gap: 0,
              altitudeType: "baro",
              ...q,
            })),
          },
        ],
      } as Study,
      o,
    );
  it("excludes gaps, clock breaks, ground and missing altitude", () => {
    for (const q of [
      { t: 7 },
      { gap: 1 },
      { t: -1 },
      { ft: null },
      { altitudeType: "geom" },
      { altitudeType: "ground" },
    ])
      expect(tracks([{}, q])).toHaveLength(0);
  });
  it("splits on band changes and drops same-time duplicates", () => {
    const a = tracks([{}, {}, { t: 1 }, { ft: 18000 }]);
    expect(a).toHaveLength(2);
    expect(a[0]!.positions).toHaveLength(2);
    expect(a[0]!.positions[0]![2]).toBeCloseTo(3048);
    expect(altitudeColor(a[0]!.ft)).not.toBe(altitudeColor(a[1]!.ft));
  });
  it("retains station identity and honors hidden aircraft", () => {
    const feed = [
      { live: [{ lat: 1, lon: 1, ft: null }] },
      { live: [{ lat: 1, lon: 1, ft: 1200 }] },
    ] as unknown as FieldInfo[];
    expect(filterLive(feed, false, 0, 0, 5000)).toEqual([]);
    expect(filterLive(feed, true, 1, 0, 5000).map((p) => p.site)).toEqual([1]);
  });
});
