// What the ground lets an antenna see. For each direction the terrain sets the lowest angle that is
// still clear. That angle and an aircraft's altitude give the distance at which it drops out of sight.
import { forward } from "./ground.ts";
import type { LatLon } from "../../../src/collector/geo.ts";

/** Earth radius in km, enlarged by a third because radio paths bend slightly with the ground. */
const R = (6371.0088 * 4) / 3;
export const STEP = 5;
export const FAR = 130;

/** Metres above sea level at a place, or null where nothing is known. */
export type Ground = (lon: number, lat: number) => number | null;
export type Profile = { d: number; z: number | null }[];
export type Limit = {
  /** Radians above the horizontal. */
  angle: number;
  /** The rise that sets the limit, or null when only the curve of the Earth does. */
  at: { km: number; m: number } | null;
};

/** Ground along one direction: every 30 m near by, where obstacles matter most, and wider further out. */
export function profile(ground: Ground, o: LatLon, bearing: number, far = FAR): Profile {
  const out: Profile = [];
  for (let d = 0.15; d <= far; d += d < 11 ? 0.03 : d < 42 ? 0.1 : 0.25) out.push({ d, z: ground(...forward(o, bearing, d)) });
  return out;
}

/** `top` is the antenna in metres above sea level. */
export function limit(p: Profile, top: number): Limit {
  const h = Math.max(0, top) / 1000;
  let angle = -Math.sqrt((2 * h) / R),
    at: Limit["at"] = null;
  for (const { d, z } of p) {
    if (z === null || z <= 0) continue;
    const a = (z / 1000 - h) / d - d / (2 * R);
    if (a > angle) {
      angle = a;
      at = { km: d, m: z };
    }
  }
  return { angle, at };
}

/** How far away an aircraft at `ft` above sea level can still be seen, in km. */
export function reach({ angle }: Limit, top: number, ft: number): number {
  const up = ft * 0.0003048 - top / 1000,
    under = angle * angle + (2 * up) / R;
  return under <= 0 ? 0 : Math.max(0, R * (Math.sqrt(under) - angle));
}

/** Mean of a value over each of the eight named directions. */
export function octants(values: number[]): number[] {
  return Array.from({ length: 8 }, (_, k) => {
    const v = values.filter((_, i) => Math.floor(((i * STEP + 22.5) % 360) / 45) === k);
    return v.reduce((a, b) => a + b, 0) / v.length;
  });
}

export type Answer =
  | { kind: "none" }
  | { kind: "even"; km: number }
  | { kind: "one"; dir: number; km: number; low: number; high: number };
/** What raising the antenna brings, in the shortest true form. */
export function answer(gain: number[]): Answer {
  const by = octants(gain),
    best = Math.max(...by),
    dir = by.indexOf(best),
    rest = by.filter((_, i) => i !== dir),
    high = Math.max(...rest),
    low = Math.max(0, Math.min(...rest));
  if (best < 1) return { kind: "none" };
  if (best - high < 3 || best < 1.4 * high) return { kind: "even", km: by.reduce((a, b) => a + b, 0) / 8 };
  return { kind: "one", dir, km: best, low, high };
}
