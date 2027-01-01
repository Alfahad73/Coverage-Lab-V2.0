// The real map behind the coverage and replay pages. Flat and light: land, water, borders, names and,
// on request, satellite pictures. Nothing here is loaded before the user asks for the map.
import { useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  Map as GLMap,
  NavigationControl,
  ScaleControl,
  setWorkerCount,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
import workerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, Geometry } from "geojson";
import { addPlanes, type Planes } from "./planes.ts";
import { imagery } from "./reliefModel.ts";
import { forward, world } from "./ground.ts";
import { distanceBearing, type LatLon } from "../../../src/collector/geo.ts";
import { useLab } from "./shared.tsx";
import { usePaint } from "./palette.ts";
import { CELL, useRings, type Spot, type StageProps } from "./Stage.tsx";

setWorkerUrl(workerURL);
setWorkerCount(2);

const tones = {
  light: { land: "#eef1ec", water: "#c3dbe8", wood: "#dde6d6", border: "#9a8fa6", road: "#d9d3c6", text: "#33485a", halo: "#ffffffd9" },
  dark: { land: "#182b3a", water: "#0b1c2c", wood: "#1b3335", border: "#7f7796", road: "#2c4354", text: "#c5d6e3", halo: "#0b1c2ce0" },
};
const name = (lang: string) =>
  ["coalesce", ["get", "name:" + lang], ...(lang === "ar" ? [["get", "name"]] : []), ["get", "name:en"], ["get", "name:latin"], ["get", "name"], ""] as never;

