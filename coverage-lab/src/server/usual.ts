// What a station normally does at this hour: the middle of the same hour on earlier days.
// Traffic differs by hour, so comparing with the whole day would call every quiet night a fault.
import { DAY, good, median, sectors } from "./analysis.ts";
import type { CellRow } from "../collector/accumulator.ts";
import type { History } from "./history.ts";

export interface Hour {
  aircraft: number | null;
  /** Positions per minute. */
  positions: number | null;
  /** 95% of positions are nearer than this. */
  p95: number | null;
  /** Reach in km for the eight directions. */
  reach: (number | null)[];
}
export interface Usual {
  /** Earlier days that could be used. Under three there is nothing to compare with yet. */
  days: number;
  now: Hour;
  usual: Hour;
}
export const USUAL_DAYS = 3;

/** P95 distance from cells of 10 km, placed evenly inside the ring it falls in. */
export function p95Of(cells: Pick<CellRow, "ring" | "positions">[]): number | null {
  const rings = new Map<number, number>();
  let total = 0;
  for (const c of cells) {
    rings.set(c.ring, (rings.get(c.ring) ?? 0) + c.positions);
    total += c.positions;
  }
  if (!total) return null;
  let need = total * 0.95;
  for (const [ring, n] of [...rings].sort((a, b) => a[0] - b[0])) {
    if (need <= n) return 10 * (ring + need / n);
    need -= n;
  }
  return null;
}

function hour(h: History, from: number, to: number, demo: boolean): Hour | null {
  const blocks = h.series(from, to).blocks.filter((b) => b.start >= from && b.end <= to && good(b, demo));
  // Half of the time must be recorded, or a gap would look like a quiet hour.
  if (blocks.length * 600 < (to - from) / 2) return null;
  const w = h.window(from, to);
  return {
    aircraft: median(h.receiverMinutes(from, to).map((r) => r.aircraftWithPos)),
    positions: blocks.reduce((n, b) => n + b.positions, 0) / blocks.length / 10,
    p95: p95Of(w.cells),
    reach: sectors(w.reach).map((d) => d.reach),
  };
}

/** `block` is the start of the ten minutes under way. */
export function usualHour(h: History, block: number, demo = false): Usual | null {
  const now = hour(h, block - 3600, block, demo);
  if (!now) return null;
  const past = Array.from({ length: 7 }, (_, i) => hour(h, block - 3600 - (i + 1) * DAY, block - (i + 1) * DAY, demo)).filter(
    (v) => v !== null,
  );
  const middle = (pick: (v: Hour) => number | null) => {
    const v = past.map(pick).filter((x) => x !== null);
    return v.length >= USUAL_DAYS ? median(v) : null;
  };
  return {
    days: past.length,
    now,
    usual: {
      aircraft: middle((v) => v.aircraft),
      positions: middle((v) => v.positions),
      p95: middle((v) => v.p95),
      reach: now.reach.map((_, i) => middle((v) => v.reach[i] ?? null)),
    },
  };
}
