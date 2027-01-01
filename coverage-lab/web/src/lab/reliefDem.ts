// Ground heights from the online terrain tiles: the grids behind the sight-line tools when no site
// package is installed, and the contour lines. Nothing here runs until a tool asks for it.
import type { LatLon } from "../../../src/collector/geo.ts";
import type { Grid } from "../../../src/fleet/field.ts";
import type { DemSet } from "./ground.ts";

const SIZE = 512,
  MAX_Z = 12,
  MISSING = -32768;
const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat: number, z: number) =>
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

/** One tile of heights in metres, or null where the service has none (open ocean). */
async function heights(z: number, x: number, y: number, signal?: AbortSignal): Promise<Float32Array | null> {
  const r = await fetch(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`, { signal, referrerPolicy: "no-referrer" });
  if (r.status === 404 || r.status === 204) return null;
  if (!r.ok) throw Error("terrain " + r.status);
  const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const ctx = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, SIZE, SIZE);
  image.close();
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data,
    out = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4]! * 256 + px[i * 4 + 1]! + px[i * 4 + 2]! / 256 - 32768;
  return out;
}

/** Height between the four nearest samples. u and v are in samples, held inside the tile. */
export function between(h: Float32Array, size: number, u: number, v: number) {
  const x = Math.max(0, Math.min(size - 1, u)),
    y = Math.max(0, Math.min(size - 1, v)),
    i = Math.min(size - 2, Math.floor(x)),
    j = Math.min(size - 2, Math.floor(y)),
    a = x - i,
    b = y - j,
    k = j * size + i;
  return (h[k]! * (1 - a) + h[k + 1]! * a) * (1 - b) + (h[k + size]! * (1 - a) + h[k + size + 1]! * a) * b;
}

/** Coarse to 132 km, finer to 42 km, finest to 11 km. Later grids win where they overlap. */
const rings = [
  { z: 9, km: 132, scale: 600 },
  { z: 10, km: 42, scale: 1200 },
  { z: 12, km: 11, scale: 3600 },
];
export function plan(o: LatLon) {
  const c = Math.max(0.2, Math.cos((o.lat * Math.PI) / 180));
  let offset = 0;
  return rings.map(({ z, km, scale }) => {
    const high = km / 111.195,
      half = high / c,
      n = Math.ceil(2 * half * scale) + 1;
    const grid: Grid = { left: o.lon - half, top: o.lat + half, scale, n, offset, res: Math.round(111195 / scale) };
    offset += n * n;
    const tiles: [number, number][] = [];
    for (let x = Math.floor(tileX(o.lon - half, z)); x <= Math.floor(tileX(o.lon + half, z)); x++)
      for (let y = Math.floor(tileY(o.lat + high, z)); y <= Math.floor(tileY(o.lat - high, z)); y++) tiles.push([x, y]);
    return { z, grid, tiles };
  });
}

export function fill(data: Int16Array, g: Grid, z: number, x: number, y: number, h: Float32Array, size = SIZE) {
  for (let j = 0; j < g.n; j++) {
    const v = tileY(g.top - j / g.scale, z) - y;
    if (v < 0 || v >= 1) continue;
    const first = Math.max(0, Math.floor(((x / 2 ** z) * 360 - 180 - g.left) * g.scale));
    for (let i = first; i < g.n; i++) {
      const u = tileX(g.left + i / g.scale, z) - x;
      if (u < 0) continue;
      if (u >= 1) break;
      data[g.offset + j * g.n + i] = Math.round(between(h, size, u * size - 0.5, v * size - 0.5));
    }
  }
}

export async function onlineDem(o: LatLon, signal: AbortSignal): Promise<DemSet> {
  const parts = plan(o),
    last = parts.at(-1)!.grid,
    data = new Int16Array(last.offset + last.n * last.n).fill(MISSING);
  const jobs = parts.flatMap((p) => p.tiles.map(([x, y]) => ({ ...p, x, y })));
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const h = await heights(job.z, job.x, job.y, signal);
        signal.throwIfAborted();
        if (h) fill(data, job.grid, job.z, job.x, job.y, h);
      }
    }),
  );
  return { grids: parts.map((p) => p.grid), data };
}

/** 0 no line, 1 a 20 m line, 2 a 100 m line, between a sample and its right and lower neighbours. */
export function lineAt(h: number, right: number, below: number, minor: number) {
  if (Math.max(h, right, below) <= 0.5) return 0;
  const crosses = (step: number) => {
    const a = Math.floor(h / step);
    return a !== Math.floor(right / step) || a !== Math.floor(below / step);
  };
  return crosses(100) ? 2 : minor < 100 && crosses(minor) ? 1 : 0;
}

/** Protocol handler for contour tiles, drawn in the browser from the same heights. */
export function contourTiles() {
  const recent = new Map<string, Promise<Float32Array | null>>();
  return async ({ url }: { url: string }) => {
    const [z, x, y] = url.split("://")[1]!.split("/").map(Number) as [number, number, number];
    const up = Math.max(0, z - MAX_Z),
      n = 2 ** up,
      key = [z - up, x >> up, y >> up] as const,
      id = key.join("/");
    let job = recent.get(id);
    if (!job) {
      job = heights(...key);
      recent.set(id, job);
      job.catch(() => recent.delete(id));
      if (recent.size > 6) recent.delete(recent.keys().next().value!);
    }
    const h = await job,
      ctx = new OffscreenCanvas(SIZE, SIZE).getContext("2d")!;
    if (h) {
      const wide = SIZE + 1,
        f = new Float32Array(wide * wide),
        img = ctx.createImageData(SIZE, SIZE);
      for (let j = 0; j < wide; j++)
        for (let i = 0; i < wide; i++)
          f[j * wide + i] = between(h, SIZE, ((x % n) * SIZE + i) / n - 0.5, ((y % n) * SIZE + j) / n - 0.5);
      for (let j = 0; j < SIZE; j++)
        for (let i = 0; i < SIZE; i++) {
          const k = j * wide + i,
            line = lineAt(f[k]!, f[k + 1]!, f[k + wide]!, z >= 12 ? 20 : 100);
          if (line) img.data.set([104, 66, 32, line === 2 ? 235 : 130], (j * SIZE + i) * 4);
        }
      ctx.putImageData(img, 0, 0);
    }
    return { data: await (await ctx.canvas.convertToBlob({ type: "image/png" })).arrayBuffer() };
  };
}
