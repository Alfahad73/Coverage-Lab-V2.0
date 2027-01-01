// Live aircraft over the map: plane shapes along their track, at their reported altitude.
// Positions are worked out here for every frame, so new data never rebuilds a map layer.
import { MercatorCoordinate, type CustomLayerInterface, type Map as GLMap } from "maplibre-gl";
import { altitudeColor, type Aircraft } from "./atlasModel.ts";

export type Seen = { total: number; visible: number };
export type Planes = {
  set: (list: Aircraft[]) => void;
  /** Flat maps ignore altitude; exaggerated relief lifts aircraft by the same factor. */
  scale: (vertical: number) => void;
  at: (x: number, y: number) => Aircraft | null;
  /** Widens and tilts the view until every aircraft and the station fit. */
  fit: (home: [number, number], bearing: number) => void;
  remove: () => void;
};

/** Nose up, one unit from centre to nose. */
const OUTLINE: [number, number][] = [
  [0, 1], [0.13, 0.72], [0.15, 0.25], [0.95, -0.25], [0.95, -0.44], [0.15, -0.15], [0.11, -0.62], [0.36, -0.84], [0.36, -0.98],
  [0, -0.88],
  [-0.36, -0.98], [-0.36, -0.84], [-0.11, -0.62], [-0.15, -0.15], [-0.95, -0.44], [-0.95, -0.25], [-0.15, 0.25], [-0.13, 0.72],
];
// Used when no direction of travel is known.
const CIRCLE: [number, number][] = Array.from({ length: 14 }, (_, i) => [0.45 * Math.sin((i * Math.PI) / 7), 0.45 * Math.cos((i * Math.PI) / 7)]);
/** The shape is split into pieces that are each convex, drawn as triangle fans. */
const fan = (ids: number[]) => ids.slice(2).flatMap((v, i) => [ids[0]!, ids[i + 1]!, v]);
/** The same outline moved outwards by an even width, for a dark rim. */
const widen = (shape: [number, number][], by: number) =>
  shape.map(([x, y], i): [number, number] => {
    const [a, b] = [shape.at(i - 1)!, shape[(i + 1) % shape.length]!];
    const side = (p: [number, number], q: [number, number]) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [-(q[1] - p[1]) / d, (q[0] - p[0]) / d] as const;
    };
    const [s, t] = [side(a, [x, y]), side([x, y], b)],
      [nx, ny] = [s[0] + t[0], s[1] + t[1]],
      // Sharp corners would stick far out, so they are cut off.
      k = by / Math.max(0.35, (nx * nx + ny * ny) / 2);
    return [x + nx * k, y + ny * k];
  });
const RIM = 0.11;
const PLANE = {
  shape: OUTLINE,
  rim: widen(OUTLINE, RIM),
  order: [[0, 1, 2, 5, 6, 9, 12, 13, 16, 17], [2, 3, 4, 5], [16, 15, 14, 13], [6, 7, 8, 9], [12, 11, 10, 9]].flatMap(fan),
};
const DOT = { shape: CIRCLE, rim: widen(CIRCLE, RIM), order: fan(CIRCLE.map((_, i) => i)) };
const RIM_COLOUR = [0.04, 0.1, 0.16];
/** Centre to nose, in screen pixels. */
const SIZE = 15;

/** Clip-space position of a map point: x and y are inside the view between -w and w. */
export function clip(m: ArrayLike<number>, x: number, y: number, z: number): [number, number, number, number] {
  return [0, 1, 2, 3].map((i) => m[i]! * x + m[4 + i]! * y + m[8 + i]! * z + m[12 + i]!) as [number, number, number, number];
}
export const inView = ([x, y, , w]: readonly number[]) => w! > 0 && Math.abs(x!) <= w! && Math.abs(y!) <= w!;
/** One aircraft heard by several stations counts once. */
export function unique(list: Aircraft[]): Aircraft[] {
  return [...new Map(list.map((a) => [a.key, a])).values()];
}
export const planeColor = (a: Pick<Aircraft, "ft" | "type">) => (a.type === "ground" ? "#6f5b4b" : altitudeColor(a.ft));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

