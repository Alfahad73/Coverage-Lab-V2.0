// One picture of the ground around the station, drawn two ways: a plain drawing that needs nothing,
// and a real map that loads only after the user asks for it.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LocateFixed, Map as MapIcon, Minus, Plus, Power, Satellite } from "lucide-react";
import { Figure } from "./Figures.tsx";
import { usePaint } from "./palette.ts";
import { planePath } from "./planeShape.ts";
import { altitudeColor, scaleColors } from "./atlasModel.ts";
import { fromKm, rangeRings } from "../units.ts";
import { get, useLab, useResource } from "./shared.tsx";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import type { LatLon } from "../../../src/collector/geo.ts";
const RealMap = lazy(() => import("./RealMap.tsx"));

/** Kilometres east and north of the first station. */
export type Spot = [number, number];
export type Square = { x: number; y: number; color: string; opacity: number; lift?: number; title?: string };
export type Layers = {
  /** Cells of 10 km, by their south-west corner. */
  squares: Square[];
  areas: { color: string; ring: Spot[] }[];
  tracks: { color: string; points: Spot[]; strong?: boolean }[];
  dots: { at: Spot; color: string; title: string }[];
  planes: { key: string; at: Spot; heading: number | null; ft: number | null; ground: boolean; label: string }[];
  stations: { at: Spot; color: string; name: string }[];
  /** Outlined cell. */
  cell?: { x: number; y: number } | null;
  /** Aircraft to highlight and, when following, to keep in the middle. */
  chosen?: string;
  follow?: boolean;
};
export const nothing: Layers = { squares: [], areas: [], tracks: [], dots: [], planes: [], stations: [] };
export const CELL = 10;
export const planeTint = (p: { ft: number | null; ground: boolean }) => (p.ground ? "#8a7360" : altitudeColor(p.ft));

/** Rings at round distances in the user's unit, in kilometres. */
export function useRings(extent: number) {
  const { unit, n, u } = useLab();
  return useMemo(() => {
    const { step, count } = rangeRings(fromKm(extent, unit)),
      per = fromKm(1, unit);
    return Array.from({ length: count }, (_, i) => ({ km: ((i + 1) * step) / per, label: n((i + 1) * step) + " " + u }));
  }, [extent, unit, u]);
}

export type StageProps = {
  title: string;
  sub?: string;
  layers: Layers;
  extent: number;
  card?: ReactNode;
  note?: ReactNode;
  foot?: ReactNode;
  /** A click on open ground, in kilometres from the first station. */
  onSpot?: (at: Spot) => void;
  onPlane?: (key: string) => void;
  /** Cells rise with altitude. Only the drawing can show that. */
  raised?: boolean;
};

export function Stage(props: StageProps) {
  const { t, mask, station } = useLab();
  const [real, turn] = useState(false),
    [photo, picture] = useState(false);
  const info = useResource(mask ? "" : "stage/" + station.id, (s) =>
    get<FieldInfo>("/api/fleet/field?id=" + encodeURIComponent(station.id) + "&hide", s),
  );
  const loc: LatLon | null = info.data?.loc ?? null;
  const possible = !!loc && !mask && info.data?.online !== false && !props.raised;
  const on = real && possible;
  useEffect(() => {
    if (!real) return;
    // A hidden tab gives the map's memory back.
    let timer: number | undefined;
    const watch = () => {
      window.clearTimeout(timer);
      if (document.hidden) timer = window.setTimeout(() => turn(false), 60_000);
    };
    document.addEventListener("visibilitychange", watch);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
    };
  }, [real]);
  return (
    <Figure
      title={props.title}
      sub={props.sub}
      picture={!on}
      tools={
        <>
          {on && (
            <button className="chip" data-stage="photo" aria-pressed={photo} onClick={() => picture(!photo)}>
              <Satellite />
              {t("Satellite", "صور فضائية", "Satellite")}
            </button>
          )}
          {possible && (
            <button
              className={on ? "chip" : "primary"}
              data-stage={on ? "off" : "on"}
              title={t(
                "Needs internet. Public map services see roughly where the station is.",
                "يحتاج إلى الإنترنت. تعرف خدمات الخرائط العامة موقع المحطة التقريبي.",
                "Nécessite Internet. Les services de cartes voient la position approximative.",
              )}
              onClick={() => turn(!on)}
            >
              {on ? <Power /> : <MapIcon />}
              {on ? t("Turn off map", "إيقاف الخريطة", "Éteindre la carte") : t("Show on a real map", "عرض على خريطة حقيقية", "Afficher sur une carte")}
            </button>
          )}
        </>
      }
    >
      <div className="stage">
        {on ? (
          <Suspense fallback={<div className="stageMap" />}>
            <RealMap {...props} loc={loc!} photo={photo} />
          </Suspense>
        ) : (
          <Drawing {...props} />
        )}
        {props.card}
        {props.note && !props.card && <div className="stageNote">{props.note}</div>}
      </div>
      {props.foot}
    </Figure>
  );
}

