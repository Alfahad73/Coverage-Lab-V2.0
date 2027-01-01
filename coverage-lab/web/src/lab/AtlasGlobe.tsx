import { useEffect, useRef, useState } from "react";
import type * as Cs from "@cesium/engine";
import { useLab } from "./shared.tsx";
import { sample, type DemSet, type XY } from "./ground.ts";
import {
  altitudeColor,
  type Aircraft,
  type AirPath,
  type Texture,
  type Picked,
  type Quality,
  pointOf,
} from "./atlasModel.ts";
import { planeColor } from "./planes.ts";
import type { LatLon } from "../../../src/collector/geo.ts";
import type { Feature } from "geojson";
import { imagery } from "./reliefModel.ts";
type Library = typeof import("./globeRuntime.ts");
function loadCesium() {
  (window as Window & { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = "/globe/";
  if (!document.querySelector("link[data-cesium]")) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.dataset.cesium = "local";
    css.href = "/globe/Widgets/widgets.css";
    document.head.append(css);
  }
  // The globe starts one helper thread per processor core and keeps them until the page closes.
  // It reads the core count while loading, so a low one is shown to it just for that moment.
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 3, configurable: true });
  return import("./globeRuntime.ts").finally(() => {
    delete (navigator as { hardwareConcurrency?: number }).hardwareConcurrency;
  });
}
type Site = {
  loc: LatLon;
  h: number;
  color: string;
  name: string;
  slot: number;
};
type Props = {
  o: LatLon;
  sites: Site[];
  tracks: AirPath[];
  live: Aircraft[];
  terrain: DemSet | null;
  quality: Quality;
  districtStructures: Feature[];
  links: boolean;
  night: boolean;
  map: Texture[];
  exag: number;
  opacity: number;
  structures: Feature[];
  angle: number;
  heading: number;
  range: number;
  coverage: Feature[];
  compare?: { base: number; raised: number; target: number; xy: XY };
  cloud: boolean;
  online: boolean;
  onPick: (p: Picked) => void;
  focus: XY | null;
};
const plane =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><path d="M20 1Q23 1 23 14L38 23L38 27L23 22L22 31L27 35L27 38L20 36L13 38L13 35L18 31L17 22L2 27L2 23L17 14Q17 1 20 1Z" fill="white" stroke="#10213d" stroke-width="1.6"/></svg>',
  );
