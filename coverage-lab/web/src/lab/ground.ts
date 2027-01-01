import type { Grid } from "../../../src/fleet/field.ts";
import type { LatLon } from "../../../src/collector/geo.ts";
export type DemSet = { grids: Grid[]; data: Int16Array };
export type XY = [number, number];
const rad = Math.PI / 180,
  R = 6371.0088;
export function forward(p: LatLon, degrees: number, km: number): XY {
  const a = p.lat * rad,
    b = degrees * rad,
    d = km / R;
  const lat = Math.asin(
    Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b),
  );
  return [
    p.lon +
      Math.atan2(
        Math.sin(b) * Math.sin(d) * Math.cos(a),
        Math.cos(d) - Math.sin(a) * Math.sin(lat),
      ) /
        rad,
    lat / rad,
  ];
}
export function world(p: LatLon, x: number, y: number): XY {
  return forward(p, Math.atan2(x, y) / rad, Math.hypot(x, y));
}
export function sample(d: DemSet, lon: number, lat: number) {
  for (let j = d.grids.length - 1; j >= 0; j--) {
    const g = d.grids[j]!,
      x = Math.round((lon - g.left) * g.scale),
      y = Math.round((g.top - lat) * g.scale);
    if (x < 0 || y < 0 || x >= g.n || y >= g.n) continue;
    const h = d.data[g.offset + y * g.n + x];
    if (h != null && h !== -32768) return h;
  }
  return null;
}
export function pathModel(
  d: DemSet,
  o: LatLon,
  height: number,
  az: number,
  km: number,
  ft: number,
  k = 4 / 3,
) {
  if (!(
    height >= 0 &&
    height <= 1000 &&
    km > 0 &&
    km <= 500 &&
    k > 0 &&
    ft > 0
  ))
    return null;
  const ground = sample(d, o.lon, o.lat);
  if (ground === null) return null;
  const start = ground + height,
    target = ft * 0.3048,
    steps = Math.ceil(km / 0.03),
    points = [];
  let obstruction: number | null = null,
    unknown = false,
    peak = -Infinity,
    required = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const x = (km * i) / steps,
      xy = forward(o, az, x),
      z = sample(d, ...xy);
    const bulge = (1000 * x * (km - x)) / (2 * R * k),
      line = start + ((target - start) * i) / steps;
    const top = z === null ? null : z + bulge;
    if (top === null) unknown = true;
    else {
      peak = Math.max(peak, z!);
      if (i > 0) {
        required = Math.max(required, start + ((top - start) * km) / x);
        if (obstruction === null && top >= line) obstruction = x;
      }
    }
    points.push({ x, xy, z, top, line });
  }
  return {
    ground,
    start,
    points,
    obstruction,
    complete: !unknown,
    peak,
    required: !unknown && Number.isFinite(required) ? required / 0.3048 : null,
    horizon: Math.sqrt((2 * R * k * height) / 1000),
    smooth:
      Math.sqrt((2 * R * k * Math.max(0, start)) / 1000) +
      Math.sqrt((2 * R * k * target) / 1000),
  };
}
export function fieldOfView(
  d: DemSet,
  o: LatLon,
  height: number,
  km: number,
  ft: number,
  k: number,
  step: 5 | 10 = 10,
) {
  return Array.from({ length: 360 / step }, (_, i) => {
    const p = pathModel(d, o, height, i * step, km, ft, k);
    return {
      bearing: i * step,
      obstruction: p?.obstruction ?? null,
      required: p?.required ?? null,
      complete: p?.complete ?? false,
    };
  });
}
export async function demImage(d: DemSet, z: number, x: number, y: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!,
    img = ctx.createImageData(256, 256),
    scale = 2 ** z;
  for (let j = 0; j < 256; j++) {
    const lat =
      Math.atan(
        Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / 256)) / scale)),
      ) / rad;
    for (let i = 0; i < 256; i++) {
      const lon = ((x + (i + 0.5) / 256) / scale) * 360 - 180;
      const v = sample(d, lon, lat),
        idx = (j * 256 + i) * 4;
      const h = 32768 + (v ?? 0);
      img.data[idx] = h >> 8;
      img.data[idx + 1] = h & 255;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/png"),
  );
  return { data: await blob.arrayBuffer() };
}