const HALF = 200;
function Drawing({ layers, extent, onSpot, onPlane, raised }: StageProps) {
  const { t } = useLab(),
    paint = usePaint(),
    rings = useRings(extent);
  const [zoom, scale] = useState(1),
    [pos, move] = useState<Spot>([0, 0]);
  const drag = useRef<number[]>([]);
  const k = (HALF * zoom) / (rings.at(-1)?.km ?? extent),
    flat = raised ? 0.6 : 1;
  const X = (x: number) => +(x * k).toFixed(2),
    Y = (y: number) => +(-y * k * flat).toFixed(2);
  const chosen = layers.planes.find((p) => p.key === layers.chosen);
  const [cx, cy] = layers.follow && chosen ? [-X(chosen.at[0]), -Y(chosen.at[1])] : pos;
  const line = (points: Spot[]) => "M" + points.map(([x, y]) => X(x) + " " + Y(y)).join("L");
  const size = CELL * k,
    shape = planePath(8.5),
    few = layers.planes.length <= 30;
  const zoomBy = (f: number) => {
    const next = Math.max(0.6, Math.min(12, zoom * f));
    move([(pos[0] * next) / zoom, (pos[1] * next) / zoom]);
    scale(next);
  };
  return (
    <>
      <svg
        className="dataSvg"
        viewBox="-325 -225 650 450"
        direction="ltr"
        fill={paint.sub}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = [e.clientX, e.clientY, cx, cy, 0];
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d.length) return;
          const f = 1 / e.currentTarget.getScreenCTM()!.a,
            dx = e.clientX - d[0]!,
            dy = e.clientY - d[1]!;
          if (Math.hypot(dx, dy) > 4) d[4] = 1;
          if (d[4]) move([d[2]! + dx * f, d[3]! + dy * f]);
        }}
        onPointerUp={(e) => {
          const moved = drag.current[4];
          drag.current = [];
          if (moved) return;
          const svg = e.currentTarget,
            p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()),
            x = p.x - cx,
            y = p.y - cy;
          const near = layers.planes
            .map((a) => ({ a, d: Math.hypot(X(a.at[0]) - x, Y(a.at[1]) - y) }))
            .sort((a, b) => a.d - b.d)[0];
          if (near && near.d < 12 && onPlane) onPlane(near.a.key);
          else onSpot?.([x / k, -y / k / flat]);
        }}
        onPointerCancel={() => {
          drag.current = [];
        }}
      >
        <g transform={"translate(" + cx + "," + cy + ")"}>
          {rings.map((r) => (
            <ellipse key={r.label} rx={r.km * k} ry={r.km * k * flat} fill="none" stroke={paint.grid} strokeDasharray="3 4" />
          ))}
          <path d={"M" + -HALF * zoom + " 0H" + HALF * zoom + "M0 " + -HALF * zoom * flat + "V" + HALF * zoom * flat} stroke={paint.faint} />
          {layers.areas.map((a, i) => (
            <path key={i} d={line(a.ring) + "Z"} fill={a.color} fillOpacity=".2" stroke={a.color} strokeWidth="1.6" strokeLinejoin="round" />
          ))}
          {layers.squares.map((s, i) => {
            const up = raised ? (s.lift ?? 0) : 0;
            return (
              <g key={i} fill={s.color} opacity={s.opacity}>
                {up > 0 && <rect x={X(s.x)} y={Y(s.y + CELL) - up} width={size} height={up + size * flat} opacity=".55" />}
                <rect x={X(s.x)} y={+(Y(s.y + CELL) - up).toFixed(2)} width={+(size * 0.94).toFixed(2)} height={+(size * 0.94 * flat).toFixed(2)}>
                  {s.title && <title>{s.title}</title>}
                </rect>
              </g>
            );
          })}
          {layers.cell && (
            <rect x={X(layers.cell.x)} y={Y(layers.cell.y + CELL)} width={size} height={size * flat} fill="none" stroke={paint.mark} strokeWidth="2.4" />
          )}
          {layers.tracks.map((v, i) => (
            <path key={i} d={line(v.points)} fill="none" stroke={v.color} strokeWidth={v.strong ? 2.6 : 1.5} strokeOpacity={v.strong ? 1 : 0.75} strokeLinejoin="round" />
          ))}
          {layers.dots.map((d, i) => (
            <circle key={i} cx={X(d.at[0])} cy={Y(d.at[1])} r="5" fill={d.color} stroke={paint.bg}>
              <title>{d.title}</title>
            </circle>
          ))}
          {layers.stations.map((s, i) => (
            <circle key={i} cx={X(s.at[0])} cy={Y(s.at[1])} r="5" fill={paint.bg} stroke={s.color} strokeWidth="3">
              <title>{s.name}</title>
            </circle>
          ))}
          {rings.map((r) => (
            <text key={r.label} x="0" y={-r.km * k * flat + 4} textAnchor="middle" fontSize="11" stroke={paint.bg} strokeWidth="3" paintOrder="stroke">
              {r.label}
            </text>
          ))}
          {layers.planes.map((p) => (
            <g key={p.key} transform={"translate(" + X(p.at[0]) + " " + Y(p.at[1]) + ")"}>
              {p.key === layers.chosen && <circle r="13" fill="none" stroke={paint.mark} strokeWidth="2" />}
              {p.heading === null ? (
                <circle r="4" fill={planeTint(p)} stroke={paint.bg} />
              ) : (
                <path d={shape} transform={"rotate(" + Math.round(p.heading) + ")"} fill={planeTint(p)} stroke={paint.bg} strokeWidth=".9" paintOrder="stroke" />
              )}
              {(few || p.key === layers.chosen) && (
                <text x="10" y="4" fontSize="9.5" fill={paint.ink} stroke={paint.bg} strokeWidth="2.5" paintOrder="stroke">
                  {p.label}
                </text>
              )}
              <title>{p.label}</title>
            </g>
          ))}
        </g>
        <text x="0" y="-212" textAnchor="middle" fill={paint.ink} fontWeight="650">
          N
        </text>
      </svg>
      <div className="stageZoom noPrint">
        <button className="icon" aria-label={t("Zoom in", "تكبير", "Zoom avant")} onClick={() => zoomBy(1.5)}>
          <Plus />
        </button>
        <button className="icon" aria-label={t("Zoom out", "تصغير", "Zoom arrière")} onClick={() => zoomBy(1 / 1.5)}>
          <Minus />
        </button>
        <button
          className="icon"
          aria-label={t("Back to the station", "العودة إلى المحطة", "Retour à la station")}
          onClick={() => {
            move([0, 0]);
            scale(1);
          }}
        >
          <LocateFixed />
        </button>
      </div>
    </>
  );
}

/** Few to many, or any other scale of the shared heat colours. */
export function HeatKey({ from, to, label }: { from: string; to: string; label?: string }) {
  const paint = usePaint();
  return (
    <span>
      {label}
      <bdi>{from}</bdi>
      <span className="steps">
        {paint.heat.map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </span>
      <bdi>{to}</bdi>
    </span>
  );
}
export function AltitudeKey() {
  const { t } = useLab();
  return (
    <>
      <span dir="ltr">
        {scaleColors.map((c, i) => (
          <span key={c} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
            <i style={{ background: c }} />
            {i * 8}k{i === 5 ? "+" : ""}
          </span>
        ))}
        ft
      </span>
      <span>
        <i style={{ background: altitudeColor(null) }} />
        {t("altitude unknown", "ارتفاع غير معروف", "altitude inconnue")}
      </span>
    </>
  );
}
export function NameKey({ items }: { items: { name: string; color: string }[] }) {
  return (
    <>
      {items.map((v, i) => (
        <span key={i}>
          <i style={{ background: v.color, borderRadius: "50%" }} />
          {v.name}
        </span>
      ))}
    </>
  );
}