export default function AtlasGlobe(p: Props) {
  const { t } = useLab();
  const el = useRef<HTMLDivElement>(null);
  const [ready, set] = useState<{ C: Library; v: Cs.CesiumWidget } | null>(
      null,
    ),
    [error, fail] = useState(false);
  const [remote, choice] = useState<"google" | "ion" | "local">("local"),
    [enabled, enable] = useState<false | "google" | "ion">(false),
    [status, notice] = useState(""),
    secret = useRef<HTMLInputElement>(null);
  const [focus, frame] = useState<"air" | "site" | "buildings">("air"),
    [rev, reset] = useState(0);
  const remoteLayer = useRef<Cs.Cesium3DTileset | null>(null);
  useEffect(() => {
    let alive = true,
      v: Cs.CesiumWidget | undefined,
      observer: ResizeObserver | undefined;
    loadCesium()
      .then((C) => {
        if (!el.current || !alive) return;
        const viewer = (v = new C.CesiumWidget(el.current, {
          baseLayer: false,
          skyBox: false,
          shouldAnimate: false,
          requestRenderMode: true,
          maximumRenderTimeChange: Infinity,
          scene3DOnly: true,
          showRenderLoopErrors: false,
          msaaSamples: 1,
          targetFrameRate: 32,
        }));
        const s = v.scene;
        s.globe.showGroundAtmosphere = false;
        s.globe.enableLighting = false;
        s.globe.depthTestAgainstTerrain = false;
        s.screenSpaceCameraController.minimumZoomDistance = 40;
        s.screenSpaceCameraController.maximumZoomDistance = 5000000;
        s.renderError.addEventListener(() => {
          if (alive) fail(true);
        });
        v.screenSpaceEventHandler.setInputAction(
          (ev: Cs.ScreenSpaceEventHandler.PositionedEvent) => {
            const r = viewer.camera.getPickRay(ev.position),
              q = r && s.globe.pick(r, s);
            if (!q) return;
            const loc = C.Cartographic.fromCartesian(q),
              f = s
                .pick(ev.position)
                ?.id?.properties?.getValue(viewer.clock.currentTime);
            p.onPick({
              lon: C.Math.toDegrees(loc.longitude),
              lat: C.Math.toDegrees(loc.latitude),
              label: f?.role,
              kind: f?.kind,
              quality: f?.quality,
              m: f?.m,
            });
          },
          C.ScreenSpaceEventType.LEFT_CLICK,
        );
        observer = new ResizeObserver(() => {
          viewer.resize();
          s.requestRender();
        });
        observer.observe(el.current);
        set({ C, v: viewer });
      })
      .catch((e) => {
        if (alive) {
          console.warn("Local globe", e?.message);
          fail(true);
        }
      });
    return () => {
      alive = false;
      observer?.disconnect();
      if (v && !v.isDestroyed()) v.destroy();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const { v, C } = ready,
      d = p.terrain,
      s = v.scene;
    s.globe.baseColor = C.Color.fromCssColorString(
      p.night ? "#12273b" : "#96b6bf",
    );
    s.backgroundColor = C.Color.fromCssColorString(
      p.night ? "#06182c" : "#accfe8",
    );
    v.resolutionScale = [0.75, 1, 1.2, 1.4][p.quality]!;
    s.globe.maximumScreenSpaceError = [6, 4, 2.5, 1.8][p.quality]!;
    s.verticalExaggeration = d ? p.exag : 1;
    if (d) {
      const scheme = new C.GeographicTilingScheme(),
        size = [17, 33, 65, 65][p.quality]!;
      const provider = new C.CustomHeightmapTerrainProvider({
        width: size,
        height: size,
        tilingScheme: scheme,
        callback: (x, y, level) => {
          const r = scheme.tileXYToRectangle(x, y, level);
          const data = new Float32Array(size * size);
          for (let j = 0; j < size; j++) {
            const lat = C.Math.toDegrees(
              r.north - ((r.north - r.south) * j) / (size - 1),
            );
            for (let i = 0; i < size; i++)
              data[j * size + i] =
                sample(
                  d,
                  C.Math.toDegrees(
                    r.west + ((r.east - r.west) * i) / (size - 1),
                  ),
                  lat,
                ) ?? 0;
          }
          return data;
        },
      });
      v.terrainProvider = provider;
    } else v.terrainProvider = new C.EllipsoidTerrainProvider();
    s.requestRender();
  }, [ready, p.terrain, p.quality, p.night, p.exag]);
  const textureKey = p.map.map((v) => v.url).join(",");
  useEffect(() => {
    if (!ready) return;
    const { v, C } = ready;
    let active = true;
    v.imageryLayers.removeAll();
    async function add() {
      const base = new C.UrlTemplateImageryProvider({
        url: "/globe/Assets/Textures/NaturalEarthII/{z}/{x}/{reverseY}.jpg",
        tilingScheme: new C.GeographicTilingScheme(),
        maximumLevel: 2,
        credit: "Natural Earth",
      });
      v.imageryLayers.addImageryProvider(base);
      if (p.online) {
        const open = imagery("open", "");
        v.imageryLayers.addImageryProvider(
          new C.UrlTemplateImageryProvider({ url: open.tiles[0]!, maximumLevel: open.maxzoom, credit: open.attribution }),
        );
      }
      for (const tex of p.map) {
        const provider = await C.SingleTileImageryProvider.fromUrl(tex.url, {
          rectangle: C.Rectangle.fromDegrees(...tex.bounds),
        });
        if (!active || v.isDestroyed()) return;
        v.imageryLayers.addImageryProvider(provider);
        v.scene.requestRender();
      }
    }
    void add().catch(() => {
      if (active)
        notice(
          t("Image unavailable", "الصورة غير متاحة", "Image indisponible"),
        );
    });
    return () => {
      active = false;
    };
  }, [ready, textureKey, p.online]);
  useEffect(() => {
    if (!ready) return;
    const { C, v } = ready,
      cam = v.camera;
    const target =
      focus === "buildings" && p.focus ? p.focus : [p.o.lon, p.o.lat];
    const dest = C.Cartesian3.fromDegrees(
      target[0]!,
      target[1]!,
      p.terrain ? (sample(p.terrain, target[0]!, target[1]!) ?? 0) * p.exag : 0,
    );
    cam.lookAt(
      dest,
      new C.HeadingPitchRange(
        C.Math.toRadians(p.heading),
        C.Math.toRadians(Math.min(-9, p.angle - 90)),
        focus === "air" ? 495000 : focus === "buildings" ? 820 : p.range * 2400,
      ),
    );
    cam.lookAtTransform(C.Matrix4.IDENTITY);
    v.scene.requestRender();
  }, [ready, p.o, focus, p.range, p.angle, p.heading, rev, p.focus, p.terrain]);
  useEffect(() => {
    if (!ready) return;
    const { C, v } = ready;
    const data = new C.CustomDataSource("site");
    void v.dataSources.add(data);
    for (const s of p.sites) {
      const base = p.terrain
        ? (sample(p.terrain, s.loc.lon, s.loc.lat) ?? 0)
        : 0;
      const pt = C.Cartesian3.fromDegrees(
        s.loc.lon,
        s.loc.lat,
        base * p.exag + s.h,
      );
      data.entities.add({
        position: pt,
        point: {
          color: C.Color.fromCssColorString(s.color),
          pixelSize: 11,
          outlineWidth: 2,
          outlineColor: C.Color.BLACK,
          disableDepthTestDistance: Infinity,
        },
        label: {
          text: s.name,
          font: "bold 14px sans-serif",
          showBackground: true,
          backgroundColor: C.Color.fromCssColorString("#112636"),
          pixelOffset: new C.Cartesian2(0, -22),
          disableDepthTestDistance: Infinity,
        },
      });
    }
    if (p.compare) {
      const { base, raised, target, xy } = p.compare;
      for (const [h, col] of [
        [base, "#00c992"],
        [raised, "#ffad32"],
      ] as const) {
        data.entities.add({
          polyline: {
            positions: C.Cartesian3.fromDegreesArrayHeights([
              p.o.lon,
              p.o.lat,
              h,
              ...xy,
              target,
            ]),
            arcType: C.ArcType.NONE,
            width: 3,
            material: C.Color.fromCssColorString(col),
          },
        });
      }
      data.entities.add({
        polyline: {
          positions: C.Cartesian3.fromDegreesArrayHeights([
            p.o.lon,
            p.o.lat,
            base,
            p.o.lon,
            p.o.lat,
            raised,
          ]),
          width: 5,
          arcType: C.ArcType.NONE,
          material: C.Color.ORANGE,
        },
      });
    }
    if (focus !== "air" && !enabled)
      for (const f of (focus === "buildings"
        ? p.districtStructures
        : p.structures
      ).slice(0, [80, 220, 500, 850][p.quality])) {
        if (f.geometry.type !== "Polygon") continue;
        const q = f.properties!,
          base = p.terrain
            ? (sample(p.terrain, ...pointOf(f)) ?? 0) * p.exag
            : 0;
        const positions = C.Cartesian3.fromDegreesArray(
          f.geometry.coordinates[0]!.flat(),
        );
        data.entities.add({
          properties: {
            kind: q.kind,
            role: q.role,
            m: q.m,
            quality: q.quality,
          },
          polygon: {
            hierarchy: positions,
            height: base,
            extrudedHeight: base + q.m,
            material: C.Color.fromCssColorString(
              q.quality === "tag"
                ? "#21a481"
                : q.quality === "levels"
                  ? "#ffb451"
                  : "#f2e5cc",
            ),
            outline: true,
            outlineColor: C.Color.fromCssColorString("#674e38").withAlpha(0.75),
          },
        });
      }
    if (focus === "air")
      for (const f of p.coverage.slice(0, 900)) {
        if (f.geometry.type !== "Polygon") continue;
        const q = f.properties!;
        data.entities.add({
          polygon: {
            hierarchy: C.Cartesian3.fromDegreesArray(
              f.geometry.coordinates[0]!.flat(),
            ),
            height: q.m ?? 70,
            material: C.Color.fromCssColorString(q.color).withAlpha(
              p.opacity * 0.62,
            ),
          },
        });
      }
    v.scene.requestRender();
    return () => {
      if (!v.isDestroyed()) v.dataSources.remove(data, true);
    };
  }, [
    ready,
    p.sites,
    p.structures,
    p.districtStructures,
    p.terrain,
    p.quality,
    p.coverage,
    p.compare,
    p.opacity,
    p.exag,
    focus,
    enabled,
  ]);
  useEffect(() => {
    if (!ready) return;
    const { C, v } = ready,
      ds = new C.CustomDataSource("tracks");
    void v.dataSources.add(ds);
    for (const a of p.tracks) {
      const col = C.Color.fromCssColorString(altitudeColor(a.ft)).withAlpha(
        p.opacity,
      );
      ds.entities.add({
        polyline: {
          positions: C.Cartesian3.fromDegreesArrayHeights(a.positions.flat()),
          width: 3,
          material: col,
          arcType: C.ArcType.NONE,
        },
      });
    }
    v.scene.requestRender();
    return () => {
      if (!v.isDestroyed()) v.dataSources.remove(ds, true);
    };
  }, [ready, p.tracks, p.opacity]);
  useEffect(() => {
    if (!ready) return;
    const { C, v } = ready,
      ds = new C.CustomDataSource("aircraft");
    void v.dataSources.add(ds);
    const drawn = new Set<string>();
    for (const a of p.live) {
      const flying = a.ft !== null && a.type !== "ground",
        low = p.terrain ? (sample(p.terrain, a.lon, a.lat) ?? 0) : 0,
        top = C.Cartesian3.fromDegrees(a.lon, a.lat, flying ? a.ft! * 0.3048 : low),
        col = C.Color.fromCssColorString(planeColor(a));
      if (!drawn.has(a.key)) ds.entities.add({
        position: top,
        ...(a.heading === null
          ? { point: { pixelSize: 10, color: col, outlineColor: C.Color.BLACK, outlineWidth: 1 } }
          : {
              billboard: {
                image: plane, width: 26, height: 26, color: col,
                // Turned about north, not about the screen.
                rotation: (-a.heading * Math.PI) / 180,
                alignedAxis: C.Cartesian3.UNIT_Z,
              },
            }),
        label: {
          text: flying ? Math.round(a.ft! / 100) * 100 + " ft · " + a.type : a.type === "ground" ? "ground" : "altitude ?",
          showBackground: true,
          font: "12px sans-serif",
          pixelOffset: new C.Cartesian2(0, -20),
          distanceDisplayCondition: new C.DistanceDisplayCondition(1, 340000),
        },
      });
      drawn.add(a.key);
      const site = p.sites.find((x) => x.slot === a.site);
      if (!site || !p.links || !flying) continue;
      const mast = C.Cartesian3.fromDegrees(
        site.loc.lon,
        site.loc.lat,
        site.h +
          (p.terrain
            ? (sample(p.terrain, site.loc.lon, site.loc.lat) ?? 0)
            : 0),
      );
      ds.entities.add({
        polyline: {
          positions: [mast, top],
          arcType: C.ArcType.NONE,
          width: 1.7,
          material: new C.PolylineDashMaterialProperty({
            color: C.Color.fromCssColorString(site.color).withAlpha(0.9),
            dashLength: 12,
          }),
        },
      });
    }
    v.scene.requestRender();
    return () => {
      if (!v.isDestroyed()) v.dataSources.remove(ds, true);
    };
  }, [ready, p.live, p.links, p.sites, p.terrain]);
  async function connect() {
    if (!ready || !p.cloud) return;
    const { C, v } = ready;
    if (remoteLayer.current) {
      v.scene.primitives.remove(remoteLayer.current);
      remoteLayer.current = null;
    }
    v.scene.globe.show = true;
    enable(false);
    notice("");
    if (remote === "local" || !secret.current?.value) return;
    const key = secret.current.value;
    secret.current.value = "";
    try {
      const layer =
        remote === "google"
          ? await C.createGooglePhotorealistic3DTileset(
              { key },
              {
                cacheBytes: 96 * 1024 * 1024,
                maximumCacheOverflowBytes: 64 * 1024 * 1024,
              },
            )
          : await C.Cesium3DTileset.fromUrl(
              await C.IonResource.fromAssetId(96188, { accessToken: key }),
            );
      if (v.isDestroyed()) {
        layer.destroy();
        return;
      }
      layer.showCreditsOnScreen = true;
      v.scene.primitives.add(layer);
      remoteLayer.current = layer;
      v.scene.globe.show = remote !== "google";
      enable(remote);
      v.scene.requestRender();
    } catch {
      notice(
        t("Provider unavailable", "المزود غير متاح", "Service indisponible"),
      );
    }
  }
  return (
    <>
      <div
        className="csView"
        data-visible={focus}
        ref={el}
        data-globe={ready && !error ? "ready" : "wait"}
      />
      <div className="globeBar">
        {(["air", "site", "buildings"] as const).map((key, i) => (
          <button
            key={key}
            data-view={key}
            className={focus === key ? "primary" : ""}
            onClick={() => {
              frame(key);
              reset(rev + 1);
            }}
          >
            {
              [
                t("Airspace", "المجال الجوي", "Vols"),
                t("Receiver", "المحطة", "Station"),
                t("Built area", "العمران", "Bâtiments"),
              ][i]
            }
          </button>
        ))}
        {p.cloud && (
          <details>
            <summary>{t("Online 3D", "مصادر خارجية", "3D en ligne")}</summary>
            <p>
              {t(
                "Sends the viewed area and session key to the selected provider. Coverage and billing depend on your account.",
                "يرسل منطقة العرض ومفتاح الجلسة للمزود. قد تترتب تكلفة.",
                "Zone et clé envoyées au prestataire. Frais possibles.",
              )}
            </p>
            <select
              value={remote}
              onChange={(e) => choice(e.target.value as typeof remote)}
            >
              <option value="local">Local</option>
              <option value="ion">Cesium OSM Buildings</option>
              <option value="google">Google Photorealistic 3D Tiles</option>
            </select>
            <input
              ref={secret}
              type="password"
              placeholder="API key / ion token"
              autoComplete="off"
            />
            <button onClick={() => void connect()}>
              {t("Apply", "تطبيق", "Appliquer")}
            </button>
          </details>
        )}
        {enabled === "google" && <b>Google Maps</b>}
        {error
          ? t(
              "Rendering failed. Select MapLibre.",
              "تعذّر العرض. اختر MapLibre.",
              "Erreur de rendu. Utilisez MapLibre.",
            )
          : status}
      </div>
    </>
  );
}
