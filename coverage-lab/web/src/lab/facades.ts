// Windows, roofs and ground shadows for buildings seen close up in the 3D map.
import { buildingHeight } from "./reliefModel.ts";

/** Screen pixels per metre on the ground at a whole zoom level. */
export const pixelsPerMetre = (zoom: number, lat: number): number =>
  (512 * 2 ** zoom) / (40075016.686 * Math.cos((lat * Math.PI) / 180));
/** Windows are drawn from this zoom; below it they would only flicker. */
export const WINDOW_ZOOM = 16;
const ZOOMS = [16, 17, 18, 19];
/** From this height a building gets the glass front. */
const TALL = 32;
const WALLS = ["#ddd2c0", "#efe9df", "#d3c6b3"];
const ROOFS = ["#cbbfab", "#dedad0", "#bdb09c"];
/** The repeating wall picture: 8 storeys by 8 bays, covering this many metres each way. */
const FACADE_M = 25.6;
const PX = 256;

const pick = (v: string[]) => [
  "match",
  ["slice", ["coalesce", ["get", "id"], "0"], 0, 1],
  ["0", "1", "2", "3", "4"], v[0],
  ["5", "6", "7", "8", "9"], v[1],
  v[2],
];
export const roofColor = ["case", [">=", buildingHeight, TALL], "#8d979d", pick(ROOFS)];
/**
 * The wall picture for a map zoom. Chosen for the whole map rather than with a zoom expression:
 * that is worked out per tile, and tilted views mix tile zooms, so windows would differ in size.
 */
export const wallZoom = (zoom: number): number | null =>
  zoom < WINDOW_ZOOM ? null : Math.min(ZOOMS.at(-1)!, Math.floor(zoom));
export const wallImage = (z: number) =>
  ["case", [">=", buildingHeight, TALL], `wall-3-${z}`, pick([0, 1, 2].map((i) => `wall-${i}-${z}`))];

export function facades(lat: number): { id: string; image: ImageData; pixelRatio: number }[] {
  const c = document.createElement("canvas");
  c.width = c.height = PX;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const cell = PX / 8;
  const draw = (wall: string, glass: boolean) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, PX, PX);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const shade = (x * 7 + y * 13 + x * y) % 5, px = x * cell, py = y * cell;
        if (glass) {
          g.fillStyle = ["#5f7f95", "#6d8fa5", "#557389", "#7c9db1", "#64869b"][shade]!;
          g.fillRect(px + 1, py + 3, cell - 2, cell - 5);
        } else {
          g.fillStyle = "#0000001c";
          g.fillRect(px + 9, py + 7, 15, 17);
          g.fillStyle = ["#4c5b66", "#5a6a75", "#3f4d58", "#6b7a83", "#52616c"][shade]!;
          g.fillRect(px + 10, py + 8, 12, 14);
          g.fillStyle = "#ffffff38";
          g.fillRect(px + 9, py + 23, 15, 2);
        }
      }
      g.fillStyle = "#00000014";
      g.fillRect(0, y * cell + cell - 1, PX, 1);
    }
    return g.getImageData(0, 0, PX, PX);
  };
  const images = [...WALLS.map((w) => draw(w, false)), draw("#b9c3c9", true)];
  // The same picture at each zoom, sized so a storey stays 3.2 m high.
  return ZOOMS.flatMap((z) =>
    images.map((image, i) => ({ id: `wall-${i}-${z}`, image, pixelRatio: PX / (FACADE_M * pixelsPerMetre(z, lat)) })),
  );
}

/** Ground shadows: one flat layer per height class, pushed away from the sun. */
export const SHADOWS = [
  { id: "shadow-low", from: 0, to: 9, height: 6 },
  { id: "shadow-mid", from: 9, to: 24, height: 14 },
  { id: "shadow-tall", from: 24, to: 9999, height: 40 },
];
export function shadowOffset(azimuth: number, elevation: number, height: number, lat: number) {
  // A very low sun would throw shadows far past anything the flat shape can stand for.
  const metres = height / Math.tan((Math.max(15, elevation) * Math.PI) / 180);
  const away = ((azimuth + 180) * Math.PI) / 180;
  const at = (z: number) => {
    const px = metres * pixelsPerMetre(z, lat);
    return ["literal", [Math.round(Math.sin(away) * px * 100) / 100, Math.round(-Math.cos(away) * px * 100) / 100]];
  };
  return ["interpolate", ["exponential", 2], ["zoom"], 14, at(14), 20, at(20)];
}
