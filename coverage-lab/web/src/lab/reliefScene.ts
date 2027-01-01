// The realistic 3D map. Loaded only after the user starts it, and fully released when stopped.
// Terrain, imagery and footprints stream from open map services straight to the browser, so the
// recorder does no work for it and any place in the world works without preparing files.
import {
  AttributionControl,
  FullscreenControl,
  Map as GLMap,
  Marker,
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
import { forward } from "./ground.ts";
import {
  buildingColor,
  buildingHeight,
  describeBuilding,
  detail,
  imagery,
  latestRelease,
  lighting,
  views,
  type BuildingInfo,
  type Hour,
  type Imagery,
  type Level,
  type ViewName,
} from "./reliefModel.ts";

setWorkerUrl(workerURL);
setWorkerCount(2);

export type ScenePin = { lat: number; lon: number; name: string; height: number | null };
export type Camera = { center: [number, number]; zoom: number; pitch: number; bearing: number };
export type SceneOptions = {
  pins: ScenePin[];
  level: Level;
  hour: Hour;
  photo: Imagery;
  scale: number;
  buildings: boolean;
  camera?: Camera;
  onReady: () => void;
  onTrouble: (source: string) => void;
  onPick: (b: BuildingInfo | null) => void;
};
export type Scene = {
  setHour: (h: Hour) => void;
  setPhoto: (p: Imagery) => void;
  setScale: (n: number) => void;
  setBuildings: (on: boolean) => void;
  go: (v: ViewName) => void;
  camera: () => Camera;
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
  if (archive) protocol.add(new PMTiles(archive));
  addProtocol("pmtiles", protocol.tile);

  const main = o.pins[0]!,
    q = detail[o.level],
    first = views.area;
  const home: [number, number] = [main.lon, main.lat];
  let map: GLMap;
  try {
    map = new GLMap({
      container: el,
      center: home,
      zoom: first.zoom,
      pitch: first.pitch,
      bearing: first.bearing,
      ...o.camera,
      minZoom: 5,
      maxZoom: 18.5,
      maxPitch: 80,
      attributionControl: false,
      renderWorldCopies: false,
      fadeDuration: 120,
      pixelRatio: Math.min(window.devicePixelRatio || 1, q.ratio),
      maxTileCacheSize: q.cache,
      refreshExpiredTiles: false,
      canvasContextAttributes: { antialias: q.smooth, powerPreference: "low-power" },
      style: {
        version: 8,
        sources: {
          ...(q.shade ? { slopes: elevation } : {}),
          dem: {
            ...elevation,
            attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> · Copernicus DEM',
          },
          photo: { type: "raster", tileSize: 256, ...imagery[o.photo].source },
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
          ...(q.shade
            ? [
                {
                  id: "shade",
                  type: "hillshade" as const,
                  source: "slopes",
                  paint: {
                    "hillshade-exaggeration": 0.28,
                    "hillshade-shadow-color": "#2c2a33",
                    "hillshade-highlight-color": "#fff4dc",
                    "hillshade-accent-color": "#57504c",
                  },
                },
              ]
            : []),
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
                layout: { visibility: o.buildings ? ("visible" as const) : ("none" as const) },
                paint: {
                  "fill-extrusion-color": buildingColor as never,
                  "fill-extrusion-height": buildingHeight as never,
                  "fill-extrusion-base": ["coalesce", ["get", "min_height"], ["*", 3.2, ["coalesce", ["get", "min_floor"], 0]]] as never,
                  "fill-extrusion-vertical-gradient": true,
                },
              }))
            : []),
          {
            id: "masts",
            type: "fill-extrusion",
            source: "masts",
            paint: { "fill-extrusion-color": "#e8452f", "fill-extrusion-height": ["get", "m"] },
          },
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

  const pins = o.pins.map((p) => {
    const tag = document.createElement("div");
    tag.className = "sitePin";
    tag.append(document.createElement("i"), document.createTextNode(p.name));
    return new Marker({ element: tag, anchor: "bottom", offset: [0, -14] }).setLngLat([p.lon, p.lat]).addTo(map);
  });

  let photo = o.photo,
    hour = o.hour;
  const paint = () => {
    const l = lighting[hour],
      sharp = photo === "detail";
    map.setSky(l.sky as never);
    map.setLight(l.light as never);
    map.setPaintProperty("photo", "raster-brightness-max", l.brightness);
    map.setPaintProperty("photo", "raster-saturation", l.saturation + (sharp ? 0 : 0.12));
    map.setPaintProperty("photo", "raster-contrast", sharp ? 0 : 0.1);
    map.setPaintProperty("photo", "raster-brightness-min", sharp && hour === "day" ? 0.07 : 0);
    map.setPaintProperty("earth", "background-color", l.earth);
    // 10 m imagery turns to blur close up. It gives way to drawn ground there; sharp imagery stays.
    map.setPaintProperty("photo", "raster-opacity", sharp ? 1 : ["interpolate", ["linear"], ["zoom"], 13, 1, 15.5, 0.45]);
    for (const id of ["green", "park"])
      map.setPaintProperty(id, "fill-opacity", sharp ? 0 : ["interpolate", ["linear"], ["zoom"], 13, 0, 15, 0.55 * l.brightness]);
    map.setPaintProperty("water", "fill-opacity", sharp ? 0 : 0.72);
    map.setPaintProperty("water", "fill-color", l.water);
    for (const id of ["kerb", "roads"])
      map.setPaintProperty(id, "line-opacity", sharp ? 0 : ["interpolate", ["linear"], ["zoom"], 12, 0, 13.5, 0.9]);
    map.setPaintProperty("roads", "line-color", l.road);
    map.setPaintProperty("kerb", "line-color", l.kerb);
    map.setPaintProperty("runways", "line-opacity", sharp ? 0 : 0.85);
  };
  map.once("style.load", () => {
    map.setTerrain({ source: "dem", exaggeration: o.scale });
    paint();
    (map.getSource("masts") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: o.pins
        .filter((p) => p.height)
        .map((p) => ({
          type: "Feature",
          properties: { m: p.height },
          geometry: { type: "Polygon", coordinates: [Array.from({ length: 9 }, (_, i) => forward(p, i * 45, 0.0006))] },
        })),
    });
  });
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
    const layers = ["building", "building_part"].filter((id) => map.getLayer(id));
    const hit = layers.length ? map.queryRenderedFeatures(e.point, { layers })[0] : undefined;
    o.onPick(hit ? describeBuilding(hit.properties) : null);
  });
  const resize = new ResizeObserver(() => map.resize());
  resize.observe(el);

  return {
    setHour(h) {
      hour = h;
      if (map.isStyleLoaded() || map.getTerrain()) paint();
    },
    setPhoto(p) {
      photo = p;
      if (!map.getLayer("photo")) return;
      // Replaced whole: new tiles alone would keep the old zoom limit and credit, and stay blurred close up.
      const order = map.getStyle().layers,
        above = order[order.findIndex((l) => l.id === "photo") + 1]?.id;
      map.removeLayer("photo");
      map.removeSource("photo");
      map.addSource("photo", { type: "raster", tileSize: 256, ...imagery[p].source });
      map.addLayer({ id: "photo", type: "raster", source: "photo", paint: { "raster-fade-duration": 120 } }, above);
      paint();
    },
    setScale: (n) => map.setTerrain({ source: "dem", exaggeration: n }),
    setBuildings(on) {
      for (const id of ["building", "building_part"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    },
    go: (v) => void map.flyTo({ center: home, ...views[v], duration: 1400 }),
    camera: () => ({ center: map.getCenter().toArray() as [number, number], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }),
    dispose() {
      resize.disconnect();
      for (const p of pins) p.remove();
      map.remove();
      removeProtocol("pmtiles");
    },
  };
}
