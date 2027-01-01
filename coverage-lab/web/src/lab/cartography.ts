import type { Map as GLMap, GeoJSONSource, ImageSource } from "maplibre-gl";
import type { FeatureCollection, Feature } from "geojson";
import { corners, empty, type Texture, type Picked } from "./atlasModel.ts";
export function setImage(
  m: GLMap,
  id: string,
  texture: Texture | undefined,
  opacity: number,
  before: string,
) {
  const current = m.getSource(id) as ImageSource | undefined;
  if (!texture) {
    if (current) {
      m.removeLayer(id);
      m.removeSource(id);
    }
    return;
  }
  const options = { url: texture.url, coordinates: corners(texture.bounds) };
  if (!current) {
    m.addSource(id, { type: "image", ...options });
    m.addLayer(
      {
        id,
        source: id,
        type: "raster",
        paint: { "raster-opacity": opacity, "raster-fade-duration": 0 },
      },
      before,
    );
  } else {
    if (current.url !== texture.url) current.updateImage(options);
    m.setPaintProperty(id, "raster-opacity", opacity);
  }
}
export function setFeatures(m: GLMap, id: string, features: Feature[]) {
  (m.getSource(id) as GeoJSONSource | undefined)?.setData({
    type: "FeatureCollection",
    features,
  });
}
export function vectorBase(m: GLMap) {
  for (const name of ["context", "structures"])
    m.addSource(name, {
      type: "geojson",
      data: empty,
      buffer: 64,
      tolerance: 0.375,
    });
  m.addLayer({
    id: "lots",
    source: "context",
    type: "fill",
    minzoom: 8,
    filter: ["==", ["geometry-type"], "Polygon"],
    paint: {
      "fill-color": [
        "match",
        ["get", "kind"],
        "park",
        "#70ad73",
        "water",
        "#5aabca",
        "industry",
        "#967f9a",
        "airport",
        "#90a9b6",
        "port",
        "#7497ad",
        "#bcb8ad",
      ],
      "fill-opacity": 0.6,
    },
  });
  m.addLayer({
    id: "edges",
    source: "context",
    type: "line",
    minzoom: 8,
    filter: ["!=", ["get", "kind"], "road"],
    paint: {
      "line-color": [
        "match",
        ["get", "kind"],
        "airport",
        "#697689",
        "water",
        "#3a91b7",
        "port",
        "#4d7b91",
        "park",
        "#739460",
        "#91768a",
      ],
      "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 15, 2.5],
      "line-opacity": 0.8,
    },
  });
  for (const outline of [true, false])
    m.addLayer({
      id: outline ? "roadEdge" : "roads",
      source: "context",
      type: "line",
      minzoom: 9,
      filter: ["==", ["get", "kind"], "road"],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": outline
          ? "#9b8569"
          : [
              "match",
              ["get", "role"],
              ["motorway", "trunk", "primary"],
              "#f3b353",
              ["secondary", "tertiary"],
              "#ffe7a6",
              "#fffbed",
            ],
        "line-width": [
          "interpolate",
          ["exponential", 1.45],
          ["zoom"],
          9,
          outline ? 0.65 : 0.42,
          13,
          outline ? 2.2 : 1.45,
          17,
          [
            "match",
            ["get", "role"],
            ["motorway", "trunk", "primary"],
            outline ? 20 : 17,
            outline ? 10 : 8,
          ],
        ],
        "line-opacity": outline ? 0.54 : 0.94,
      },
    });
  m.addLayer({
    id: "footprints",
    source: "structures",
    type: "fill",
    minzoom: 11,
    paint: {
      "fill-color": "#ad927a",
      "fill-outline-color": "#816b55",
      "fill-opacity": 0.75,
    },
  });
  m.addLayer({
    id: "houses",
    source: "structures",
    type: "fill-extrusion",
    minzoom: 11,
    paint: {
      "fill-extrusion-color": [
        "case",
        ["==", ["get", "kind"], "tower"],
        "#f09d50",
        [
          "match",
          ["get", "quality"],
          "tag",
          "#27a988",
          "levels",
          "#edb568",
          "#f4eedc",
        ],
      ],
      "fill-extrusion-height": ["get", "m"],
      "fill-extrusion-opacity": 0.98,
      "fill-extrusion-vertical-gradient": true,
    },
  });
  rayLayers(m);
}
/** Rings, sight-line arcs and radio paths. */
export function rayLayers(m: GLMap, before?: string) {
  for (const name of ["shells", "links"])
    m.addSource(name, { type: "geojson", data: empty, buffer: 64, tolerance: 0.375 });
  m.addLayer({
    id: "shells",
    source: "shells",
    type: "line",
    paint: {
      "line-color": ["get", "shade"],
      "line-width": ["case", ["==", ["get", "ring"], 2], 1.5, 4],
      "line-opacity": 0.93,
    },
  }, before);
  m.addLayer({
    id: "links",
    source: "links",
    type: "line",
    paint: {
      "line-color": "#3988f7",
      "line-width": 1.4,
      "line-opacity": 0.77,
      "line-dasharray": [3, 3],
    },
  }, before);
}
/** Recorded reception drawn over any base: flat layers go under `before`, aircraft and columns on top. */
export function overlayLayers(m: GLMap, before?: string) {
  for (const id of ["areas", "paths", "dots", "density", "cols"])
    m.addSource(id, { type: "geojson", data: empty });
  m.addLayer({
    id: "areas",
    type: "fill",
    source: "areas",
    paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 },
  }, before);
  m.addLayer({
    id: "paths",
    type: "line",
    source: "paths",
    paint: {
      "line-color": ["get", "color"],
      "line-width": 2.2,
      "line-opacity": 0.92,
    },
  }, before);
  m.addLayer({
    id: "density",
    type: "heatmap",
    source: "density",
    paint: {
      "heatmap-weight": ["get", "w"],
      "heatmap-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        3,
        8,
        8,
        32,
        11,
        70,
      ],
      "heatmap-color": [
        "interpolate",
        ["linear"],
        ["heatmap-density"],
        0,
        "transparent",
        0.17,
        "#168abc",
        0.4,
        "#18cfb8",
        0.68,
        "#f7d163",
        1,
        "#fb6a51",
      ],
    },
  }, before);
  m.addLayer({
    id: "cols",
    type: "fill-extrusion",
    source: "cols",
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["get", "m"],
      "fill-extrusion-opacity": 0.67,
    },
  });
  m.addLayer({
    id: "dots",
    type: "circle",
    source: "dots",
    paint: {
      "circle-color": ["get", "color"],
      "circle-radius": ["get", "r"],
      "circle-stroke-color": "#102338",
      "circle-stroke-width": 1.2,
    },
  });
}
export function paintBase(
  m: GLMap,
  opts: {
    sun: number;
    elev: number;
    night: boolean;
    street: boolean;
    houses: boolean;
    three: boolean;
    relief: boolean;
    shade: boolean;
    photo: boolean;
  },
) {
  const { sun, elev, night, street, houses, three, relief, shade, photo } =
    opts;
  m.setPaintProperty("sea", "background-color", night ? "#0c273d" : "#72b9d1");
  m.setPaintProperty("land", "fill-color", night ? "#274753" : "#eee4cd");
  m.setPaintProperty(
    "land",
    "fill-outline-color",
    night ? "#91abb3" : "#7faaaa",
  );
  m.setLight({
    anchor: "map",
    position: [1.45, sun, 90 - elev],
    intensity: night ? 0.32 : 0.63,
    color: night ? "#c7deff" : "#fff6e9",
  });
  if (m.getLayer("shade")) {
    m.setPaintProperty("shade", "hillshade-illumination-anchor", "map");
    m.setPaintProperty("shade", "hillshade-illumination-direction", sun);
    m.setPaintProperty("shade", "hillshade-exaggeration", photo ? 0.16 : 0.36);
    m.setLayoutProperty(
      "shade",
      "visibility",
      relief && shade ? "visible" : "none",
    );
  }
  for (const id of ["lots", "edges", "roadEdge", "roads"])
    m.setLayoutProperty(id, "visibility", street ? "visible" : "none");
  m.setLayoutProperty(
    "houses",
    "visibility",
    houses && three ? "visible" : "none",
  );
  m.setLayoutProperty(
    "footprints",
    "visibility",
    houses && !three ? "visible" : "none",
  );
}
export function inspectAt(m: GLMap, onSelect: (v: Picked) => void) {
  m.on("click", (e) => {
    if (!m.getLayer("houses")) return;
    const hits = m.queryRenderedFeatures(e.point, {
      layers: [
        "houses",
        "footprints",
        "roads",
        "lots",
        "edges",
        "dots",
        "cols",
        "areas",
      ],
    });
    const hit = hits.find((v) => v.properties?.quality) ?? hits[0],
      p = hit?.properties;
    onSelect({
      lon: e.lngLat.lng,
      lat: e.lngLat.lat,
      label: p?.txt ?? p?.name ?? p?.en ?? p?.role,
      m: p?.m,
      role: p?.role,
      kind: p?.kind,
      quality: p?.quality,
    });
  });
}