export default function RealMap({ layers, extent, onSpot, onPlane, loc, photo }: StageProps & { loc: LatLon; photo: boolean }) {
  const { t, lang, dark } = useLab(),
    paint = usePaint(),
    rings = useRings(extent);
  const box = useRef<HTMLDivElement>(null),
    map = useRef<GLMap | null>(null),
    planes = useRef<Planes | null>(null);
  const [ready, set] = useState(false),
    [trouble, report] = useState(false);
  const act = useRef({ onSpot, onPlane });
  act.current = { onSpot, onPlane };
  const edge = rings.at(-1)?.km ?? extent;

  useEffect(() => {
    const c = tones.light;
    const geo = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };
    const m = new GLMap({
      container: box.current!,
      bounds: [world(loc, -edge, -edge), world(loc, edge, edge)],
      fitBoundsOptions: { padding: { top: 30, bottom: 18, left: 14, right: 14 } },
      minZoom: 2,
      maxZoom: 13,
      dragRotate: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
      attributionControl: false,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      maxTileCacheSize: 60,
      refreshExpiredTiles: false,
      cooperativeGestures: false,
      canvasContextAttributes: { powerPreference: "low-power", antialias: true },
      style: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          ground: {
            type: "vector",
            url: "https://tiles.openfreemap.org/planet",
            attribution:
              '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © OpenMapTiles · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
          },
          photo: { type: "raster", ...imagery("open", "") },
          areas: geo,
          cells: geo,
          rings: geo,
          ringNames: geo,
          tracks: geo,
          points: geo,
          labels: geo,
        },
        layers: [
          { id: "land", type: "background", paint: { "background-color": c.land } },
          { id: "wood", type: "fill", source: "ground", "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": c.wood } },
          { id: "water", type: "fill", source: "ground", "source-layer": "water", paint: { "fill-color": c.water } },
          { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } },
          {
            id: "roads",
            type: "line",
            source: "ground",
            "source-layer": "transportation",
            minzoom: 6,
            filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
            paint: { "line-color": c.road, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 12, 3] },
          },
          {
            id: "borders",
            type: "line",
            source: "ground",
            "source-layer": "boundary",
            filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
            paint: { "line-color": c.border, "line-width": 1.1, "line-dasharray": [4, 2] },
          },
          { id: "areaFill", type: "fill", source: "areas", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.24 } },
          { id: "areaLine", type: "line", source: "areas", paint: { "line-color": ["get", "color"], "line-width": 1.8 } },
          { id: "cells", type: "fill", source: "cells", filter: ["!", ["has", "edge"]], paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"], "fill-antialias": false } },
          { id: "rings", type: "line", source: "rings", paint: { "line-width": 1.1, "line-dasharray": [3, 3] } },
          {
            id: "places",
            type: "symbol",
            source: "ground",
            "source-layer": "place",
            filter: ["in", ["get", "class"], ["literal", ["country", "city", "town"]]],
            layout: { "text-field": "", "text-font": ["Noto Sans Regular"], "text-size": ["match", ["get", "class"], "country", 14, "city", 12.5, 11] },
            paint: { "text-halo-width": 1.4 },
          },
          {
            id: "ringNames",
            type: "symbol",
            source: "ringNames",
            layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-allow-overlap": true },
            paint: { "text-halo-width": 1.6 },
          },
          { id: "cellEdge", type: "line", source: "cells", filter: ["has", "edge"], paint: { "line-width": 2.6 } },
          {
            id: "tracks",
            type: "line",
            source: "tracks",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": ["get", "color"], "line-width": ["case", ["get", "strong"], 3.2, 1.9], "line-opacity": ["case", ["get", "strong"], 1, 0.8] },
          },
          {
            id: "points",
            type: "circle",
            source: "points",
            paint: { "circle-color": ["get", "fill"], "circle-stroke-color": ["get", "color"], "circle-stroke-width": ["get", "rim"], "circle-radius": ["get", "r"] },
          },
          {
            id: "labels",
            type: "symbol",
            source: "labels",
            layout: {
              "text-field": ["get", "label"],
              "text-font": ["Noto Sans Regular"],
              "text-size": 11,
              "text-anchor": "left",
              "text-offset": [1.5, 0],
              "symbol-sort-key": ["case", ["get", "strong"], 0, 1],
            },
            paint: { "text-halo-width": 1.5 },
          },
        ],
      } as never,
    });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new ScaleControl({ maxWidth: 110 }), "bottom-left");
    m.addControl(new AttributionControl({ compact: true }), "bottom-right");
    m.once("style.load", () => {
      const p = addPlanes(m, () => {});
      p.scale(0);
      planes.current = p;
      set(true);
    });
    m.on("error", (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (status !== 404 && status !== 204) report(true);
    });
    m.on("click", (e) => {
      const a = planes.current?.at(e.point.x, e.point.y);
      if (a && act.current.onPlane) return act.current.onPlane(a.key);
      const { km, bearing } = distanceBearing(loc, { lat: e.lngLat.lat, lon: e.lngLat.lng }),
        rad = (bearing * Math.PI) / 180;
      act.current.onSpot?.([km * Math.sin(rad), km * Math.cos(rad)]);
    });
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(box.current!);
    return () => {
      resize.disconnect();
      planes.current = null;
      map.current = null;
      set(false);
      m.remove();
    };
    // The view is the user's once the map is open, so a new period does not move it.
  }, [loc.lat, loc.lon]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const c = dark ? tones.dark : tones.light,
      over = photo || dark;
    m.setPaintProperty("land", "background-color", c.land);
    m.setPaintProperty("water", "fill-color", c.water);
    m.setPaintProperty("wood", "fill-color", c.wood);
    m.setPaintProperty("roads", "line-color", c.road);
    m.setPaintProperty("roads", "line-opacity", photo ? 0.35 : 1);
    m.setPaintProperty("borders", "line-color", photo ? "#ffffffaa" : c.border);
    m.setLayoutProperty("photo", "visibility", photo ? "visible" : "none");
    m.setPaintProperty("photo", "raster-brightness-max", dark ? 0.62 : 0.95);
    m.setPaintProperty("rings", "line-color", over ? "#e6f0f6" : paint.sub);
    m.setPaintProperty("cellEdge", "line-color", paint.mark);
    m.setLayoutProperty("places", "text-field", name(lang));
    for (const id of ["places", "ringNames", "labels"]) {
      m.setPaintProperty(id, "text-color", photo ? "#ffffff" : c.text);
      m.setPaintProperty(id, "text-halo-color", photo ? "#0b1c2ccc" : c.halo);
    }
  }, [ready, dark, photo, lang]);

  const put = (id: string, features: Feature[]) => {
    const source = map.current?.getSource(id) as GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features });
  };
  const item = (geometry: Geometry, properties: Record<string, unknown>): Feature => ({ type: "Feature", properties, geometry });
  const at = ([x, y]: Spot) => world(loc, x, y);
  const square = (x: number, y: number) => ({
    type: "Polygon" as const,
    coordinates: [[at([x, y]), at([x + CELL, y]), at([x + CELL, y + CELL]), at([x, y + CELL]), at([x, y])]],
  });
  useEffect(() => {
    if (!ready) return;
    put("cells", [
      ...layers.squares.map((s) => item(square(s.x, s.y), { color: s.color, opacity: s.opacity * 0.85 })),
      ...(layers.cell ? [item(square(layers.cell.x, layers.cell.y), { edge: true })] : []),
    ]);
    put("areas", layers.areas.map((a) => item({ type: "Polygon", coordinates: [[...a.ring, a.ring[0]!].map(at)] }, { color: a.color })));
  }, [ready, layers.squares, layers.areas, layers.cell]);
  useEffect(() => {
    if (!ready) return;
    put("rings", rings.map((r) => item({ type: "LineString", coordinates: Array.from({ length: 73 }, (_, i) => forward(loc, i * 5, r.km)) }, {})));
    put("ringNames", rings.map((r) => item({ type: "Point", coordinates: forward(loc, 0, r.km) }, { label: r.label })));
  }, [ready, rings, loc.lat, loc.lon]);
  useEffect(() => {
    if (!ready) return;
    put("points", [
      ...layers.dots.map((d) => item({ type: "Point", coordinates: at(d.at) }, { fill: d.color, color: paint.bg, rim: 1.2, r: 5.5 })),
      ...layers.stations.map((s) => item({ type: "Point", coordinates: at(s.at) }, { fill: "#ffffff", color: s.color, rim: 3.5, r: 5.5 })),
    ]);
  }, [ready, layers.dots, layers.stations, dark]);
  useEffect(() => {
    if (!ready) return;
    const few = layers.planes.length <= 30;
    put("tracks", layers.tracks.map((v) => item({ type: "LineString", coordinates: v.points.map(at) }, { color: v.color, strong: !!v.strong })));
    planes.current?.set(
      layers.planes.map((p) => {
        const [lon, lat] = at(p.at);
        return { key: p.key, lat, lon, ft: p.ft, type: p.ground ? "ground" : "baro", heading: p.heading, site: 0 };
      }),
    );
    put(
      "labels",
      layers.planes
        .filter((p) => few || p.key === layers.chosen)
        .map((p) => item({ type: "Point", coordinates: at(p.at) }, { label: p.label, strong: p.key === layers.chosen })),
    );
    const chosen = layers.follow && layers.planes.find((p) => p.key === layers.chosen);
    if (chosen) map.current?.jumpTo({ center: at(chosen.at) });
  }, [ready, layers.planes, layers.tracks, layers.chosen, layers.follow]);

  return (
    <>
      <div ref={box} className="stageMap" dir="ltr" data-ready={ready} />
      {trouble && (
        <div className="stageNote top" role="status">
          {t(
            "Part of the map could not be loaded. Your measurements are complete.",
            "تعذّر تحميل جزء من الخريطة. قياساتك كاملة.",
            "Une partie de la carte n’a pas pu être chargée. Vos mesures sont complètes.",
          )}
        </div>
      )}
    </>
  );
}
