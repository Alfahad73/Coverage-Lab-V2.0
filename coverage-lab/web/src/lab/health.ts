// One plain verdict per station from its readings, its open alerts and what is usual for this hour.
import type { Overview } from "../../../src/fleet/api.ts";
import type { Incident } from "../../../src/server/monitor.ts";

export type Health = {
  /** ok normal, calm nothing wrong but different, warn look into it, bad not receiving or not saving. */
  level: "ok" | "calm" | "warn" | "bad";
  kind: "missing" | "paused" | "offline" | "save" | "direction" | "alert" | "rate" | "quiet" | "learning" | "normal";
  /** For a direction: which one, what is usual and what it is now, in km. */
  dir?: number;
  usual?: number;
  now?: number;
  incident?: Incident;
};
/** A direction counts as weaker when it loses this share and at least this many km. */
const LOSS = 0.3,
  LOSS_KM = 30;

export function health(s: Overview | undefined, stopped: boolean, hidden: (e: Incident) => boolean = () => false): Health {
  if (!s) return { level: "bad", kind: "missing" };
  if (s.state === "paused") return { level: "warn", kind: "paused" };
  if (s.state !== "fresh") return { level: "bad", kind: "offline" };
  if (stopped || !s.saving) return { level: "bad", kind: "save" };
  const open = s.events.filter((e) => e.end === null && !hidden(e));
  const lost = open
    .filter((e) => e.kind === "direction")
    .sort((a, b) => (a.current ?? 0) / (a.baseline || 1) - (b.current ?? 0) / (b.baseline || 1))[0];
  if (lost) return { level: "warn", kind: "direction", dir: lost.dir, usual: lost.baseline, now: lost.current, incident: lost };
  if (open.length) return { level: "warn", kind: "alert", incident: open[0] };
  const u = s.usual;
  if (!u || u.usual.positions === null) return { level: "ok", kind: "learning" };
  const volume = (u.now.positions ?? 0) / Math.max(1, u.usual.positions),
    planes = u.now.aircraft !== null && u.usual.aircraft ? u.now.aircraft / u.usual.aircraft : 1;
  if (volume >= 0.6) {
    const weak = u.usual.reach
      .map((usual, dir) => ({ dir, usual, now: u.now.reach[dir] ?? null }))
      .filter((v): v is { dir: number; usual: number; now: number } => v.usual !== null && v.now !== null)
      .filter((v) => v.now <= v.usual * (1 - LOSS) && v.usual - v.now >= LOSS_KM)
      .filter((v) => !hidden({ kind: "direction", dir: v.dir, start: 0, end: null }))
      .sort((a, b) => a.now / a.usual - b.now / b.usual)[0];
    if (weak) return { level: "warn", kind: "direction", ...weak };
    return { level: "ok", kind: "normal" };
  }
  return planes >= 0.8 ? { level: "warn", kind: "rate" } : { level: "calm", kind: "quiet" };
}

/** The difference from usual in whole percent, or null when there is nothing to compare. */
export const against = (now: number | null | undefined, usual: number | null | undefined) =>
  now == null || !usual ? null : Math.round((100 * (now - usual)) / usual);

export type Group = { key: string; station: string; kind: Incident["kind"]; dir?: number; list: Incident[] };
/** Repeats of one thing at one station become one entry, newest first. */
export function grouped(events: { station: string; e: Incident }[]): Group[] {
  const out = new Map<string, Group>();
  for (const { station, e } of [...events].sort((a, b) => b.e.start - a.e.start)) {
    const key = station + "/" + e.kind + "/" + (e.dir ?? "");
    const g = out.get(key);
    if (g) g.list.push(e);
    else out.set(key, { key, station, kind: e.kind, dir: e.dir, list: [e] });
  }
  return [...out.values()];
}