export function addPlanes(map: GLMap, onSeen: (s: Seen) => void): Planes {
  let list: Aircraft[] = [],
    spots: { a: Aircraft; x: number; y: number }[] = [],
    lift = 1,
    fitting = 0,
    stepping = false,
    fresh = false,
    told = "";
  let program: WebGLProgram, buffer: WebGLBuffer, place: number, paint: number;
  const tell = () => {
    const s = { total: list.length, visible: spots.length };
    if (told === (told = s.visible + "/" + s.total)) return;
    onSeen(s);
  };
  const layer: CustomLayerInterface = {
    id: "planes",
    type: "custom",
    renderingMode: "3d",
    onAdd(_, gl) {
      program = gl.createProgram()!;
      for (const [kind, text] of [
        [gl.VERTEX_SHADER, "attribute vec4 p; attribute vec4 c; varying vec4 v; void main(){ v = c; gl_Position = p; }"],
        [gl.FRAGMENT_SHADER, "precision mediump float; varying vec4 v; void main(){ gl_FragColor = vec4(v.rgb * v.a, v.a); }"],
      ] as const) {
        const s = gl.createShader(kind)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(program, s);
      }
      gl.linkProgram(program);
      place = gl.getAttribLocation(program, "p");
      paint = gl.getAttribLocation(program, "c");
      buffer = gl.createBuffer()!;
    },
    render(gl, { defaultProjectionData }) {
      const m = defaultProjectionData.mainMatrix as unknown as ArrayLike<number>,
        canvas = map.getCanvas(),
        [W, H] = [canvas.clientWidth, canvas.clientHeight],
        ground = (lon: number, lat: number) => map.queryTerrainElevation([lon, lat]) ?? 0;
      // Lying flat they would be seen edge-on near the horizon, so the flattening has a limit.
      const squash = Math.max(0.62, Math.cos((map.getPitch() * Math.PI) / 180));
      const shapes: number[] = [],
        lines: number[] = [];
      spots = [];
      for (const a of list) {
        const low = ground(a.lon, a.lat),
          flying = a.type !== "ground" && a.ft != null && lift > 0,
          o = MercatorCoordinate.fromLngLat([a.lon, a.lat], flying ? Math.max(low, a.ft! * 0.3048 * lift) : low),
          q = clip(m, o.x, o.y, o.z);
        if (q[3] <= 0) continue;
        if (inView(q)) spots.push({ a, x: ((q[0] / q[3] + 1) / 2) * W, y: ((1 - q[1] / q[3]) / 2) * H });
        // Drawn in screen pixels, so far aircraft stay as readable as near ones.
        const turn = (((a.heading ?? 0) - map.getBearing()) * Math.PI) / 180,
          [sin, cos] = [Math.sin(turn), Math.cos(turn)],
          kind = a.heading == null ? DOT : PLANE,
          fill = rgb(planeColor(a));
        for (const [points, colour] of [[kind.rim, RIM_COLOUR], [kind.shape, fill]] as const)
          for (const i of kind.order) {
            const [e, n] = points[i]!,
              right = (e * cos + n * sin) * SIZE,
              up = (n * cos - e * sin) * SIZE * squash;
            shapes.push(q[0] + ((2 * right) / W) * q[3], q[1] + ((2 * up) / H) * q[3], 0, q[3], ...colour, 1);
          }
        if (flying && map.getPitch() > 20) {
          const foot = MercatorCoordinate.fromLngLat([a.lon, a.lat], low),
            f = clip(m, foot.x, foot.y, foot.z);
          if (f[3] > 0) for (const v of [q, f]) lines.push(v[0], v[1], 0, v[3], ...fill, 0.55);
        }
      }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...lines, ...shapes]), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(place);
      gl.enableVertexAttribArray(paint);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(paint, 4, gl.FLOAT, false, 32, 16);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.LINES, 0, lines.length / 8);
      gl.drawArrays(gl.TRIANGLES, lines.length / 8, shapes.length / 8);
      if (spots.length === list.length) fitting = 0;
      else if (fitting > 0 && !stepping) {
        // One step per frame drawn, or several would pile up and zoom out too far.
        fitting--;
        stepping = true;
        setTimeout(() => {
          stepping = false;
          if (map.style && map.getLayer("planes")) map.jumpTo({ zoom: map.getZoom() - 0.2 });
        });
      }
      if (fresh || !map.isMoving()) {
        fresh = false;
        // After the frame: the page must not be asked to redraw from inside it.
        queueMicrotask(tell);
      }
    },
    onRemove(_, gl) {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
    },
  };
  map.addLayer(layer);
  return {
    set(next) {
      list = unique(next);
      fresh = true;
      map.triggerRepaint();
    },
    scale(v) {
      lift = v;
      map.triggerRepaint();
    },
    at(x, y) {
      const near = spots.map((s) => ({ a: s.a, d: Math.hypot(s.x - x, s.y - y) })).sort((a, b) => a.d - b.d)[0];
      return near && near.d < SIZE + 4 ? near.a : null;
    },
    fit(home, bearing) {
      if (!list.length) return;
      const lon = [home[0], ...list.map((a) => a.lon)],
        lat = [home[1], ...list.map((a) => a.lat)];
      const camera = map.cameraForBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]], { padding: 50, bearing, pitch: 0 } as never);
      if (!camera) return;
      fitting = 14;
      map.jumpTo({ ...camera, zoom: Math.min(13, camera.zoom ?? 6), pitch: 50, bearing });
    },
    remove() {
      // The map may already be gone.
      if (map.style && map.getLayer("planes")) map.removeLayer("planes");
    },
  };
}
