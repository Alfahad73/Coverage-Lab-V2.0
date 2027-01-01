// Directions as the analysis pages name them.
/** Where a sector starts. Eight directions are centred on their names, finer ones start at north. */
export const sectorStart = (i: number, step: number) => i * step - (step === 45 ? 22.5 : 0);
export const sectorMiddle = (i: number, step: number) => (sectorStart(i, step) + step / 2 + 360) % 360;
export const sectorAt = (bearing: number, step: number) => Math.floor(((bearing + (step === 45 ? 22.5 : 0)) % 360) / step);
export const sectorName = (i: number, step: number, dirs: string[]) =>
  step === 45 ? dirs[i]! : i * step + "°–" + (i + 1) * step + "°";
/** The nearest of the eight named directions. */
export const named = (bearing: number, dirs: string[]) => dirs[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]!;
export const bearingOf = (x: number, y: number) => ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;

/** A place one page sends to another, such as a weak cell to the map or to the terrain page. */
export type Aim = { bearing: number; km: number; versus?: "day" };
let aim: Aim | null = null;
export const pointAt = (a: Aim) => {
  aim = a;
};
export function takeAim() {
  const a = aim;
  aim = null;
  return a;
}
