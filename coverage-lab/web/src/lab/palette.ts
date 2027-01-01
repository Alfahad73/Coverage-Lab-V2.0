// Colours for drawings. Written into the drawing itself, so an exported picture keeps them.
// Everything else takes its colours from the variables in studio.css.
import { useLab } from "./shared.tsx";

export type Paint = {
  bg: string;
  faint: string;
  grid: string;
  axis: string;
  ink: string;
  sub: string;
  /** Few to many, always the same scale on every page. */
  heat: string[];
  /** One colour per station. */
  series: string[];
  /** Reach outlines, the present state and "look here". */
  mark: string;
  accent: string;
  land: string;
  good: string;
  fair: string;
  poor: string;
};
export const lightPaint: Paint = {
  bg: "#f5f9fb",
  faint: "#e2eaf0",
  grid: "#c6d4de",
  axis: "#8ba0b2",
  ink: "#13283b",
  sub: "#566a7d",
  heat: ["#cfeae5", "#a6d9d2", "#78c5bc", "#45ada3", "#15827a", "#0a746d", "#055049"],
  series: ["#0a8f80", "#d97706", "#2f6fd0", "#d1477a", "#7c4fd0", "#5a9216", "#1496b8", "#b8492a", "#6d7fa8", "#a98500", "#a82a70", "#4c8f84"],
  mark: "#d4700f",
  accent: "#00756d",
  land: "#9db08f",
  good: "#0a8f80",
  fair: "#d99a1c",
  poor: "#cf5334",
};
export const darkPaint: Paint = {
  bg: "#0d2033",
  faint: "#1a3347",
  grid: "#2f4c62",
  axis: "#6d8ba1",
  ink: "#ebf2fa",
  sub: "#a1b7cb",
  heat: ["#17424f", "#175c66", "#187a7f", "#1f9c99", "#2fc0b3", "#68e0cd", "#b5fff0"],
  series: ["#20dbb5", "#ffb752", "#70adff", "#f48ba9", "#be9cf9", "#85d45b", "#58d6f6", "#e27757", "#b5cdff", "#eed246", "#dd4e92", "#ade2d5"],
  mark: "#ffb15d",
  accent: "#57d8c2",
  land: "#4c6b5c",
  good: "#23d8b7",
  fair: "#f4ce6c",
  poor: "#ff9074",
};
export const usePaint = () => (useLab().dark ? darkPaint : lightPaint);
/** Colour for a share between 0 and 1. */
export const heatAt = (p: Paint, v: number) => p.heat[Math.max(0, Math.min(6, Math.floor(v * 7)))]!;
/** Text that stays readable on a heat colour. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? "#0b2230" : "#ffffff";
}
