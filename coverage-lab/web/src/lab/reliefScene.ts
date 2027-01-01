// The realistic 3D map. Loaded only after the user starts it, and fully released when stopped.
// Terrain, imagery and footprints stream from open map services straight to the browser, so the
// recorder does no work for it and any place in the world works without preparing files.
import {
  AttributionControl,
  FullscreenControl,
  Map as GLMap,
  NavigationControl,
  ScaleControl,
  addProtocol,
  removeProtocol,
  setWorkerCount,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
import workerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { PMTiles, Protocol } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { forward, type XY } from "./ground.ts";
import { distanceBearing, type LatLon } from "../../../src/collector/geo.ts";
import { overlayLayers, rayLayers } from "./cartography.ts";
import { contourTiles } from "./reliefDem.ts";
import type { Picked } from "./atlasModel.ts";
import {
  buildingColor,
  buildingHeight,
  describeBuilding,
  detail,
  glareOf,
  imagery,
  latestRelease,
  lighting,
  type Hour,
  type Imagery,
  type Level,
} from "./reliefModel.ts";
import { SHADOWS, facades, roofColor, shadowOffset, wallImage, wallZoom } from "./facades.ts";

setWorkerUrl(workerURL);
setWorkerCount(2);

export type Camera = { center: XY; zoom: number; pitch: number; bearing: number };
/** Everything about the picture that can change while the map runs. */
export type Look = {
  lang: string;
  hour: Hour;
  sun: number;
  elevation: number;
  photo: Imagery | null;
  key: string;
  roads: boolean;
  labels: boolean;
  buildings: boolean;
  tint: boolean;
  contour: boolean;
  shade: boolean;
};
export type Mast = { loc: LatLon; h: number; color: string };
export type Counts = { recorded: number; floors: number; unknown: number; dense: XY | null };
export type SceneOptions = {
  camera: Camera;
  level: Level;
  look: Look;
  onReady: () => void;
  onTrouble: (source: string) => void;
  onPick: (p: Picked) => void;
};
export type Scene = {
  map: GLMap;
  apply: (look: Look) => void;
  masts: (sites: Mast[]) => void;
  /** Mapped buildings whose centre is within km (at most 1) of a place. */
  count: (o: LatLon, km: number, signal: AbortSignal) => Promise<Counts>;
  dispose: () => void;
};

const elevation = {
  type: "raster-dem",
  encoding: "terrarium",
  tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"],
  tileSize: 512,
  maxzoom: 12,
};
const STAC = "https://stac.overturemaps.org/catalog.json";

/** Place names in the page's language where the map has them. */
const names = (lang: string) =>
  ["coalesce", ["get", "name:" + lang], ...(lang === "ar" ? [["get", "name"]] : []), ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"], ""];

export async function createScene(el: HTMLDivElement, o: SceneOptions, signal: AbortSignal): Promise<Scene> {
  // Building releases are replaced every month or two, so the current one is looked up each time.
  const release = await fetch(STAC, { signal, referrerPolicy: "no-referrer" })
    .then((r) => (r.ok ? r.json() : null))
    .then(latestRelease)
    .catch(() => null);
  signal.throwIfAborted();
  if (!release) o.onTrouble("buildings");

  const protocol = new Protocol();
  const archive = release ? `https://tiles.overturemaps.org/${release}/buildings.pmtiles` : "";
  const footprints = archive ? new PMTiles(archive) : null;
  if (footprints) protocol.add(footprints);
  addProtocol("pmtiles", protocol.tile);
  addProtocol("contour", contourTiles());

  const q = detail[o.level];
  let look = o.look;
  let map: GLMap;
  try {
    map = new GLMap({
      container: el,
      ...o.camera,
      minZoom: 3,
      maxZoom: 18.5,
      maxPitch: 80,
      attributionControl: false,
      renderWorldCopies: false,
      fadeDuration: 120,
      pixelRatio: Math.min(window.devicePixelRatio || 1, q.ratio),
      maxTileCacheSize: q.cache,
      maxTileCacheZoomLevels: 2,
      refreshExpiredTiles: false,
      canvasContextAttributes: { antialias: q.smooth, powerPreference: "low-power" },
      style: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          // A source loads tiles only while a visible layer uses it.
          slopes: elevation,
          lines: { type: "raster", tiles: ["contour://{z}/{x}/{y}"], tileSize: 512, minzoom: 9, maxzoom: 15 },
          dem: {
            ...elevation,
            attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> · Copernicus DEM',
          },
          photo: { type: "raster", ...imagery(look.photo ?? "open", look.key) },
          ground: {
            type: "vector",
            url: "https://tiles.openfreemap.org/planet",
            attribution:
              '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © OpenMapTiles · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
          },
          ...(archive
            ? {
                buildings: {
                  type: "vector" as const,
                  url: "pmtiles://" + archive,
                  attribution: '<a href="https://overturemaps.org" target="_blank" rel="noreferrer">Overture Maps Foundation</a>',
                },
              }
            : {}),
          masts: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
        },
        layers: [
          { id: "earth", type: "background", paint: { "background-color": "#d8cbb2" } },
          { id: "photo", type: "raster", source: "photo", paint: { "raster-fade-duration": 120 } },
          {
            id: "tint",
            type: "color-relief",
            source: "slopes",
            layout: { visibility: "none" },
            paint: {
              "color-relief-opacity": 0.9,
              "color-relief-color": [
                "interpolate", ["linear"], ["elevation"],
                0, "#dfe6c8", 50, "#cbdcae", 200, "#e6dfae", 500, "#dcbf86", 1000, "#bf946a", 1800, "#997263", 3000, "#cfc8c4", 4500, "#ffffff",
              ],
            },
          },
          {
            id: "shade",
            type: "hillshade",
            source: "slopes",
            paint: {
              "hillshade-illumination-anchor": "map",
              "hillshade-shadow-color": "#2c2a33",
              "hillshade-highlight-color": "#fff4dc",
              "hillshade-accent-color": "#57504c",
            },
          },
          { id: "contours", type: "raster", source: "lines", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
          {
            id: "green",
            type: "fill",
            source: "ground",
            "source-layer": "landcover",
            minzoom: 12,
            filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland", "wetland"]]],
            paint: { "fill-color": ["match", ["get", "class"], "wood", "#5f7d4a", "wetland", "#6d8a74", "#8ea465"] },
          },
          {
            id: "park",
            type: "fill",
            source: "ground",
            "source-layer": "park",
            minzoom: 13,
            paint: { "fill-color": "#86a162" },
          },
          {
            id: "water",
            type: "fill",
            source: "ground",
            "source-layer": "water",
            paint: { "fill-color": "#1f5f7d" },
          },
          {
            id: "runways",
            type: "line",
            source: "ground",
            "source-layer": "aeroway",
            filter: ["in", ["get", "class"], ["literal", ["runway", "taxiway"]]],
            paint: {
              "line-color": "#5b5e63",
              "line-width": [
                "interpolate", ["exponential", 2], ["zoom"],
                11, ["match", ["get", "class"], "runway", 1.5, 0.5],
                18, ["match", ["get", "class"], "runway", 150, 50],
              ],
            },
          },
          ...(["kerb", "roads"] as const).map((id) => ({
            id,
            type: "line" as const,
            source: "ground",
            "source-layer": "transportation",
            minzoom: 12,
            filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]]] as never,
            layout: { "line-cap": "round" as const, "line-join": "round" as const },
            paint: {
              "line-color": id === "kerb" ? "#b9b2a5" : "#6b6c70",
              // Roughly real widths in metres, so roads keep their proportion to the buildings.
              "line-width": [
                "interpolate", ["exponential", 2], ["zoom"],
                12, ["match", ["get", "class"], ["motorway", "trunk"], 1.3, ["primary", "secondary"], 0.8, 0.25],
                18, ["*", id === "kerb" ? 1.25 : 1, ["match", ["get", "class"], ["motorway", "trunk"], 46, ["primary", "secondary"], 32, "tertiary", 24, "minor", 16, 9]],
              ] as never,
            },
          })),
          {
            id: "borders",
            type: "line",
            source: "ground",
            "source-layer": "boundary",
            filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
            paint: { "line-color": "#7d6f83", "line-width": 1.1, "line-dasharray": [4, 2] },
          },
          ...(archive
            ? SHADOWS.map((s) => ({
                id: s.id,
                type: "fill" as const,
                source: "buildings",
                "source-layer": "building",
                minzoom: 14,
                filter: ["all", ["!=", ["get", "is_underground"], true], [">=", buildingHeight, s.from], ["<", buildingHeight, s.to]] as never,
                layout: { visibility: "none" as const },
                paint: { "fill-color": "#15120f", "fill-antialias": false, "fill-translate-anchor": "map" as const },
              }))
            : []),
          ...(archive
            ? (["building", "building_part"] as const).map((layer) => ({
                id: layer,
                type: "fill-extrusion" as const,
                source: "buildings",
                "source-layer": layer,
                minzoom: 13,
                filter: (layer === "building"
                  ? ["all", ["!=", ["get", "has_parts"], true], ["!=", ["get", "is_underground"], true]]
                  : ["!=", ["get", "is_underground"], true]) as never,
                layout: { visibility: look.buildings ? ("visible" as const) : ("none" as const) },
                paint: {
                  "fill-extrusion-color": buildingColor as never,
                  "fill-extrusion-height": buildingHeight as never,
                  "fill-extrusion-base": ["coalesce", ["get", "min_height"], ["*", 3.2, ["coalesce", ["get", "min_floor"], 0]]] as never,
                  "fill-extrusion-vertical-gradient": true,
                },
              }))
            : []),
          ...(archive
            ? (["building", "building_part"] as const).map((layer) => ({
                id: layer + "_roof",
                type: "fill-extrusion" as const,
                source: "buildings",
                "source-layer": layer,
                minzoom: 13,
                filter: (layer === "building"
                  ? ["all", ["!=", ["get", "has_parts"], true], ["!=", ["get", "is_underground"], true]]
                  : ["!=", ["get", "is_underground"], true]) as never,
                layout: { visibility: "none" as const },
                paint: {
                  "fill-extrusion-color": roofColor as never,
                  "fill-extrusion-base": buildingHeight as never,
                  "fill-extrusion-height": ["+", 0.4, buildingHeight] as never,
                  "fill-extrusion-vertical-gradient": false,
                },
              }))
            : []),
          {
            id: "masts",
            type: "fill-extrusion",
            source: "masts",
            paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-height": ["get", "m"] },
          },
          ...(["streets", "places"] as const).map((id) => ({
            id,
            type: "symbol" as const,
            source: "ground",
            "source-layer": id === "places" ? "place" : "transportation_name",
            minzoom: id === "places" ? 3 : 13,
            ...(id === "places"
              ? { filter: ["in", ["get", "class"], ["literal", ["country", "city", "town", "village", "suburb", "neighbourhood"]]] as never }
              : {}),
            layout: {
              "text-field": "",
              "text-font": ["Noto Sans Regular"],
              "text-size": (id === "places" ? ["match", ["get", "class"], ["country", "city"], 15, "town", 13, 11] : 11) as never,
              "symbol-placement": id === "places" ? ("point" as const) : ("line" as const),
            },
            paint: { "text-halo-width": 1.5 },
          })),
        ],
      } as never,
    });
  } catch (e) {
    removeProtocol("pmtiles");
    throw e;
  }

  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(new FullscreenControl({ container: el.parentElement! }), "top-right");
  map.addControl(new ScaleControl({ maxWidth: 110 }), "bottom-left");
  map.addControl(new AttributionControl({ compact: true }), "bottom-right");

  // Open imagery of bright desert is nearly white. How bright it is here decides how much to tone it down.
  let glare = 0;
  const measureGlare = async () => {
    const [lon, lat] = o.camera.center,
      n = 2 ** 13,
      x = Math.floor(((lon + 180) / 360) * n),
      y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    const url = imagery("open", "").tiles[0]!.replace("{z}", "13").replace("{x}", String(x)).replace("{y}", String(y));
    const r = await fetch(url, { signal, referrerPolicy: "no-referrer" }).catch(() => null);
    if (!r?.ok) return;
    const picture = await createImageBitmap(await r.blob()).catch(() => null),
      g = Object.assign(document.createElement("canvas"), { width: 16, height: 16 }).getContext("2d");
    if (!picture || !g || signal.aborted) return;
    g.drawImage(picture, 0, 0, 16, 16);
    picture.close();
    glare = glareOf(g.getImageData(0, 0, 16, 16).data);
    if (glare) paint();
  };
  let shown = look.photo ? look.photo + look.key : "";
  const show = (id: string, on: boolean) => {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  const paint = () => {
    const l = lighting[look.hour],
      photo = look.photo,
      sharp = photo === "detail",
      day = look.hour !== "night",
      // Letting some of the sand-coloured ground through gives white desert its colour back.
      solid = 1 - 0.35 * glare;
    if (photo && shown !== photo + look.key) {
      // Replaced whole: new tiles alone would keep the old zoom limit and credit, and stay blurred close up.
      shown = photo + look.key;
      map.removeLayer("photo");
      map.removeSource("photo");
      map.addSource("photo", { type: "raster", ...imagery(photo, look.key) });
      map.addLayer({ id: "photo", type: "raster", source: "photo", paint: { "raster-fade-duration": 120 } }, "tint");
    }
    map.setSky(l.sky as never);
    map.setLight({ ...l.light, position: [1.4, look.sun, 90 - look.elevation] } as never);
    show("photo", !!photo);
    map.setPaintProperty("photo", "raster-brightness-max", l.brightness * (sharp ? 1 : 1 - 0.2 * glare));
    map.setPaintProperty("photo", "raster-saturation", l.saturation + (sharp ? 0 : 0.12));
    map.setPaintProperty("photo", "raster-contrast", sharp ? 0 : 0.1 * (1 - glare));
    map.setPaintProperty("photo", "raster-brightness-min", sharp && look.hour === "day" ? 0.07 : 0);
    // 10 m imagery turns to blur close up. Where the ground is also drawn, the drawing takes over.
    map.setPaintProperty("photo", "raster-opacity", sharp ? 1 : !look.roads ? solid : ["interpolate", ["linear"], ["zoom"], 13, solid, 15.5, 0.45]);
    map.setPaintProperty("earth", "background-color", photo ? l.earth : day ? "#efe9db" : "#243440");
    show("tint", look.tint);
    map.setPaintProperty("tint", "color-relief-opacity", day ? 0.9 : 0.35);
    show("shade", look.shade);
    map.setPaintProperty("shade", "hillshade-illumination-direction", look.sun);
    map.setPaintProperty("shade", "hillshade-illumination-altitude", look.elevation);
    map.setPaintProperty("shade", "hillshade-exaggeration", photo ? 0.28 : 0.42);
    show("contours", look.contour);
    for (const id of ["green", "park"]) {
      show(id, look.roads && !sharp);
      map.setPaintProperty(id, "fill-opacity", photo ? ["interpolate", ["linear"], ["zoom"], 13, 0, 15, 0.55 * l.brightness] : 0.6 * l.brightness);
    }
    // Open imagery shows the sea almost black, so water is painted over it too.
    show("water", !sharp);
    map.setPaintProperty("water", "fill-opacity", photo ? 0.72 : 1);
    map.setPaintProperty("water", "fill-color", photo || !day ? l.water : "#8fbdd3");
    for (const id of ["kerb", "roads", "runways"]) show(id, look.roads);
    for (const id of ["kerb", "roads"])
      map.setPaintProperty(id, "line-opacity", sharp ? 0.55 : ["interpolate", ["linear"], ["zoom"], 12, photo ? 0 : 0.7, 13.5, 0.9]);
    map.setPaintProperty("roads", "line-color", photo || !day ? l.road : ["match", ["get", "class"], ["motorway", "trunk", "primary"], "#f0b45c", ["secondary", "tertiary"], "#ffe3a3", "#ffffff"]);
    map.setPaintProperty("kerb", "line-color", photo || !day ? l.kerb : "#a89a83");
    map.setPaintProperty("runways", "line-opacity", sharp ? 0.4 : 0.85);
    show("borders", look.labels);
    for (const id of ["streets", "places"]) {
      show(id, look.labels);
      map.setLayoutProperty(id, "text-field", names(look.lang) as never);
      const light = !!photo || !day;
      map.setPaintProperty(id, "text-color", light ? "#ffffff" : "#25323b");
      map.setPaintProperty(id, "text-halo-color", light ? "#14222ccc" : "#ffffffdd");
    }
    for (const id of ["building", "building_part"]) show(id, look.buildings);
    for (const s of SHADOWS) {
      if (!map.getLayer(s.id)) continue;
      const on = look.buildings && look.shade && look.hour !== "night";
      show(s.id, on);
      if (!on) continue;
      map.setPaintProperty(s.id, "fill-translate", shadowOffset(look.sun, look.elevation, s.height, o.camera.center[1]) as never);
      map.setPaintProperty(s.id, "fill-opacity", ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.2, sharp ? 0.2 : 0.3]);
    }
    walls();
  };
  // Windows appear close up. Their pictures are made the first time they are needed.
  let drawn: number | null = null;
  const walls = () => {
    const z = look.buildings && map.getLayer("building") ? wallZoom(map.getZoom()) : null;
    for (const id of ["building_roof", "building_part_roof"]) show(id, z !== null);
    if (z === drawn) return;
    if (z !== null && !map.hasImage("wall-0-16"))
      for (const f of facades(o.camera.center[1])) map.addImage(f.id, f.image, { pixelRatio: f.pixelRatio });
    drawn = z;
    for (const id of ["building", "building_part"])
      if (map.getLayer(id)) map.setPaintProperty(id, "fill-extrusion-pattern", z === null ? undefined : (wallImage(z) as never));
  };
  try {
    await new Promise<void>((done, fail) => {
      map.once("style.load", () => done());
      signal.addEventListener("abort", () => fail(signal.reason), { once: true });
    });
    const over = map.getLayer("building") ? "building" : "masts";
    rayLayers(map, over);
    overlayLayers(map, over);
    paint();
    map.on("zoomend", walls);
    // With relief on, the library paints every ground tile on a 2048 pixel picture, about 22 MB each.
    // Half that already gives a picture pixel per screen pixel, except on the two sharpest levels.
    if (q.ratio <= 1)
      map.on("terrain", () => {
        const drape = (map as unknown as { painter?: { renderToTexture?: { rttSize?: number } | null } }).painter?.renderToTexture;
        if (drape?.rttSize === 2048) drape.rttSize = 1024;
      });
    if (o.look.photo) void measureGlare();
  } catch (e) {
    map.remove();
    removeProtocol("pmtiles");
    removeProtocol("contour");
    throw e;
  }
  map.once("idle", o.onReady);
  // One report per service is enough. A missing tile (open sea, say) is normal.
  const told = new Set<string>();
  map.on("error", (e) => {
    const id = (e as { sourceId?: string }).sourceId ?? "map",
      status = (e.error as { status?: number } | undefined)?.status;
    if (status === 404 || status === 204 || told.has(id)) return;
    told.add(id);
    o.onTrouble(id);
  });
  map.on("click", (e) => {
    const layers = ["dots", "building_roof", "building_part_roof", "building", "building_part", "cols", "areas"].filter((id) => map.getLayer(id));
    const hit = map.queryRenderedFeatures(e.point, { layers })[0],
      at = { lon: e.lngLat.lng, lat: e.lngLat.lat };
    if (!hit?.layer.id.startsWith("building")) return o.onPick({ ...at, label: hit?.properties.txt });
    const b = describeBuilding(hit.properties);
    o.onPick({ ...at, label: b.name, kind: "building", m: b.m, quality: b.basis === "recorded" ? "tag" : b.basis === "floors" ? "levels" : "typical" });
  });
  const resize = new ResizeObserver(() => map.resize());
  resize.observe(el);

  return {
    map,
    apply(next) {
      look = next;
      paint();
    },
    masts(sites) {
      (map.getSource("masts") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: sites
          .filter((p) => p.h > 0)
          .map((p) => ({
            type: "Feature",
            properties: { m: p.h, color: p.color },
            geometry: { type: "Polygon", coordinates: [Array.from({ length: 9 }, (_, i) => forward(p.loc, i * 45, 0.0006))] },
          })),
      });
    },
    async count(at, km, stop) {
      if (!footprints || km > 1) throw Error("range");
      const Z = 14,
        size = 2 ** Z,
        tx = (lon: number) => Math.floor(((lon + 180) / 360) * size),
        ty = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
      const [n, e, s, w] = [0, 90, 180, 270].map((b) => forward(at, b, km)) as [XY, XY, XY, XY];
      const out: Counts = { recorded: 0, floors: 0, unknown: 0, dense: null },
        seen = new Set<unknown>(),
        cells = new Map<string, { n: number; at: XY }>();
      for (let x = tx(w[0]); x <= tx(e[0]); x++)
        for (let y = ty(n[1]); y <= ty(s[1]); y++) {
          const tile = await footprints.getZxy(Z, x, y, stop);
          const layer = tile && new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.building;
          for (let i = 0; layer && i < layer.length; i++) {
            const f = layer.feature(i),
              id = f.properties.id ?? f.id ?? x + "/" + y + "/" + i;
            if (seen.has(id) || f.properties.is_underground === true) continue;
            const ring = f.loadGeometry()[0]!,
              mid = ring.reduce((a, p) => [a[0]! + p.x / ring.length, a[1]! + p.y / ring.length], [0, 0]);
            const lon = ((x + mid[0]! / layer.extent) / size) * 360 - 180,
              lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + mid[1]! / layer.extent)) / size))) * 180) / Math.PI;
            if (distanceBearing(at, { lat, lon }).km > km) continue;
            seen.add(id);
            const basis = describeBuilding(f.properties).basis;
            out[basis === "typical" ? "unknown" : basis]++;
            const key = Math.floor(lon * 330) + "/" + Math.floor(lat * 330),
              cell = cells.get(key) ?? { n: 0, at: [lon, lat] as XY };
            cell.n++;
            cells.set(key, cell);
          }
        }
      out.dense = [...cells.values()].sort((a, b) => b.n - a.n)[0]?.at ?? null;
      return out;
    },
    dispose() {
      resize.disconnect();
      map.remove();
      removeProtocol("pmtiles");
      removeProtocol("contour");
    },
  };
}
