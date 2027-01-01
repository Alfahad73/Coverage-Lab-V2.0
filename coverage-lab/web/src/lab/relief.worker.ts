// Offline cartographic rendering only. All measurements sample the unstyled int16 DSM.
import type { DemSet } from "./ground.ts";
const stops = [
  [0, 232, 223, 190],
  [20, 237, 220, 181],
  [60, 221, 197, 154],
  [140, 205, 167, 129],
  [300, 188, 139, 102],
  [550, 166, 116, 89],
  [900, 149, 105, 91],
  [1300, 139, 112, 99],
  [2100, 206, 192, 167],
  [3000, 248, 239, 224],
];
const ramp = new Uint8ClampedArray(5001 * 3);
for (let m = 0; m <= 5000; m++) {
  let i = 1;
  while (i < stops.length - 1 && m > stops[i]![0]!) i++;
  const a = stops[i - 1]!,
    b = stops[i]!,
    f = Math.min(1, (m - a[0]!) / (b[0]! - a[0]!));
  for (let j = 0; j < 3; j++)
    ramp[3 * m + j] = a[1 + j]! * (1 - f) + b[1 + j]! * f;
}
self.onmessage = async (
  event: MessageEvent<{
    dem: DemSet;
    night: boolean;
    sun: number;
    elev: number;
    contour: boolean;
    shadow: boolean;
    quality: number;
    globe: boolean;
  }>,
) => {
  const { dem, night, sun, elev, contour, shadow, quality } = event.data;
  const az = (sun * Math.PI) / 180,
    alt = (elev * Math.PI) / 180,
    sa = Math.sin(az),
    ca = Math.cos(az),
    cosa = Math.cos(alt),
    sina = Math.sin(alt);
  for (const [index, g] of dem.grids.entries()) {
    const { n, scale, offset, left, top, res } = g;
    const side = (n - 1) / scale;
    const size = Math.min(n, [600, 1120, 1760, 3000][quality]!);
    const step = n / size,
      metres = 111195 / scale,
      dx = metres * Math.cos(((top - side / 2) * Math.PI) / 180);
    const pix = new Uint8ClampedArray(size * size * 4),
      data = dem.data;
    const interval = res > 30 ? 100 : 20;
    const shadowSteps = shadow ? [4, 8, 14, 24][quality]! : 0;
    const tan = Math.tan(alt);
    const span = step > 1.7 ? 2 : 1;
    const merc = (deg: number) => Math.asinh(Math.tan((deg * Math.PI) / 180));
    for (let row = 0; row < size; row++) {
      const lat = event.data.globe
        ? top - (side * (row + 0.5)) / size
        : (Math.atan(
            Math.sinh(
              merc(top) + ((merc(top - side) - merc(top)) * (row + 0.5)) / size,
            ),
          ) *
            180) /
          Math.PI;
      const y = Math.min(
        n - 1 - span,
        Math.max(span, Math.round((top - lat) * scale)),
      );
      for (let col = 0; col < size; col++) {
        const x = Math.min(
            n - 1 - span,
            Math.max(span, Math.floor((col + 0.5) * step)),
          ),
          idx = offset + y * n + x;
        const h = data[idx]!,
          p = (row * size + col) * 4;
        if (h === -32768) continue;
        const l = data[idx - span]!,
          r = data[idx + span]!,
          u = data[idx - n * span]!,
          b = data[idx + n * span]!;
        const gx = l === -32768 || r === -32768 ? 0 : (r - l) / (2 * dx * span),
          gy = u === -32768 || b === -32768 ? 0 : (u - b) / (2 * metres * span);
        const slope = Math.hypot(gx, gy);
        const light =
          (sina - (gx * sa + gy * ca) * cosa * 2.2) /
          Math.sqrt(1 + 4.84 * slope * slope);
        let shade = 1 + 0.73 * (light - sina);
        if (h > 0 && shadowSteps > 0) {
          for (let v = 1; v <= shadowSteps; v++) {
            const d = v * (1 + v * 0.22),
              X = x + Math.round((d * sa * metres) / dx),
              Y = y - Math.round(d * ca);
            if (X < 0 || Y < 0 || X >= n || Y >= n) break;
            if (data[offset + Y * n + X]! > h + metres * d * tan) {
              shade *= 0.68;
              break;
            }
          }
        }
        const coast = h === 0 && r === 0 && b === 0 && u === 0 && l === 0;
        if (
          contour &&
          h > 0 &&
          r >= 0 &&
          b >= 0 &&
          (Math.floor(h / interval) !== Math.floor(r / interval) ||
            Math.floor(h / interval) !== Math.floor(b / interval))
        )
          shade *= 0.65;
        shade = Math.max(0.35, Math.min(1.23, shade));
        const id = Math.min(5000, Math.max(0, h)) * 3;
        for (let j = 0; j < 3; j++) {
          const c = coast ? [89, 165, 182][j]! : ramp[id + j]!;
          pix[p + j] = night
            ? c * shade * [0.12, 0.235, 0.34][j]! + j * 10
            : c * shade;
        }
        pix[p + 3] =
          255 *
          Math.min(
            1,
            Math.min(row, col, size - 1 - row, size - 1 - col) /
              Math.max(1, size * (index === 0 ? 0.085 : 0.032)),
          );
      }
    }
    const canvas = new OffscreenCanvas(size, size);
    canvas.getContext("2d")!.putImageData(new ImageData(pix, size, size), 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    postMessage({ index, blob, bounds: [left, top - side, left + side, top] });
  }
};
