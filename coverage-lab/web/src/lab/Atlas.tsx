import { useEffect, useMemo, useRef, useState } from "react";
import {
  Map as GLMap,
  setWorkerCount,
  setWorkerUrl,
  NavigationControl,
  FullscreenControl,
  Marker,
  addProtocol,
  removeProtocol,
  type GeoJSONSource,
} from "maplibre-gl";
import workerURL from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
setWorkerUrl(workerURL);
setWorkerCount(2);
import { feature } from "topojson-client";
import countries from "world-atlas/countries-50m.json?url";
import { get, useLab, useResource, Section, More } from "./shared.tsx";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import type { Study } from "../../../src/fleet/study.ts";
import {
  demImage,
  fieldOfView,
  forward,
  pathModel,
  world,
  type DemSet,
  type XY,
} from "./ground.ts";
import type { LatLon } from "../../../src/collector/geo.ts";
import type { Feature, Geometry, FeatureCollection } from "geojson";
import {
  arcs,
  skyline,
  ring,
  describeRay,
  fresnel,
  altitudeColor,
  airTracks,
  filterLive,
  ids as sceneIds,
  scaleColors,
  geo,
  type LayerName,
  type Picked,
  type Quality,
} from "./atlasModel.ts";
import { vectorBase, inspectAt, setFeatures } from "./cartography.ts";
import { useSurface } from "./useSurface.ts";
import AtlasGlobe from "./AtlasGlobe.tsx";
import { sample } from "./ground.ts";
import {
  Map as MapIcon,
  Satellite,
  Mountain,
  Landmark,
  Route,
  Globe2,
  Layers3,
  Scan,
  SlidersHorizontal,
  Sun,
  Moon,
  Focus,
} from "lucide-react";
import "./atlas.css";
const menuIcons = [
  MapIcon,
  Satellite,
  Layers3,
  Route,
  Mountain,
  Landmark,
  Scan,
  Globe2,
];
const palette = [
  "#15e6c4",
  "#ffb541",
  "#5cb7ff",
  "#ef82b2",
  "#bf9afe",
  "#a8db72",
];
const color = (i: number) => palette[i % palette.length]!;
function fc(features: Feature[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}
function shape(
  geometry: Geometry,
  properties: Record<string, string | number> = {},
): Feature {
  return { type: "Feature", geometry, properties };
}
const line = (a: XY[], c: string) =>
  shape({ type: "LineString", coordinates: a }, { color: c });
const point = (xy: XY, c: string, txt: string, r = 4) =>
  shape({ type: "Point", coordinates: xy }, { color: c, txt, r });
const flat = (o: LatLon) => [o.lon, o.lat] as XY;
type SceneData = {
  areas: Feature[];
  paths: Feature[];
  dots: Feature[];
  density: Feature[];
  cols: Feature[];
};
let seq = 0;
function surface(
  el: HTMLDivElement,
  origin: LatLon,
  relief: DemSet | null,
  pitch: number,
  onLoad: () => void,
  onError: () => void,
) {
  const name = "relief" + ++seq;
  if (relief)
    addProtocol(name, async ({ url }) => {
      const [z, x, y] = url
        .slice(name.length + 3)
        .split("/")
        .map(Number);
      return demImage(relief, z!, x!, y!);
    });
  const map = new GLMap({
    container: el,
    attributionControl: false,
    center: flat(origin),
    zoom: relief ? 11.05 : 5.8,
    maxZoom: 19,
    maxPitch: 72,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25),
    fadeDuration: 0,
    pitch,
    bearing: 163,
    canvasContextAttributes: { antialias: false, preserveDrawingBuffer: false },
    renderWorldCopies: false,
    style: {
      version: 8,
      sources: {},
      layers: [
        {
          id: "sea",
          type: "background",
          paint: { "background-color": "#0e2b44" },
        },
      ],
    },
  });
  const busy = () => (el.dataset.ready = "0");
  busy();
  map.on("movestart", busy);
  map.on("idle", () => {
    if (map.getLayer("areas")) el.dataset.ready = "1";
  });
  const obs = new ResizeObserver(() => map.resize());
  obs.observe(el);
  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(
    new FullscreenControl({ container: el.parentElement! }),
    "top-right",
  );
  let dead = false;
  const ctrl = new AbortController();
  map.once("load", async () => {
    try {
      const response = await fetch(countries, { signal: ctrl.signal });
      if (!response.ok) throw Error("map");
      const topo = await response.json();
      if (dead) return;
      const land = feature(
        topo,
        topo.objects.countries,
      ) as unknown as FeatureCollection;
      map.addSource("land", { type: "geojson", data: land, generateId: true });
      map.addLayer({
        id: "land",
        type: "fill",
        source: "land",
        paint: { "fill-color": "#244854", "fill-outline-color": "#82a5b3" },
      });
      if (relief) {
        const g = relief.grids[0]!,
          d = (g.n - 1) / g.scale;
        for (const id of ["dem", "hills"])
          map.addSource(id, {
            type: "raster-dem",
            encoding: "terrarium",
            tiles: [name + "://{z}/{x}/{y}"],
            tileSize: 256,
            minzoom: 4,
            maxzoom: 12,
            bounds: [g.left, g.top - d, g.left + d, g.top],
          });
        map.addLayer({
          id: "shade",
          type: "hillshade",
          source: "hills",
          paint: {
            "hillshade-exaggeration": 0.36,
            "hillshade-highlight-color": "#eeebbe",
            "hillshade-shadow-color": "#071522",
            "hillshade-accent-color": "#486567",
          },
        });
      }
      vectorBase(map);
      for (const id of ["areas", "paths", "dots", "density", "cols"])
        map.addSource(id, { type: "geojson", data: fc([]) });
      map.addLayer({
        id: "areas",
        type: "fill",
        source: "areas",
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 },
      });
      map.addLayer({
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
      });
      map.addLayer({
        id: "cols",
        type: "fill-extrusion",
        source: "cols",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "m"],
          "fill-extrusion-opacity": 0.67,
        },
      });
      map.addLayer({
        id: "paths",
        type: "line",
        source: "paths",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.2,
          "line-opacity": 0.92,
        },
      });
      map.addLayer({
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
      onLoad();
    } catch {
      if (!dead) onError();
    }
  });
  return {
    map,
    dispose: () => {
      dead = true;
      ctrl.abort();
      obs.disconnect();
      map.remove();
      if (relief) removeProtocol(name);
    },
  };
}
export default function Atlas() {
  const { t, mask } = useLab();
  if (mask)
    return (
      <div className="panel">
        {t(
          "Privacy is on. Use the relative map to avoid exposing station locations.",
          "الخصوصية مفعّلة. استخدم الخريطة النسبية لحجب مواقع المحطات.",
          "Confidentialité active. Utilisez la carte relative pour masquer les sites.",
        )}{" "}
        <More page="map" />
      </div>
    );
  return <SceneRoot />;
}
function SceneRoot() {
  const { station } = useLab();
  return <Scene key={station.id} />;
}
function Scene() {
  const { station, list, t, hidePlanes, dist, time, n } = useLab();
  const [period, setPeriod] = useState(60),
    [offset, back] = useState(0),
    [layer, mode] = useState(7),
    [opacity, fade] = useState(0.76),
    [three, tilt] = useState(true),
    [angle, pitch] = useState(52),
    [vertical, exaggerate] = useState(2),
    [bearing, rotate] = useState(163);
  const [base, chooseBase] = useState<LayerName>("terrain"),
    [nearby, near] = useState(5),
    [quality, setQuality] = useState<Quality>(1),
    [light, illuminate] = useState(310),
    [solar, elevation] = useState(27),
    [night, dark] = useState(false),
    [shadows, shade] = useState(true),
    [contour, curve] = useState(false),
    [houses, build] = useState(false),
    [roads, streets] = useState(false),
    [imagery, photo] = useState(false),
    [picked, pick] = useState<Picked | null>(null),
    [focus, aim] = useState<LatLon | null>(null),
    [around, zone] = useState(false),
    [links, connect] = useState(true),
    [fres, showFres] = useState(true),
    [settings, options] = useState(false),
    [coverage, cover] = useState(false),
    [findCluster, find] = useState(false);
  const globe = base === "globe";
  const labels = [
    t("Street", "الشوارع", "Rues"),
    t("Satellite", "القمر الصناعي", "Satellite"),
    t("Hybrid", "هجين", "Hybride"),
    t("Topographic", "طبوغرافية", "Topographie"),
    t("3D terrain", "تضاريس 3D", "Relief 3D"),
    t("3D buildings", "مبانٍ 3D", "Bâtiments 3D"),
    t("Coverage", "التغطية", "Couverture"),
    "Cesium 3D",
  ];
  const [more, choose] = useState<string[]>([]),
    [level, band] = useState(0),
    [compare, past] = useState(false),
    [paths, toggle] = useState(false),
    [air, aircraft] = useState(true),
    [relief, showDem] = useState(true),
    [showRay, ray] = useState(false);
  const [agl, height] = useState<number | null>(null),
    [plus, raise] = useState(5),
    [ft, target] = useState(5000),
    [az, turn] = useState(180),
    [km, range] = useState(80),
    [k, refract] = useState(4 / 3);
  const [stamp, change] = useState(() => Math.floor(Date.now() / 1000));
  const sites = [
    station,
    ...list.stations.filter(
      (x) =>
        more.includes(x.id) && x.id !== station.id && x.demo === station.demo,
    ),
  ];
  const ids = sites.map((x) => x.id).join(","),
    hide = hidePlanes || !list.showAircraft;
  const key = ids + hide;
  const info = useResource(
    key,
    (s) =>
      Promise.all(
        sites.map((x) =>
          get<FieldInfo>(
            "/api/fleet/field?id=" +
              encodeURIComponent(x.id) +
              (hide ? "&hide" : ""),
            s,
          ),
        ),
      ),
    5000,
  );
  const mainSite = useResource("primary/" + station.id, (s) =>
    get<FieldInfo>(
      "/api/fleet/field?id=" + encodeURIComponent(station.id) + "&hide",
      s,
    ),
  );
  const site = info.data?.[0] ?? mainSite.data,
    origin = site?.loc,
    readyDem = !!site?.grids.length;
  const dem = useResource(readyDem ? station.id : "", async (signal) => {
    const r = await fetch(
      "/api/fleet/dem?id=" + encodeURIComponent(station.id),
      { signal, cache: "no-store" },
    );
    if (!r.ok) throw Error("dem");
    return { data: new Int16Array(await r.arrayBuffer()), grids: site!.grids };
  });
  const terrain = dem.data;
  const [lower, upper] = [
    [-2000, 100000],
    [-2000, 5000],
    [5000, 10000],
    [10000, 20000],
    [20000, 30000],
    [30000, 100000],
  ][level]!;
  const end = stamp - offset * 3600,
    begin = end - period * 60;
  const query =
    "/api/fleet/study?ids=" +
    encodeURIComponent(ids) +
    "&step=10&direct&low=" +
    lower +
    "&high=" +
    upper +
    (layer === 5 && sites.length > 1 ? "&ref&max=350" : "");
  const studies = query + "&from=" + begin + "&to=" + end;
  const primary = useResource(studies, (s) => get<Study>(studies, s));
  const prior = useResource(compare ? studies + "prev" : "", (s) =>
    get<Study>(query + "&from=" + (begin - period * 60) + "&to=" + begin, s),
  );
  const trailKey =
    paths && !hide
      ? query + "&replay&from=" + Math.max(begin, end - 900) + "&to=" + end
      : "";
  const tracks = useResource(trailKey, (s) => get<Study>(trailKey, s));
  const o = useMemo(() => origin, [origin?.lat, origin?.lon]);
  const h = agl ?? site?.height ?? null;
  const profile = useMemo(
    () =>
      terrain && o && h != null
        ? pathModel(terrain, o, h, az, km, ft, k)
        : null,
    [o, terrain, h, az, km, ft, k],
  );
  const alt = useMemo(
    () =>
      terrain && o && h != null
        ? pathModel(terrain, o, h + plus, az, km, ft, k)
        : null,
    [o, terrain, h, plus, az, km, ft, k],
  );
  const visibility = useMemo(
    () =>
      terrain && o && h != null ? fieldOfView(terrain, o, h, km, ft, k, 5) : [],
    [o, terrain, h, km, ft, k],
  );
  const changed = useMemo(
    () =>
      terrain && o && h != null && showRay
        ? fieldOfView(terrain, o, h + plus, km, ft, k, 5)
        : [],
    [terrain, o, h, plus, showRay, km, ft, k],
  );
  const obstacles = useMemo(
    () =>
      terrain && o && h != null && around
        ? skyline(terrain, o, h, plus, nearby, k)
        : [],
    [terrain, o, h, plus, nearby, k, around],
  );
  const reading = useMemo(
    () =>
      terrain && o && picked && h != null
        ? describeRay(terrain, o, h, picked, k)
        : null,
    [terrain, o, h, picked, k],
  );
  const margin = useMemo(
    () =>
      profile && profile.complete
        ? Math.min(
            ...profile.points.map(
              (v) => v.line - v.top! - 0.6 * fresnel(v.x, km)!,
            ),
          )
        : null,
    [km, profile],
  );
  const container = useRef<HTMLDivElement>(null),
    ref = useRef<GLMap | null>(null);
  const [loaded, state] = useState(false),
    [failed, fail] = useState(false);
  const [zoom, magnify] = useState(6.2);
  const grid = relief ? terrain : null;
  const m = loaded ? ref.current : null;
  const local = useSurface(
    station.id,
    site,
    o,
    grid,
    base,
    m,
    zoom,
    three,
    light,
    solar,
    night,
    shadows,
    contour,
    roads,
    houses,
    quality,
    focus,
    imagery,
  );
  const live = useMemo(
    () =>
      filterLive(
        info.error ? null : info.data,
        air && !hide && !offset,
        level,
        lower!,
        upper!,
      ),
    [info.data, info.error, air, hide, offset, level],
  );
  const trajectories = useMemo(
    () => (o && !hide && paths ? airTracks(tracks.data, o) : []),
    [o, hide, paths, tracks.data],
  );
  const pins3d = useMemo(
    () =>
      (info.data ?? []).flatMap((s, i) =>
        s.loc
          ? [
              {
                loc: s.loc,
                name: sites[i]!.name,
                slot: i,
                color: color(i),
                h: i === 0 ? (h ?? 0) : (s.height ?? 0),
              },
            ]
          : [],
      ),
    [ids, h, !!info.data, info.data?.length],
  );
  const comp = useMemo(
    () =>
      showRay && profile && alt
        ? {
            base: profile.start,
            raised: alt.start,
            xy: profile.points.at(-1)!.xy,
            target: ft * 0.3048,
          }
        : undefined,
    [showRay, profile, alt, ft],
  );
  useEffect(() => {
    if (!container.current || !o) return;
    state(false);
    fail(false);
    try {
      const start = performance.now();
      const scene = surface(
        container.current,
        o,
        terrain,
        three ? angle : 0,
        () => {
          state(true);
          scene.map.once("idle", () => {
            if (!list.locked)
              void fetch(
                "/api/fleet/storage?id=" + encodeURIComponent(station.id),
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ map: performance.now() - start }),
                },
              ).catch(() => {});
          });
        },
        () => fail(true),
      );
      ref.current = scene.map;
      inspectAt(scene.map, pick);
      scene.map.on("load", () => magnify(scene.map.getZoom()));
      scene.map.on("moveend", () => {
        magnify(scene.map.getZoom());
        const c = scene.map.getCenter();
        aim({ lat: c.lat, lon: c.lng });
        rotate(scene.map.getBearing());
        if (scene.map.getPitch() > 0) {
          pitch(scene.map.getPitch());
          tilt(true);
        }
      });
      return () => {
        ref.current = null;
        scene.dispose();
      };
    } catch {
      fail(true);
    }
  }, [o, terrain]);
  useEffect(() => {
    const m = ref.current;
    if (!loaded || !m || !m.getLayer("areas")) return;
    if (m.getSource("dem"))
      m.setTerrain(
        three && grid && !globe
          ? { source: "dem", exaggeration: vertical }
          : null,
      );
  }, [loaded, three, vertical, grid, globe]);
  useEffect(() => {
    const m = ref.current;
    if (
      loaded &&
      m &&
      (Math.abs(m.getPitch() - (three ? angle : 0)) > 0.1 ||
        Math.abs(m.getBearing() - bearing) > 0.1)
    )
      m.jumpTo({ pitch: three ? angle : 0, bearing });
  }, [loaded, three, angle, bearing]);
  useEffect(() => {
    const m = ref.current;
    if (!loaded || !m || !info.data || globe) return;
    const pins = info.data.flatMap((s, i) => {
      if (!s.loc) return [];
      const el = document.createElement("div");
      el.className = "sitePin";
      const mark = document.createElement("i");
      mark.style.background = color(i);
      el.append(mark, document.createTextNode(sites[i]!.name));
      return [
        new Marker({ element: el, anchor: "bottom", offset: [0, -8] })
          .setLngLat(flat(s.loc))
          .addTo(m),
      ];
    });
    return () => pins.forEach((p) => p.remove());
  }, [!!info.data, ids, loaded, globe]);

  const scenes = useMemo(() => {
    const data: SceneData = {
      areas: [],
      paths: [],
      dots: [],
      density: [],
      cols: [],
    };
    if (!o) return data;
    const { areas, dots, cols, density } = data;
    let mx = 1;
    for (const s of primary.data?.sites ?? [])
      for (const cell of s.tiles) mx = Math.max(mx, cell.n);
    for (const [i, s] of (primary.data?.sites ?? []).entries()) {
      if (layer === 5 || layer === 6 || layer === 7) continue;
      const previous = prior.data?.sites[i];
      for (const cell of s.tiles) {
        if (
          ((layer === 3 || layer === 4) && sites.length < 2) ||
          (layer === 3 && cell.shared) ||
          (layer === 4 && !cell.shared) ||
          (layer === 2 && cell.rssi == null) ||
          (layer === 1 && cell.alt == null)
        )
          continue;
        const { x, y } = cell;
        const grid = [
          world(o, x, y),
          world(o, x + 10, y),
          world(o, x + 10, y + 10),
          world(o, x, y + 10),
          world(o, x, y),
        ];
        const value = layer === 1 ? cell.alt : layer === 2 ? cell.rssi : cell.n;
        const ramp =
          layer === 1
            ? Math.max(0, Math.min(1, value! / 42000))
            : Math.max(0, Math.min(1, (value! + 40) / 35));
        const tint =
          layer === 0 || layer >= 3
            ? color(i)
            : [
                "#486cde",
                "#3393e4",
                "#15d2c8",
                "#a5e999",
                "#ffd05e",
                "#ff805f",
              ][Math.floor(ramp * 5)]!;
        const txt =
          sites[i]?.name +
          " · " +
          (layer === 1
            ? n(cell.alt) + " ft"
            : layer === 2
              ? n(cell.rssi, 1) + " dBFS"
              : "n = " + n(cell.n));
        if (layer === 0 && !compare)
          density.push(
            shape(
              { type: "Point", coordinates: world(o, x + 5, y + 5) },
              { w: Math.log1p(cell.n) / Math.log1p(mx) },
            ),
          );
        else if (three && layer === 1)
          cols.push(
            shape(
              { type: "Polygon", coordinates: [grid] },
              { color: tint, txt, m: Math.max(0, cell.alt! * 0.3048) },
            ),
          );
        else
          areas.push(
            shape(
              { type: "Polygon", coordinates: [grid] },
              { color: tint, txt },
            ),
          );
      }
      if (previous)
        for (const c of previous.tiles) {
          const { x, y } = c;
          data.paths.push(
            line(
              [
                world(o, x, y),
                world(o, x + 10, y),
                world(o, x + 10, y + 10),
                world(o, x, y + 10),
                world(o, x, y),
              ],
              "#ffe4a0",
            ),
          );
        }
    }
    if (layer === 5)
      for (const [id, v] of Object.entries(
        primary.data?.sites[0]?.cells ?? {},
      )) {
        if (v.ref.rate == null) continue;
        const d = (+id % 12) * 50,
          b = Math.floor(+id / 12) * 10;
        areas.push(
          shape(
            {
              type: "Polygon",
              coordinates: [
                [
                  forward(o, b, d),
                  forward(o, b, d + 50),
                  forward(o, b + 10, d + 50),
                  forward(o, b + 10, d),
                  forward(o, b, d),
                ],
              ],
            },
            {
              color: v.ref.rate < 50 ? "#fc765a" : "#36dfb9",
              txt: n(v.ref.rate, 1) + "% · n=" + v.ref.total,
            },
          ),
        );
      }
    if (layer === 6)
      for (const e of primary.data?.handovers ?? [])
        dots.push(
          point(
            world(o, e.x, e.y),
            "#faac4b",
            sites[e.from]?.name +
              " → " +
              sites[e.to]?.name +
              " · " +
              time(e.t, "clock"),
            7,
          ),
        );
    if (paths && !hide && base !== "coverage")
      for (const a of trajectories)
        data.paths.push(
          line(
            a.positions.map((p) => [p[0]!, p[1]!] as XY),
            altitudeColor(a.ft),
          ),
        );
    if (paths && !hide && base === "coverage")
      for (const [i, s] of (tracks.data?.sites ?? []).entries()) {
        const groups = new Map<
          string,
          { points: XY[]; last: number; gap: number }
        >();
        const endPath = (a: XY[]) => {
          if (a.length > 1) data.paths.push(line(a, color(i)));
        };
        for (const p of s.trail) {
          const a = groups.get(p.id);
          if (a && a.gap === p.gap && p.t - a.last <= 5) {
            a.points.push(world(o, p.x, p.y));
            a.last = p.t;
          } else {
            if (a) endPath(a.points);
            groups.set(p.id, {
              points: [world(o, p.x, p.y)],
              last: p.t,
              gap: p.gap,
            });
          }
        }
        for (const a of groups.values()) endPath(a.points);
      }
    return data;
  }, [
    primary.data,
    prior.data,
    base,
    trajectories,
    tracks.data,
    layer,
    paths,
    compare,
    o,
    three,
    hide,
  ]);
  const visibleDots = useMemo(() => {
    const dots: Feature[] = [...scenes.dots];
    if (!o) return dots;
    for (const [i, x] of (info.data ?? []).entries()) {
      if (x.loc) dots.push(point(flat(x.loc), color(i), sites[i]!.name, 6));
      if (air && !info.error && !hide && offset === 0 && !globe)
        for (const p of x.live)
          if (!level || (p.ft != null && p.ft >= lower! && p.ft < upper!))
            dots.push(
              point(
                [p.lon, p.lat],
                altitudeColor(p.ft),
                sites[i]!.name + " · " + n(p.ft) + " ft · " + p.type,
                5,
              ),
            );
    }
    if (profile && showRay && km > 10) {
      for (const v of visibility)
        if (v.complete)
          dots.push(
            point(
              forward(o, v.bearing, km),
              v.obstruction == null ? "#a1ed77" : "#ff865b",
              v.bearing + "° · " + n(v.required) + " ft",
              4,
            ),
          );
    }
    return dots;
  }, [
    air,
    info.error,
    globe,
    info.data,
    o,
    showRay,
    profile,
    visibility,
    scenes,
    hide,
    offset,
    level,
    km,
  ]);
  useEffect(() => {
    const m = ref.current;
    if (!loaded || !m || globe || !m.getLayer("dots")) return;
    (m.getSource("dots") as GeoJSONSource)?.setData(
      fc(visibleDots.filter((x) => x.geometry.type === "Point")),
    );
  }, [loaded, visibleDots]);
  useEffect(() => {
    const m = ref.current;
    if (!loaded || !m || !m.getLayer("areas")) return;
    if (container.current) container.current.dataset.ready = "0";
    for (const [id, v] of Object.entries(scenes))
      if (id !== "dots")
        (m.getSource(id) as GeoJSONSource)?.setData(
          fc(
            id === "paths" && profile && showRay && o
              ? [
                  ...v,
                  line(
                    [flat(o), profile.points.at(-1)!.xy],
                    profile.obstruction !== null
                      ? "#ff865b"
                      : profile.complete
                        ? "#a1ed77"
                        : "#bdbcc6",
                  ),
                ]
              : v,
          ),
        );
    m.setPaintProperty("areas", "fill-opacity", opacity);
    m.setPaintProperty("density", "heatmap-opacity", opacity);
    m.setPaintProperty("cols", "fill-extrusion-opacity", opacity);
  }, [scenes, opacity, loaded, profile, showRay, o]);
  const volumes = useMemo(() => [...scenes.cols, ...scenes.areas], [scenes]);
  useEffect(() => {
    if (!m?.getLayer("shells") || !o) return;
    setFeatures(m, "shells", [
      ...(around ? [ring(o, nearby)] : []),
      ...(showRay && changed.length
        ? arcs(o, visibility, changed, km, ft)
        : []),
    ]);
  }, [m, o, around, nearby, showRay, visibility, changed, km, ft]);
  useEffect(() => {
    if (!m?.getLayer("links")) return;
    setFeatures(
      m,
      "links",
      links && base === "coverage"
        ? live.flatMap((p) => {
            const loc = info.data?.[p.site]?.loc;
            return loc
              ? [line([flat(loc), [p.lon, p.lat]], color(p.site))]
              : [];
          })
        : [],
    );
  }, [m, links, base, live]);
  const layers = [
    t("Heatmap", "كثافة المواضع", "Densité"),
    t("Altitude", "الارتفاع", "Altitude"),
    "RSSI",
    t("Exclusive cells", "خلايا منفردة", "Exclusivité"),
    t("Shared cells", "خلايا مشتركة", "Chevauchement"),
    t("Reference detection", "نسبة الرصد", "Détection"),
    t("Handover", "انتقال التتبع", "Relais"),
    t("Terrain only", "التضاريس فقط", "Relief seul"),
    t("Station colours", "ألوان المحطات", "Par station"),
  ];
  const number = (
    label: string,
    val: number,
    update: (x: number) => void,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => update(Math.max(min, Math.min(max, +e.target.value)))}
      />
    </label>
  );
  const control = (
    name: string,
    selected: boolean,
    action: (x: boolean) => void,
  ) => (
    <label>
      <input
        type="checkbox"
        checked={selected}
        onChange={(e) => action(e.target.checked)}
      />
      {name}
    </label>
  );
  const status = (p: typeof profile) =>
    !p
      ? "—"
      : p.obstruction != null
        ? dist(p.obstruction, 2)
        : p.complete
          ? t("Clear at sample spacing", "سالِك وفق العيّنات", "Dégagé")
          : t("Incomplete", "غير مكتمل", "Incomplet");
  const max = profile
    ? Math.max(
        profile.peak + (km * km) / (8 * k * 6.371),
        profile.start + plus,
        ft * 0.3048,
        100,
      )
    : 100;
  const px = (x: number) => 20 + (x / km) * 860,
    py = (y: number) => 204 - (184 * y) / max;
  const home = () => {
    if (o)
      ref.current?.jumpTo({
        center: flat(o),
        zoom: 5.8,
        bearing: 0,
        pitch: three ? angle : 0,
      });
  };
  const goLocal = (r: number) => {
    near(r);
    zone(true);
    ray(true);
    range(r);
    pick(null);
    if (o)
      m?.jumpTo({
        center: flat(o),
        zoom: 14.87 - Math.log2(r * 2),
        pitch: three ? angle : 0,
      });
    aim(o ?? null);
  };
  const flyDistrict = () => {
    if (!local.district || !m || !o) return;
    aim(geo(local.district));
    pitch(63);
    rotate(-32);
    tilt(true);
    m.jumpTo({ center: local.district, zoom: 16.65, pitch: 63, bearing: -32 });
    find(false);
  };
  useEffect(() => {
    if (findCluster && local.district && m) flyDistrict();
  }, [findCluster, local.district, m]);
  const selectScene = (s: LayerName) => {
    const aerial = ["satellite", "hybrid"].includes(s),
      localMap = ["street", "buildings", "hybrid"].includes(s);
    const airspace = s === "globe" || s === "coverage",
      inclined = s === "buildings" || s === "terrain" || s === "globe";
    chooseBase(s);
    tilt(inclined);
    mode(s === "coverage" ? 0 : 7);
    toggle(airspace);
    connect(airspace);
    ray(false);
    zone(false);
    pick(null);
    build(localMap || s === "globe");
    streets(localMap);
    photo(aerial || (s === "globe" && !!site?.atlas?.imagery));
    curve(s === "topo");
    showDem(true);
    pitch(s === "buildings" ? 63 : 52);
    rotate(s === "terrain" ? 163 : 0);
    find(s === "buildings" && !!site?.atlas?.vectors);
    aim(o ?? null);
    if (m && o)
      m.jumpTo({
        center: flat(o),
        zoom:
          s === "coverage"
            ? 5.8
            : s === "topo" || s === "terrain"
              ? 11.05
              : localMap
                ? 13.5
                : 11.75,
        pitch: inclined ? 52 : 0,
        bearing: s === "terrain" ? 163 : 0,
      });
  };
  const visitPoint = () => {
    if (!reading || reading.km < 0.03 || reading.km > 130) return;
    turn(reading.bearing);
    range(reading.km);
    ray(true);
  };
  const nearbyStats = site?.atlas?.vectors?.counts?.[Math.round(nearby * 1000)];
  const tagged = nearbyStats?.["building-tag"] ?? 0,
    est = nearbyStats?.["building-levels"] ?? 0,
    unknown = nearbyStats?.["building-unknown"] ?? 0;
  const tower =
    (nearbyStats?.["tower-unknown"] ?? 0) +
    (nearbyStats?.["tower-levels"] ?? 0) +
    (nearbyStats?.["tower-tag"] ?? 0);
  const controls = t(
    "Layers & lighting",
    "الطبقات والإضاءة",
    "Calques et lumière",
  );
  const slider = (
    name: string,
    val: number,
    update: (n: number) => void,
    min: number,
    max: number,
    step = 1,
    suffix = "°",
  ) => (
    <label>
      {name}
      <input
        dir="ltr"
        aria-label={name}
        type="range"
        value={val}
        min={min}
        max={max}
        step={step}
        onChange={(e) => update(+e.target.value)}
      />
      <bdi>
        {n(val, step < 1 ? 2 : 0)}
        {suffix}
      </bdi>
    </label>
  );
  const qualityLabels = [
    t("Low", "منخفضة", "Basse"),
    t("Medium", "متوسطة", "Moyenne"),
    t("High", "عالية", "Haute"),
    t("Ultra", "فائقة", "Ultra"),
  ];
  return (
    <div
      className={"atlasUi" + (night ? " atlasNight" : "")}
      style={{ display: "grid", gap: 16, minWidth: 0 }}
    >
      <div className="panel atlasMain">
        <div className="sceneTabs">
          {sceneIds.map((s, i) => {
            const Icon = menuIcons[i]!;
            return (
              <button
                key={s}
                data-scene={s}
                aria-pressed={base === s}
                onClick={() => selectScene(s)}
              >
                <Icon size={17} />
                {labels[i]}
              </button>
            );
          })}
        </div>
        <div className="sceneTools">
          <button
            data-tool="options"
            aria-expanded={settings}
            onClick={() => options(!settings)}
          >
            <SlidersHorizontal size={15} />
            {controls}
          </button>
          <button onClick={() => dark(!night)} data-tool="night">
            {night ? <Sun size={16} /> : <Moon size={16} />}
            {night ? t("Day", "نهار", "Jour") : t("Night", "ليل", "Nuit")}
          </button>
          <select
            aria-label={t("Quality", "الجودة", "Qualité")}
            value={quality}
            data-tool="quality"
            onChange={(e) => setQuality(+e.target.value as Quality)}
          >
            {qualityLabels.map((x, i) => (
              <option key={x} value={i}>
                {x}
              </option>
            ))}
          </select>
          <span className="toolSpacer" />
          <span>{t("Around antenna", "حول الهوائي", "Autour du site")}</span>
          <div className="ranges" dir="ltr">
            {[0.5, 1, 5, 10].map((d) => (
              <button
                key={d}
                data-range={d}
                aria-pressed={around && nearby === d}
                onClick={() => {
                  goLocal(d);
                  build(true);
                  streets(true);
                }}
              >
                {d < 1 ? "500 m" : d + " km"}
              </button>
            ))}
          </div>
          <button
            data-tool="center"
            title={t("Station", "المحطة", "Station")}
            onClick={() => {
              if (o) {
                aim(o);
                m?.jumpTo({
                  center: flat(o),
                  zoom:
                    base === "coverage" ? 5.8 : base === "terrain" ? 10.8 : 14,
                });
              }
            }}
          >
            <Focus size={16} />
          </button>
        </div>
        {settings && (
          <div className="surfaceOptions">
            {control(
              t("Local imagery", "صور فضائية", "Imagerie"),
              imagery,
              photo,
            )}
            {control(t("Buildings", "المباني", "Bâtiments"), houses, build)}
            {!globe &&
              control(
                t("Roads & land use", "الطرق والمرافق", "Routes et zones"),
                roads,
                streets,
              )}
            {control(
              t(
                "Contours · 20 / 100 m",
                "خطوط كنتور 20 / 100 م",
                "Courbes 20 / 100 m",
              ),
              contour,
              curve,
            )}
            {control(t("Shadows", "الظلال", "Ombres"), shadows, shade)}
            {control(
              t("Radio paths", "مسارات الاتصال", "Liaisons"),
              links,
              connect,
            )}
            {slider(
              t("Sun azimuth", "سمت الشمس", "Azimut solaire"),
              light,
              illuminate,
              0,
              359,
            )}
            {slider(
              t("Sun elevation", "ارتفاع الشمس", "Hauteur solaire"),
              solar,
              elevation,
              5,
              85,
            )}
            <p>
              {t(
                "Local layers only. Online 3D coverage varies by region. Optional Google and ion access requires CL_ATLAS_REMOTE=1 and a session key.",
                "الطبقات محلية. تختلف التغطية ثلاثية الأبعاد عبر الإنترنت بحسب المنطقة. يتطلب Google وion تفعيل CL_ATLAS_REMOTE=1 ومفتاح جلسة.",
                "Calques locaux. La couverture 3D en ligne varie selon la région. Google et ion nécessitent CL_ATLAS_REMOTE=1 et une clé.",
              )}
            </p>
          </div>
        )}
        <div className="atlasExtras">
          <button
            data-tool="history"
            aria-expanded={coverage}
            onClick={() => cover(!coverage)}
          >
            {t(
              "Reception layers & period",
              "طبقات الرصد والمدة",
              "Réception et période",
            )}{" "}
            · {layers[layer]}
          </button>
          {list.stations
            .filter((s) => s.id !== station.id && s.demo === station.demo)
            .map((s) => (
              <span key={s.id}>
                {control(s.name, more.includes(s.id), (x) =>
                  choose(
                    x ? [...more, s.id] : more.filter((id) => id !== s.id),
                  ),
                )}
              </span>
            ))}
          {readyDem &&
            control(t("Sight line", "خط النظر", "Visée"), showRay, ray)}
          {readyDem &&
            control(t("Relief", "التضاريس", "Relief"), relief, showDem)}
          {three &&
            grid &&
            slider(
              t("Terrain", "التضاريس ×", "Relief"),
              vertical,
              exaggerate,
              1,
              4,
              0.25,
              "×",
            )}
          {!globe && (
            <button onClick={() => tilt(!three)}>{three ? "2D" : "3D"}</button>
          )}
        </div>
        <div className="analysisFilters" hidden={!coverage}>
          <div className="inline wrap">
            <select
              aria-label={t("Layer", "الطبقة", "Couche")}
              value={layer}
              onChange={(e) => mode(+e.target.value)}
            >
              {layers.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label={t("History", "المدة", "Durée")}
              value={period}
              onChange={(e) => setPeriod(+e.target.value)}
            >
              {[15, 30, 60, 180, 360, 1440].map((x) => (
                <option key={x} value={x}>
                  {x < 60 ? x + " min" : x / 60 + " h"}
                </option>
              ))}
            </select>
            <select
              aria-label={t("Altitude", "الارتفاع", "Altitude")}
              value={level}
              onChange={(e) => band(+e.target.value)}
            >
              {[
                t("All heights", "كل الارتفاعات", "Toutes altitudes"),
                "< 5k ft",
                "5–10k ft",
                "10–20k ft",
                "20–30k ft",
                "≥ 30k ft",
              ].map((x, i) => (
                <option value={i} key={x}>
                  {x}
                </option>
              ))}
            </select>
            {number(
              t("Hours ago", "قبل ساعات", "Décalage h"),
              offset,
              back,
              0,
              744,
            )}
            <button onClick={() => change(Math.floor(Date.now() / 1000))}>
              {t("Refresh", "تحديث", "Actualiser")}
            </button>

            <button onClick={home}>
              {t("Recenter", "توسيط", "Recentrer")}
            </button>
          </div>
          <div className="inline wrap">
            {!hide &&
              offset === 0 &&
              control(
                t("Live aircraft", "طائرات حية", "Avions en direct"),
                air,
                aircraft,
              )}
            {!hide &&
              control(
                t(
                  "Tracks · last 15 min",
                  "مسارات آخر 15 د",
                  "Trajets · 15 min",
                ),
                paths,
                toggle,
              )}
            {layer !== 5 &&
              layer !== 6 &&
              layer !== 7 &&
              control(
                t(
                  "Previous period · outlines",
                  "حدود الفترة السابقة",
                  "Période précédente",
                ),
                compare,
                past,
              )}
          </div>
          <div className="inline wrap">
            <small>
              {time(begin, "both")} – {time(end, "both")} · Z{n(zoom, 1)}
            </small>
          </div>
        </div>
        {settings && (
          <div className="sceneAngles">
            {slider(
              t("Rotation", "الدوران", "Rotation"),
              bearing,
              rotate,
              -180,
              180,
            )}
            {three &&
              slider(t("Tilt", "الميل", "Inclinaison"), angle, pitch, 5, 72)}
            {slider(
              t("Opacity", "الشفافية", "Opacité"),
              opacity,
              fade,
              0.05,
              1,
              0.05,
              "",
            )}
          </div>
        )}
        {imagery && !site?.atlas?.imagery && (
          <div className="hint">
            {t(
              "Local satellite scene unavailable",
              "لا توجد صورة فضائية محلية",
              "Image locale indisponible",
            )}
          </div>
        )}
        {local.error && (
          <p className="notice">
            {t(
              "Some local layers could not be read.",
              "تعذّر عرض بعض الطبقات المحلية.",
              "Calques indisponibles.",
            )}
          </p>
        )}
        <div
          className="fieldScene"
          data-painted={local.painted ? "yes" : "no"}
          data-buildings={local.structures.length}
          data-air={live.length}
          data-tracks={trajectories.length}
        >
          <div
            className="sceneMap"
            style={{ visibility: globe ? "hidden" : "visible" }}
            ref={container}
          />
          {globe && o && (
            <AtlasGlobe
              o={o}
              sites={pins3d}
              tracks={trajectories}
              live={live}
              terrain={grid}
              quality={quality}
              links={links}
              night={night}
              map={local.pictures}
              exag={vertical}
              opacity={opacity}
              structures={local.structures}
              districtStructures={local.districtStructures}
              angle={angle}
              heading={bearing}
              range={nearby}
              coverage={volumes}
              compare={comp}
              cloud={!!site?.atlas?.cloud}
              onPick={pick}
              focus={local.district}
            />
          )}
          {!globe && (
            <div className="sceneBadge" dir="auto">
              <b>{station.name}</b>
              <span>
                {labels[sceneIds.indexOf(base)]} ·{" "}
                {three ? n(vertical, 2) + "×" : "2D"} · Z{n(zoom, 1)}
              </span>
            </div>
          )}
          {!globe && (
            <div className="sceneCredit" dir="ltr">
              {(roads || houses) && (
                <>
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                  >
                    © OpenStreetMap contributors
                  </a>{" "}
                  ·{" "}
                </>
              )}
              {imagery && site?.atlas?.imagery
                ? site.atlas.imagery.license + " · " + site.atlas.imagery.date
                : "Natural Earth"}
              {grid && " · Copernicus DEM"}
            </div>
          )}
          {picked && (
            <div className="pickBox" dir="auto" role="status">
              <button aria-label="Close" onClick={() => pick(null)}>
                ×
              </button>
              <strong>
                {picked.label ?? t("Map point", "نقطة على الخريطة", "Point")}
              </strong>
              <bdi>
                {picked.lat.toFixed(5)}° · {picked.lon.toFixed(5)}°
              </bdi>
              {picked.quality && (
                <span>
                  {picked.quality === "tag"
                    ? t("OSM height", "ارتفاع مسجّل", "Hauteur OSM") +
                      " " +
                      n(picked.m, 1) +
                      " m"
                    : picked.quality === "levels"
                      ? t("From levels", "تقدير الطوابق", "Étages") +
                        " ≈ " +
                        n(picked.m) +
                        " m"
                      : t(
                          "Height unknown",
                          "الارتفاع مجهول",
                          "Hauteur inconnue",
                        )}
                </span>
              )}
              {reading && (
                <>
                  <span>
                    {dist(reading.km, 3)} · {n(reading.bearing, 1)}°
                  </span>
                  <span>
                    DSM {n(reading.h)} m · ∠ {n(reading.angle, 2)}°
                  </span>
                  <button
                    disabled={reading.km < 0.03 || reading.km > 130}
                    onClick={visitPoint}
                  >
                    {t(
                      "Profile to point",
                      "مقطع إلى النقطة",
                      "Profil vers le point",
                    )}
                  </button>
                </>
              )}
            </div>
          )}
          {(!loaded || failed) && !globe && (
            <div style={{ position: "relative", color: "white", padding: 18 }}>
              {info.error || failed || (info.data && !o)
                ? t(
                    "Check WebGL2 and receiver coordinates. The relative map remains available.",
                    "تحقق من WebGL2 وإحداثيات المحطة. تبقى الخريطة النسبية متاحة.",
                    "Vérifiez WebGL2 et les coordonnées. La carte relative reste accessible.",
                  )
                : "…"}
            </div>
          )}
        </div>
        <div className="atlasFoot">
          {imagery && site?.atlas?.imagery && (
            <span dir="ltr">
              Sentinel-2 L2A · 10 m · {site.atlas.imagery.date} ·{" "}
              {site.atlas.imagery.license}
            </span>
          )}
          {!imagery && grid && (
            <span className="reliefLegend" dir="ltr">
              <b>0 m</b>
              <i />
              <b>2,100 m</b> · DSM
            </span>
          )}
          {(roads || houses) && (
            <a
              target="_blank"
              rel="noreferrer"
              href="https://www.openstreetmap.org/copyright"
            >
              © OpenStreetMap contributors · ODbL
            </a>
          )}
          <span>
            {t("Antenna", "الهوائي", "Antenne")} <bdi>≈ {n(h, 1)} m AGL</bdi>
          </span>
          {globe && (
            <span>
              CesiumJS ·{" "}
              {n(
                live.filter((x) => x.ft != null && x.type !== "ground").length,
              )}{" "}
              {t("aircraft", "طائرة", "avions")} · {n(trajectories.length)}{" "}
              {t("segments", "مقطعًا", "segments")}
            </span>
          )}
          {paths && base !== "coverage" && (
            <span dir="ltr">
              {scaleColors.map((c, i) => (
                <span
                  key={c}
                  style={{ borderBottom: "4px solid " + c, padding: "1px 5px" }}
                >
                  {i * 8}k+
                </span>
              ))}{" "}
              ft
            </span>
          )}
          {base === "buildings" && local.district && (
            <button data-tool="district" onClick={flyDistrict}>
              {t("Densest mapped block", "أكثف تجمع مرسوم", "Îlot dense")}
            </button>
          )}
        </div>
        {globe && (
          <p className="hint">
            {t(
              "Aircraft are shown at reported altitude. Dashed links are geometric illustrations, not verified clearance. Terrain may be missing beyond the primary site. Track colour follows altitude. Use tilt and rotation or drag with Ctrl.",
              "ارتفاعات الطائرات كما وردت، والخطوط المتقطعة وصلات هندسية غير متحققة. قد تنقص التضاريس خارج نطاق المحطة الأساسية. تتبع الألوان الارتفاع. غيّر الميل والدوران أو اسحب مع Ctrl.",
              "Altitudes reçues. Liaisons indicatives et relief local limité. Couleurs par altitude. Inclinaison et rotation avec Ctrl.",
            )}
          </p>
        )}
        {(houses || around) && (
          <div className="districtBox">
            <b>
              {t(
                "Mapped surroundings",
                "محيط المحطة المرسوم",
                "Environs cartographiés",
              )}{" "}
              · {nearby} km
            </b>
            {nearbyStats ? (
              <>
                <span>
                  {t("Buildings", "المباني", "Bâtiments")}{" "}
                  <b>{n(unknown + tagged + est)}</b>
                </span>
                <span>
                  {t("Towers", "الأبراج", "Tours")} <b>{n(tower)}</b>
                </span>
                <span>
                  <i style={{ background: "#23a989" }} />
                  {t("Height tag", "ارتفاع مسجّل", "Hauteur OSM")} {n(tagged)}
                </span>
                <span>
                  <i style={{ background: "#edb568" }} />
                  {t("Estimated", "تقديري", "Estimation")} {n(est)}
                </span>
                <span>
                  <i style={{ background: "#f4eedc" }} />
                  {t("Unknown", "مجهول", "Inconnu")} {n(unknown)}
                </span>
              </>
            ) : (
              t("No extract", "لا تتوفر بيانات", "Données absentes")
            )}
            <p>
              {t(
                "Counts use representative points in the selected radius. Tower symbols and untagged heights (3 m buildings, 12 m towers) are visual placeholders. Tagged levels use 3 m per floor. The DSM already contains surface features. No building heights are added to it for calculations.",
                "تُحسب المعالم وفق نقطة ممثلة داخل النطاق. المباني المجهولة ترسم بارتفاع رمزي 3 م والأبراج 12 م، ويُقدّر الطابق بـ3 م. نموذج DSM يمثل السطح وقد يتضمن العوائق، لذلك لا تُضاف إليه ارتفاعات المباني حسابيًا.",
                "Comptage par point représentatif. Hauteurs inconnues illustrées à 3 m et 12 m pour les tours, 3 m par étage. Aucun ajout de bâtiment au modèle de surface pour les calculs.",
              )}
            </p>
          </div>
        )}
        {around && obstacles.length > 0 && (
          <div className="ridgeBox">
            <div>
              <b>
                {t(
                  "Highest apparent terrain",
                  "أعلى زوايا العوائق السطحية",
                  "Horizon apparent",
                )}
              </b>
              <p>
                {t(
                  "Complete DSM rays",
                  "اتجاهات DSM مكتملة",
                  "Rayons MNS complets",
                )}{" "}
                {obstacles.length} / 72 · {nearby} km ·{" "}
                {t(
                  "Select a bearing to trace it",
                  "اختر اتجاهًا لرسمه",
                  "Cliquez pour tracer",
                )}
              </p>
            </div>
            {obstacles.slice(0, 4).map((q) => (
              <button
                key={q.bearing}
                onClick={() => {
                  if (!o) return;
                  turn(q.bearing);
                  range(nearby);
                  ray(true);
                  const [lon, lat] = forward(o, q.bearing, q.range);
                  pick({
                    lat,
                    lon,
                    label: t("Highest sample", "أعلى زاوية", "Angle maximal"),
                  });
                }}
              >
                <bdi>
                  {q.bearing}° · {dist(q.range, 2)} · {q.msl} m
                </bdi>
                <strong dir="ltr">
                  {n(q.peak, 2)}° → {n(q.raised, 2)}°
                </strong>
              </button>
            ))}
          </div>
        )}
        {showRay && profile && alt && (
          <div className="compareBand">
            <b>{t("Before / after", "قبل الرفع وبعده", "Avant / après")}</b>
            {slider(
              t("Raise", "الزيادة", "Hausse"),
              plus,
              raise,
              0,
              100,
              1,
              " m",
            )}
            <button
              data-tool="ridge"
              onClick={() => {
                turn(180);
                range(80);
                target(5000);
                pick(null);
                if (m && o)
                  m.jumpTo({
                    center: flat(o),
                    zoom: 7.45,
                    pitch: 30,
                    bearing: 0,
                  });
              }}
            >
              {t("South · 80 km", "جنوبًا · 80 كم", "Sud · 80 km")}
            </button>
            <button
              data-tool="low"
              onClick={() => {
                target(150);
                range(nearby);
                turn(180);
              }}
            >
              {t(
                "Low target · 150 ft",
                "هدف منخفض · 150 قدم",
                "Cible basse · 150 ft",
              )}
            </button>
            <span>
              {n(h, 1)} → {n((h ?? 0) + plus, 1)} m AGL
            </span>
            <span>
              {t("Horizon", "الأفق", "Horizon")} {dist(profile.horizon, 2)} →{" "}
              {dist(alt.horizon, 2)}
            </span>
            <span>
              {t("Clear rays", "اتجاهات مفتوحة", "Rayons dégagés")}{" "}
              {
                visibility.filter((a) => a.complete && a.obstruction == null)
                  .length
              }{" "}
              →{" "}
              {
                changed.filter((a) => a.complete && a.obstruction == null)
                  .length
              }{" "}
              / {visibility.filter((a) => a.complete).length}
            </span>
            <p>
              {t(
                "Inner arc = baseline. Outer arc = simulated. Green clear, orange blocked, grey missing at the target range and height. Sector samples every 5°. Exaggeration is visual only.",
                "القوس الداخلي للحالي والخارجي للمحاكاة. الأخضر مفتوح والبرتقالي محجوب والرمادي مجهول عند المدى والارتفاع المحددين. عينة كل 5 درجات. المبالغة بصرية فقط.",
                "Arc intérieur actuel, extérieur simulé. Vert dégagé, orange bloqué, gris inconnu. Un rayon tous les 5°. Exagération visuelle.",
              )}
            </p>
          </div>
        )}
        <div className="atlasKey">
          {sites.map((s, i) => (
            <span key={s.id}>
              <i style={{ background: color(i) }} />
              {s.name} · {n(primary.data?.sites[i]?.total.n)}
            </span>
          ))}
          {[0, 1, 2].includes(layer) && (
            <span>
              {layer === 0
                ? t(
                    "Blue → red · more fixes",
                    "أزرق ← أحمر · مواضع أكثر",
                    "Bleu → rouge · densité",
                  )
                : layer === 1
                  ? "0 → 42,000 ft"
                  : "−40 → −5 dBFS"}
            </span>
          )}
          <More page="map" />
        </div>
        <p className="hint">
          {t(
            "Offline Natural Earth · schematic coastlines. Tap a feature for details. Direct ADS-B, 10 km cells. Historical layer stays fixed until refresh. Live points update every 5 s.",
            "خريطة محلية من Natural Earth بساحل تقريبي. اضغط العنصر للتفاصيل. خلايا 10 كم للرصد المباشر. التاريخ ثابت حتى التحديث والمواضع الحية تتحدّث كل خمس ثوانٍ.",
            "Natural Earth hors ligne · côtes indicatives. Cliquez une zone. ADS-B direct, cellules de 10 km. Historique fixe, points en direct toutes les 5 s.",
          )}
        </p>
        {(primary.error || tracks.error || prior.error || dem.error) && (
          <p className="notice">
            {t(
              "Layer unavailable. Try a shorter interval.",
              "تعذّر جلب طبقة. جرّب مدة أقصر.",
              "Couche indisponible. Réduisez la durée.",
            )}
          </p>
        )}
        {[3, 4, 5, 6].includes(layer) && sites.length === 1 && (
          <p className="notice">
            {t(
              "Select a second receiver.",
              "اختر محطة ثانية.",
              "Ajoutez une deuxième station.",
            )}
          </p>
        )}
        {layer === 5 && (
          <p className="notice">
            {t(
              "Second receiver as reference · within 350 km of both. Orange below 50%. No shading without eligible visits.",
              "المحطة الثانية مرجع ضمن 350 كم من كلتا المحطتين. البرتقالي دون 50٪. لا تلوين دون عبورات كافية.",
              "Deuxième station de référence · à 350 km des deux. Orange sous 50 %. Aucune couleur sans échantillon.",
            )}
          </p>
        )}
        {layer === 6 && (
          <div className="inline wrap">
            {primary.data?.handovers.slice(-30).map((v, i) => (
              <button
                key={i}
                onClick={() =>
                  o &&
                  ref.current?.jumpTo({ center: world(o, v.x, v.y), zoom: 8 })
                }
              >
                {time(v.t, "clock")} · {sites[v.from]?.name} →{" "}
                {sites[v.to]?.name}
              </button>
            ))}
            {!primary.data?.handovers.length &&
              t("No candidates", "لا انتقالات محتملة", "Aucun relais")}
          </div>
        )}
      </div>

      <Section
        title={t(
          "Terrain & visibility",
          "التضاريس وخط النظر",
          "Relief et visibilité",
        )}
        sub="Copernicus DEM · GLO-30 / GLO-90 · EGM2008"
      >
        {!readyDem ? (
          <p className="notice">
            {t(
              "No offline DEM linked. Import a local HGT file in Terrain or install a site package.",
              "لا يوجد نموذج محلي مرتبط. استورد HGT في التضاريس أو جهّز حزمة الموقع.",
              "Pas de MNE local. Importez un fichier HGT.",
            )}{" "}
            <More page="terrain" />
          </p>
        ) : (
          <>
            <div className="inline wrap">
              {number(
                t(
                  "Antenna · m AGL",
                  "الهوائي فوق الأرض · م",
                  "Antenne · m AGL",
                ),
                h ?? 0,
                height,
                0,
                300,
                0.5,
              )}
              {number(
                t("Raise · m", "زيادة · م", "Hausse · m"),
                plus,
                raise,
                0,
                100,
              )}
              {number(
                t(
                  "Aircraft · ft MSL",
                  "الطائرة عن البحر · قدم",
                  "Avion · ft MSL",
                ),
                ft,
                target,
                50,
                60000,
                50,
              )}
              {number(t("Azimuth °", "السمت °", "Azimut °"), az, turn, 0, 359)}
              {number(
                t("Path km", "المقطع كم", "Trajet km"),
                km,
                range,
                0.03,
                130,
                0.01,
              )}
              <label>
                k
                <select value={k} onChange={(e) => refract(+e.target.value)}>
                  <option value={1}>1</option>
                  <option value={4 / 3}>4/3</option>
                  <option value={1.5}>1.5</option>
                </select>
              </label>
            </div>
            {site?.estimated && agl == null && (
              <p className="hint">
                {t(
                  "Approximate user-supplied antenna height. All changes here are simulations.",
                  "ارتفاع تقريبي من المستخدم. جميع التغييرات هنا للمحاكاة فقط.",
                  "Hauteur approximative fournie. Simulation uniquement.",
                )}
              </p>
            )}
            {profile && alt ? (
              <>
                <div className="fieldTiles">
                  <div>
                    {t("Surface · MSL", "السطح عن البحر", "Surface MSL")}
                    <bdi>{n(profile.ground)} m</bdi>
                  </div>
                  <div>
                    {t("Antenna · MSL", "الهوائي عن البحر", "Antenne MSL")}
                    <bdi>≈ {n(profile.start, 1)} m</bdi>
                  </div>
                  <div>
                    {t("Ground horizon", "الأفق عن الأرض", "Horizon au sol")}
                    <bdi>
                      {dist(profile.horizon, 1)} → {dist(alt.horizon, 1)}
                    </bdi>
                  </div>
                  <div>
                    {t(
                      "Smooth-Earth link",
                      "مدى هندسي لسطح أملس",
                      "Liaison théorique",
                    )}
                    <bdi>
                      {dist(profile.smooth, 1)} → {dist(alt.smooth, 1)}
                    </bdi>
                  </div>
                  <div>
                    {t("First obstacle", "أول عائق", "Premier obstacle")}
                    <bdi>
                      {status(profile)} → {status(alt)}
                    </bdi>
                  </div>
                  <div>
                    {t(
                      "Required altitude",
                      "ارتفاع تجاوز العوائق",
                      "Altitude requise",
                    )}
                    <bdi>
                      {n(profile.required)} → {n(alt.required)} ft
                    </bdi>
                  </div>
                </div>
                <div className="inline wrap">
                  {control(
                    t(
                      "60% first Fresnel zone",
                      "60٪ من منطقة فرينل الأولى",
                      "60 % de la première zone de Fresnel",
                    ),
                    fres,
                    showFres,
                  )}
                  {fres && (
                    <span>
                      1090 MHz ·{" "}
                      {t("Minimum clearance", "أقل خلوص", "Dégagement minimal")}{" "}
                      <bdi>{n(margin, 2)} m</bdi>
                    </span>
                  )}
                  <span>
                    {t("Model angle", "زاوية الهدف", "Angle")}{" "}
                    <bdi>
                      {n(
                        (Math.atan2(
                          ft * 0.3048 -
                            profile.start -
                            (km * km) / (2 * 6.371 * k),
                          km * 1000,
                        ) *
                          180) /
                          Math.PI,
                        2,
                      )}
                      °
                    </bdi>
                  </span>
                </div>
                <svg
                  className="profileSvg"
                  viewBox="0 0 900 235"
                  direction="ltr"
                >
                  {profile.points
                    .filter(
                      (_, i) =>
                        i %
                          Math.max(
                            1,
                            Math.floor(profile.points.length / 860),
                          ) ===
                        0,
                    )
                    .map((v, i) =>
                      v.top == null ? null : (
                        <path
                          key={i}
                          d={"M" + px(v.x) + " 205V" + py(v.top)}
                          stroke="#35817c"
                          strokeWidth={Math.max(2, 880 / profile.points.length)}
                        />
                      ),
                    )}
                  {fres && (
                    <polygon
                      fill="#55a3fc"
                      opacity={0.45}
                      points={[-1, 1]
                        .flatMap((sign) =>
                          Array.from({ length: 101 }, (_, i) => {
                            const pos = (sign === 1 ? 100 - i : i) / 100;
                            return (
                              px(pos * km) +
                              "," +
                              py(
                                profile.start +
                                  (ft * 0.3048 - profile.start) * pos +
                                  sign * 0.6 * fresnel(pos * km, km)!,
                              )
                            );
                          }),
                        )
                        .join(" ")}
                    />
                  )}
                  {[profile, alt].map((p, i) => (
                    <path
                      key={i}
                      d={"M20 " + py(p.start) + "L880 " + py(ft * 0.3048)}
                      stroke={i ? "#ffba57" : "#44e9bf"}
                      strokeWidth={2}
                    />
                  ))}
                  <text x={20} y={226} fill="white">
                    0
                  </text>
                  <text x={876} y={226} textAnchor="end" fill="white">
                    {km} km
                  </text>
                  <text x="26" y={18} fill="white">
                    {n(max)} m
                  </text>
                </svg>
                <div className="atlasKey">
                  <span>
                    <i style={{ background: "#24cb9a" }} />
                    {t("Current", "الحالي", "Actuel")}
                  </span>
                  <span>
                    <i style={{ background: "#ffb343" }} />+{plus} m
                  </span>
                  {t(
                    "Curvature is added to the relief. Blank columns have no elevation data.",
                    "يُضاف أثر الانحناء للمقطع. الفراغ يدل على غياب قياس الارتفاع.",
                    "Courbure ajoutée au relief. Zones vides sans altitude.",
                  )}
                </div>
                <details>
                  <summary>
                    {t(
                      "Visibility by bearing vs measured pass range",
                      "الرؤية حسب الاتجاه والمدى المقاس للعبورات",
                      "Visibilité et portée observée par azimut",
                    )}
                  </summary>
                  <div className="scrollField">
                    <table>
                      <thead>
                        <tr>
                          <th>°</th>
                          <th>{t("First obstacle", "أول عائق", "Obstacle")}</th>
                          <th>ft MSL · {km} km</th>
                          <th>1,000 ft</th>
                          <th>5,000 ft</th>
                          <th>10,000 ft</th>
                          <th>P95 · {t("passes", "العبورات", "passages")}</th>
                          <th>n</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibility
                          .filter((v) => v.bearing % 10 === 0)
                          .map((v, i) => {
                            const p =
                              primary.data?.sites[0]?.sectors[i]?.ranges.pass;
                            return (
                              <tr key={i}>
                                <td>
                                  <button
                                    onClick={() => {
                                      turn(v.bearing);
                                      ray(true);
                                    }}
                                  >
                                    {v.bearing}°
                                  </button>
                                </td>
                                <td>{dist(v.obstruction, 2)}</td>
                                <td>{n(v.required)}</td>
                                {[1000, 5000, 10000].map((x) => (
                                  <td key={x}>
                                    {v.required == null
                                      ? "—"
                                      : x > v.required
                                        ? "✓"
                                        : "×"}
                                  </td>
                                ))}
                                <td>{dist(p?.p95, 1)}</td>
                                <td>{n(p?.n)}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  <p className="hint">
                    {t(
                      "✓ clear in model at endpoint, × blocked, — unknown. Each ray starts a 10° sector. Observed P95 uses the selected aircraft filter, not necessarily the same altitude.",
                      "✓ خط مفتوح نظريًا عند نهاية المقطع، × محجوب، — مجهول. كل شعاع بداية قطاع 10 درجات. الرصد الفعلي وفق مرشح الارتفاع وقد يختلف عن ارتفاع المحاكاة.",
                      "✓ visible, × bloqué, — inconnu. Secteur de 10° suivant chaque rayon. Les vols observés suivent le filtre choisi.",
                    )}
                  </p>
                </details>
              </>
            ) : (
              <p className="notice">
                {t(
                  "Height or terrain missing",
                  "الارتفاع أو التضاريس غير متاح",
                  "Hauteur ou relief manquant",
                )}
              </p>
            )}
            <p className="hint">
              {t(
                "Approximate surface model. Missing terrain is flat in 3D only and excluded from calculations. Buildings, trees and refraction vary. Aircraft barometric or geometric height is not converted to EGM2008. Recent fixes by source",
                "نموذج سطح تقريبي. تُعرض الفراغات مسطحة في الرسم فقط وتُستبعد من الحساب. تتباين المباني والأشجار والانكسار. لا يحوَّل ارتفاع الطائرات الضغطي أو الهندسي إلى EGM2008. آخر المواضع بحسب النوع",
                "Modèle de surface approximatif. Lacunes planes en 3D uniquement, exclues du calcul. Bâtiments, arbres et réfraction variables. Altitudes avion non converties en EGM2008. Dernières positions",
              )}{" "}
              · baro {site?.types.baro} · geom {site?.types.geom} · ground{" "}
              {site?.types.ground} · ? {site?.types.unknown}
            </p>
            <small dir="ltr">
              Produced using Copernicus WorldDEM-30 and WorldDEM-90 © DLR e.V.
              2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided
              under COPERNICUS by the European Union and ESA, all rights
              reserved.
            </small>
          </>
        )}
      </Section>
    </div>
  );
}
