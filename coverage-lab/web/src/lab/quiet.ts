// What this browser remembers about the person's visits: alerts they put aside, and when they last looked.
import { useSyncExternalStore } from "react";
import type { Incident } from "../../../src/server/monitor.ts";

const KEY = "cl.studio.snooze";
type Store = Record<string, number>;
const read = (): Store => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}"),
      now = Date.now() / 1000;
    return Object.fromEntries(Object.entries(v as Store).filter(([, until]) => typeof until === "number" && until > now));
  } catch {
    return {};
  }
};
let store = read();
const listeners = new Set<() => void>();
function write(next: Store) {
  store = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  for (const f of listeners) f();
}
/** A kind of alert at a station, or with `start` one single alert. */
const name = (station: string, e: Pick<Incident, "kind" | "dir">, start?: number) => [station, e.kind, e.dir ?? "", start ?? ""].join("/");
export const tomorrow = () => {
  const d = new Date();
  return +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) / 1000;
};
export function useQuiet() {
  const all = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
    () => store,
  );
  const live = (k: string) => (all[k] ?? 0) > Date.now() / 1000;
  return {
    hidden: (station: string, e: Incident) => live(name(station, e)) || live(name(station, e, e.start)),
    /** Until tomorrow, whatever its start. */
    later: (station: string, e: Pick<Incident, "kind" | "dir">) => write({ ...store, [name(station, e)]: tomorrow() }),
    /** This one alert for good. The same thing happening again is shown. */
    dismiss: (station: string, e: Incident) => write({ ...store, [name(station, e, e.start)]: Date.now() / 1000 + 400 * 86400 }),
    restore: (station: string, e: Incident) => {
      const next = { ...store };
      delete next[name(station, e)];
      delete next[name(station, e, e.start)];
      write(next);
    },
  };
}

// A visit ends after half an hour without the page open in front.
const SEEN = "cl.studio.seen",
  SINCE = "cl.studio.since",
  PAUSE = 1800;
const number = (k: string) => {
  try {
    return Number(localStorage.getItem(k)) || 0;
  } catch {
    return 0;
  }
};
const note = (k: string, v: number) => {
  try {
    localStorage.setItem(k, String(v));
  } catch {}
};
function look() {
  const now = Math.floor(Date.now() / 1000),
    seen = number(SEEN);
  if (!seen) note(SINCE, now - 86400);
  else if (now - seen > PAUSE) note(SINCE, seen);
  note(SEEN, now);
}
if (typeof document !== "undefined") {
  look();
  setInterval(() => {
    if (!document.hidden) look();
  }, 60_000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) look();
  });
}
export const lastVisit = () => number(SINCE) || Math.floor(Date.now() / 1000) - 86400;
