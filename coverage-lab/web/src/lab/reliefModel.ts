// Plain data and rules for the realistic 3D map: nothing here loads the map library.
import type { LayerName } from "./atlasModel.ts";
export type Hour = "day" | "sunset" | "night";
export type Level = "light" | "balanced" | "high" | "ultra";
export const levels: Level[] = ["light", "balanced", "high", "ultra"];
export type Imagery = "open" | "detail";
/** What each scene shows and where the camera starts. */
export type Preset = {
  zoom: number; pitch: number; bearing: number;
  photo: boolean; roads: boolean; labels: boolean; buildings: boolean; tint: boolean; contour: boolean;
};
export const presets: Record<LayerName, Preset> = {
  buildings: { zoom: 14.7, pitch: 64, bearing: -28, photo: true, roads: true, labels: false, buildings: true, tint: false, contour: false },
  terrain: { zoom: 11.6, pitch: 72, bearing: 180, photo: true, roads: false, labels: false, buildings: false, tint: false, contour: false },
  street: { zoom: 13.6, pitch: 0, bearing: 0, photo: false, roads: true, labels: true, buildings: true, tint: false, contour: false },
  satellite: { zoom: 14.2, pitch: 0, bearing: 0, photo: true, roads: false, labels: false, buildings: false, tint: false, contour: false },
  hybrid: { zoom: 14.2, pitch: 0, bearing: 0, photo: true, roads: true, labels: true, buildings: false, tint: false, contour: false },
  topo: { zoom: 11.6, pitch: 0, bearing: 0, photo: false, roads: false, labels: true, buildings: false, tint: true, contour: true },
  coverage: { zoom: 5.8, pitch: 0, bearing: 0, photo: false, roads: false, labels: true, buildings: false, tint: false, contour: false },
  globe: { zoom: 5.8, pitch: 52, bearing: 0, photo: true, roads: false, labels: false, buildings: false, tint: false, contour: false },
};
export const NEAR_VIEW = { zoom: 16.6, pitch: 66 };

/** Limits per quality level: sharpness, tiles kept in memory, edge smoothing, relief shading. */
export const detail: Record<Level, { ratio: number; cache: number; smooth: boolean; shade: boolean }> = {
  light: { ratio: 0.8, cache: 3, smooth: false, shade: false },
  balanced: { ratio: 1, cache: 6, smooth: true, shade: true },
  high: { ratio: 1.75, cache: 30, smooth: true, shade: true },
  ultra: { ratio: 2.5, cache: 60, smooth: true, shade: true },
};

const ESRI = "Powered by Esri · Esri, Maxar, Earthstar Geographics, and the GIS User Community";
export function imagery(kind: Imagery, key: string) {
  if (kind === "open")
    return {
      tiles: ["https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp"],
      tileSize: 512,
      // The service answers 404 below this.
      maxzoom: 13,
      attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a>',
    };
  const tile = "/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  return {
    tiles: [
      key
        ? "https://ibasemaps-api.arcgis.com" + tile + "?token=" + encodeURIComponent(key)
        : "https://server.arcgisonline.com" + tile.replace("arcgis", "ArcGIS"),
    ],
    tileSize: 256,
    maxzoom: 18,
    attribution: ESRI,
  };
}

/** How overexposed a picture is, from 0 (normal) to 1 (nearly all white). Takes RGBA bytes. */
export function glareOf(rgba: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += 0.3 * rgba[i]! + 0.59 * rgba[i + 1]! + 0.11 * rgba[i + 2]!;
  return Math.max(0, Math.min(1, (sum / (rgba.length / 4) - 170) / 60));
}

export const FLOOR_M = 3.2;
/** Typical heights, used only where the map data records neither a height nor floors. */
const typical: [string[], number][] = [
  [["apartments", "hotel", "hospital", "dormitory"], 16],
  [["office", "commercial", "university", "government"], 12],
  [["industrial", "warehouse", "hangar", "stadium"], 10],
  [["mosque", "church", "cathedral", "temple", "school"], 9],
  [["garage", "garages", "shed", "carport", "roof", "hut", "kiosk"], 3],
];
export const TYPICAL_M = 7;

export const buildingHeight = [
  // Arithmetic on a missing value is an error that flattens the building, so each case checks first.
  "case",
  ["has", "height"],
  ["get", "height"],
  ["has", "num_floors"],
  ["*", FLOOR_M, ["get", "num_floors"]],
  ["match", ["coalesce", ["get", "class"], ""], ...typical.flat(), TYPICAL_M],
];

const walls = ["#e9e1d3", "#ddd2c0", "#efe9df", "#d3c6b3"];
/** A recorded facade colour, else one of a few natural wall tints picked from the building's id. */
export const buildingColor = [
  "case",
  ["has", "facade_color"],
  ["to-color", ["get", "facade_color"], walls[0]],
  [
    "match",
    ["slice", ["coalesce", ["get", "id"], "0"], 0, 1],
    ["0", "1", "2", "3"], walls[1],
    ["4", "5", "6", "7"], walls[2],
    ["8", "9", "a", "b"], walls[3],
    walls[0],
  ],
];

export type BuildingInfo = { name?: string; m: number; basis: "recorded" | "floors" | "typical"; floors?: number };
export function describeBuilding(p: Record<string, unknown>): BuildingInfo {
  const name = typeof p["@name"] === "string" ? p["@name"] : undefined,
    floors = typeof p.num_floors === "number" && p.num_floors > 0 ? p.num_floors : undefined;
  if (typeof p.height === "number") return { name, floors, m: p.height, basis: "recorded" };
  if (floors) return { name, floors, m: floors * FLOOR_M, basis: "floors" };
  const m = typical.find(([kinds]) => kinds.includes(String(p.class)))?.[1] ?? TYPICAL_M;
  return { name, m, basis: "typical" };
}

/** The current building release named by the catalog, or null if the answer isn't one. */
export function latestRelease(catalog: unknown): string | null {
  const v = (catalog as { latest?: unknown } | null)?.latest;
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}\.\d+$/.test(v) ? v : null;
}

const sky = (top: string, horizon: string, fog: string) => ({
  "sky-color": top,
  "horizon-color": horizon,
  "fog-color": fog,
  "sky-horizon-blend": 0.7,
  "horizon-fog-blend": 0.6,
  "fog-ground-blend": 0.82,
  "atmosphere-blend": 0,
});
export const lighting = {
  day: {
    sky: sky("#4a8fd0", "#cfe3f0", "#dbe6ec"),
    sun: 215, elevation: 48, light: { anchor: "map", color: "#fff8ea", intensity: 0.42 },
    brightness: 1, saturation: 0, earth: "#d8cbb2", water: "#1f5f7d", road: "#77777a", kerb: "#c4bcae",
  },
  sunset: {
    sky: sky("#3f5d92", "#f6b27a", "#e9b793"),
    sun: 285, elevation: 28, light: { anchor: "map", color: "#ffe3c4", intensity: 0.5 },
    brightness: 0.82, saturation: 0.05, earth: "#c9a987", water: "#3b5472", road: "#6b6265", kerb: "#ab9584",
  },
  night: {
    sky: sky("#060c1c", "#1a2a47", "#131f35"),
    sun: 120, elevation: 40, light: { anchor: "map", color: "#46536f", intensity: 0.25 },
    brightness: 0.3, saturation: -0.35, earth: "#2b3040", water: "#0b1c30", road: "#8a7350", kerb: "#3a3b46",
  },
} satisfies Record<Hour, object>;
