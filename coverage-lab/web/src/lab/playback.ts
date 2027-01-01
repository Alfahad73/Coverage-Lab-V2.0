// The flight replay without any drawing: where each aircraft was at a moment, how busy each
// minute was, and where the recording has gaps.
import type { Study } from "../../../src/fleet/study.ts";

export type Fix = Study["sites"][number]["trail"][number];
export type Segment = [number, number];
/** An aircraft stays on the map this long after its last position. */
export const HOLD = 8;
/** A longer silence breaks the line behind an aircraft. */
export const BREAK = 15;
/** Seconds of track behind each aircraft. */
export const TAIL = 300;

export type Flight = {
  id: string;
  call: string;
  x: number;
  y: number;
  ft: number | null;
  ground: boolean;
  rssi: number | null;
  heading: number | null;
  /** The track so far, in pieces. */
  tail: [number, number][][];
  first: number;
  last: number;
};

/** Every aircraft's positions in time order. */
export function byAircraft(trail: Fix[]): Map<string, Fix[]> {
  const out = new Map<string, Fix[]>();
  for (const f of trail) {
    const list = out.get(f.id);
    if (list) list.push(f);
    else out.set(f.id, [f]);
  }
  for (const list of out.values()) list.sort((a, b) => a.t - b.t);
  return out;
}

/** Index of the last fix at or before a moment, or -1. */
export function lastBefore(list: Fix[], when: number): number {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.t <= when) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

const degrees = (dx: number, dy: number) => ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;

export function flightAt(list: Fix[], when: number): Flight | null {
  const i = lastBefore(list, when);
  if (i < 0) return null;
  const at = list[i]!,
    next = list[i + 1];
  const joined = !!next && next.gap === at.gap && next.t - at.t <= BREAK;
  if (!joined && when - at.t > HOLD) return null;
  const f = joined && next.t > at.t ? (when - at.t) / (next.t - at.t) : 0,
    x = at.x + (joined ? (next.x - at.x) * f : 0),
    y = at.y + (joined ? (next.y - at.y) * f : 0);
  // Two fixes a few hundred metres apart give a steady direction. Close ones only give noise.
  let heading: number | null = null;
  for (const [step, sign] of [[-1, 1], [1, -1]] as const) {
    for (let k = i; heading === null && k >= 0 && k < list.length && Math.abs(list[k]!.t - at.t) <= 60; k += step) {
      const dx = (x - list[k]!.x) * sign,
        dy = (y - list[k]!.y) * sign;
      if (Math.hypot(dx, dy) >= 0.3) heading = degrees(dx, dy);
    }
  }
  const tail: [number, number][][] = [[[x, y]]];
  for (let k = i, later: Fix | null = null; k >= 0 && list[k]!.t >= when - TAIL; k--) {
    const p = list[k]!;
    if (later && (p.gap !== later.gap || later.t - p.t > BREAK)) tail.push([]);
    tail.at(-1)!.push([p.x, p.y]);
    later = p;
  }
  return {
    id: at.id,
    call: at.call || at.id,
    x,
    y,
    ft: at.ft,
    ground: at.altitudeType === "ground",
    rssi: at.rssi,
    heading,
    tail: tail.filter((v) => v.length > 1),
    first: list[0]!.t,
    last: list.at(-1)!.t,
  };
}

/** Different aircraft in each slice of the period. */
export function busy(tracks: Map<string, Fix[]>, from: number, to: number, bins: number): number[] {
  const out = Array<number>(bins).fill(0),
    size = (to - from) / bins;
  for (const list of tracks.values()) {
    let done = -1;
    for (const f of list) {
      const k = Math.floor((f.t - from) / size);
      if (k > done && k < bins) {
        out[k]!++;
        done = k;
      }
    }
  }
  return out;
}

/** Stretches without any recording. Short ones are normal at a restart and are left out. */
export function silences(segments: readonly (readonly [number, number])[], from: number, to: number, least = 30): Segment[] {
  const out: Segment[] = [];
  let edge = from;
  for (const [a, b] of [...segments].sort((p, q) => p[0] - q[0])) {
    if (a - edge >= least) out.push([edge, a]);
    edge = Math.max(edge, b);
  }
  if (to - edge >= least) out.push([edge, to]);
  return out;
}

/** A first moment with aircraft in view and some track behind them. */
export function opening(tracks: Map<string, Fix[]>, from: number, to: number): number {
  const bins = 60,
    counts = busy(tracks, from, to, bins),
    top = Math.max(...counts);
  const k = top ? counts.findIndex((n) => n >= top * 0.5) : 0;
  return Math.min(to, from + ((k + 1) * (to - from)) / bins + TAIL / 2);
}
