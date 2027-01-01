import { forward, sample, world, type XY, type DemSet } from "./ground.ts";
import { distanceBearing, type LatLon } from "../../../src/collector/geo.ts";
import type { Study } from "../../../src/fleet/study.ts";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import type { FeatureCollection, Feature, Position } from "geojson";
export type Picked = {
  lon: number;
  lat: number;
  label?: string;
  quality?: string;
  m?: number;
  kind?: string;
  role?: string;
};
export type LayerName =
  | "street"
  | "satellite"
  | "hybrid"
  | "topo"
  | "terrain"
  | "buildings"
  | "coverage"
  | "globe";
export const ids: LayerName[] = [
  "street",
  "satellite",
  "hybrid",
  "topo",
  "terrain",
  "buildings",
  "coverage",
  "globe",
];
export const empty: FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};
export const fixture = (id: string, part: string) =>
  "/api/fleet/atlas?id=" + encodeURIComponent(id) + "&part=" + part;
export const scaleColors = [
  "#167ac3",
  "#00b398",
  "#b9c948",
  "#f7922a",
  "#ee475a",
  "#a046d3",
];
export const altitudeColor = (ft: number | null) =>
  ft == null
    ? "#a8b5c1"
    : scaleColors[Math.max(0, Math.min(5, Math.floor(ft / 8000)))]!;
export const qualify = (p: Picked) =>
  p.quality === "tag" ? "tag" : p.quality === "levels" ? "levels" : "unknown";
export function describeRay(
  d: DemSet,
  o: LatLon,
  height: number,
  p: LatLon,
  k: number,
) {
  const { km, bearing } = distanceBearing(o, p),
    h = sample(d, p.lon, p.lat),
    base = sample(d, o.lon, o.lat);
  return {
    km,
    bearing,
    h,
    angle:
      h === null || base === null || km < 0.001
        ? null
        : (Math.atan2(
            h - base - height - (1000 * km * km) / (2 * 6371.0088 * k),
            1000 * km,
          ) *
            180) /
          Math.PI,
  };
}
export function fresnel(xKm: number, dKm: number, mhz = 1090) {
  if (xKm < 0 || xKm > dKm || dKm <= 0 || mhz <= 0) return null;
  return Math.sqrt(((299.792458 / mhz) * 1000 * xKm * (dKm - xKm)) / dKm);
}
// Sample apparent horizon in a vertical plane with a k-factor effective radius.
export function skyline(
  d: DemSet,
  o: LatLon,
  height: number,
  extra: number,
  radius: number,
  k: number,
) {
  const base = sample(d, o.lon, o.lat);
  if (
    base === null ||
    radius <= 0 ||
    radius > 10 ||
    k <= 0 ||
    height < 0 ||
    extra < 0
  )
    return [];
  const steps = Math.ceil(radius / 0.03);
  return Array.from({ length: 72 }, (_, i) => {
    const bearing = i * 5;
    let peak = -90,
      raised = -90,
      range = 0,
      msl = 0,
      complete = true;
    for (let j = 1; j <= steps; j++) {
      const km = (radius * j) / steps,
        z = sample(d, ...forward(o, bearing, km));
      if (z == null) {
        complete = false;
        continue;
      }
      const y = z - base - height - (km * km) / (2 * 6.371 * k);
      const a = (Math.atan2(y, 1000 * km) * 180) / Math.PI;
      if (a > peak) {
        peak = a;
        range = km;
        msl = z;
      }
      raised = Math.max(
        raised,
        (Math.atan2(y - extra, 1000 * km) * 180) / Math.PI,
      );
    }
    return { bearing, peak, raised, range, msl, complete };
  })
    .filter((v) => v.complete)
    .sort((a, b) => b.peak - a.peak);
}
export function arcs(
  origin: LatLon,
  before: { bearing: number; required: number | null }[],
  after: { required: number | null }[],
  km: number,
  ft: number,
) {
  const results: Feature[] = [];
  for (const [i, v] of before.entries()) {
    for (const [j, req] of [v.required, after[i]?.required].entries()) {
      const r = km * (j ? 1 : 0.955),
        shade = req == null ? "#96a1b6" : ft > req ? "#059968" : "#d95632";
      results.push({
        type: "Feature",
        properties: { shade, ring: j, req: req ?? null },
        geometry: {
          type: "LineString",
          coordinates: [-2.34, 0, 2.34].map((a) =>
            forward(origin, v.bearing + a, r),
          ),
        },
      });
    }
  }
  return results;
}
export function ring(o: LatLon, r: number): Feature {
  return {
    type: "Feature",
    properties: { shade: "#0e93a0", ring: 2 },
    geometry: {
      type: "LineString",
      coordinates: Array.from({ length: 121 }, (_, i) => forward(o, i * 3, r)),
    },
  };
}
export function structureSet(
  data: FeatureCollection,
  center: LatLon,
  radius: number,
  limit: number,
) {
  // Index near the camera for LOD. Heights are never fed to the propagation model.
  const c = Math.cos((center.lat * Math.PI) / 180);
  const q = data.features
    .map((f) => ({
      f,
      d:
        ((f.properties!.x - center.lon) * c) ** 2 +
        (f.properties!.y - center.lat) ** 2,
    }))
    .filter((v) => v.d <= (radius / 111.195) ** 2)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit);
  return q.map(({ f }) => {
    if (f.geometry.type !== "Point") return f;
    const loc = { lon: f.properties!.x, lat: f.properties!.y };
    return {
      ...f,
      geometry: {
        type: "Polygon" as const,
        coordinates: [
          Array.from({ length: 7 }, (_, i) => forward(loc, i * 60, 0.002)),
        ],
      },
    };
  });
}
export type AirPath = {
  positions: number[][];
  type: string;
  ft: number;
  site: number;
};
export function airTracks(tracks: Study | null, o: LatLon) {
  const list: AirPath[] = [];
  for (const [site, s] of (tracks?.sites ?? []).entries()) {
    const groups = new Map<
      string,
      { time: number; gap: number; last: number[]; item: AirPath }
    >();
    for (const p of s.trail) {
      if (p.ft == null || p.altitudeType === "ground") {
        groups.delete(p.id);
        continue;
      }
      const [lon, lat] = world(o, p.x, p.y),
        next = [lon, lat, p.ft * 0.3048];
      const prev = groups.get(p.id),
        type = p.altitudeType ?? "unknown";
      if (prev && p.t === prev.time && prev.gap === p.gap) continue;
      let item: AirPath = { positions: [next], type, ft: p.ft, site };
      if (
        prev &&
        p.t > prev.time &&
        p.t - prev.time <= 5 &&
        prev.gap === p.gap &&
        prev.item.type === type
      ) {
        if (altitudeColor(prev.item.ft) === altitudeColor(p.ft))
          item = prev.item;
        else item.positions = [prev.last];
        item.positions.push(next);
        if (item.positions.length === 2) list.push(item);
      }
      groups.set(p.id, { time: p.t, gap: p.gap, last: next, item });
    }
  }
  return list;
}
export type Aircraft = FieldInfo["live"][number] & { site: number };
export function filterLive(
  infos: FieldInfo[] | null,
  on: boolean,
  band: number,
  lower: number,
  upper: number,
): Aircraft[] {
  if (!on) return [];
  return (infos ?? []).flatMap((s, i) =>
    s.live
      .filter((p) => !band || (p.ft != null && p.ft >= lower && p.ft < upper))
      .map((p) => ({ ...p, site: i })),
  );
}
export type Bounds = [number, number, number, number];
export type Texture = { url: string; bounds: Bounds };
export type Quality = 0 | 1 | 2 | 3;
export const pxQuality = [0.75, 1, 1.3, 1.8];
export function corners(b: Bounds): [XY, XY, XY, XY] {
  return [
    [b[0], b[3]],
    [b[2], b[3]],
    [b[2], b[1]],
    [b[0], b[1]],
  ];
}
export const pointOf = (f: Feature): XY => [f.properties!.x, f.properties!.y];
export function cyclicPick(features: Feature[], o: LatLon) {
  const cell = new Map<string, { n: number; v: XY }>();
  for (const f of features) {
    if (f.properties?.kind !== "building") continue;
    const p = pointOf(f),
      id = Math.floor(p[0] * 330) + "/" + Math.floor(p[1] * 330);
    const entry = cell.get(id) ?? { n: 0, v: p };
    cell.set(id, { ...entry, n: entry.n + 1 });
  }
  const dense = [...cell.values()].sort((a, b) => b.n - a.n)[0];
  return dense?.v ?? ([o.lon, o.lat] as XY);
}
export const geo = (pos: Position): LatLon => ({ lat: pos[1]!, lon: pos[0]! });
