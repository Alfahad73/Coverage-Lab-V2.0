import { useId, useMemo, useState, type ReactNode } from "react";
import { CaretRight } from "./Glyph.tsx";
import type { LiveAircraft, ReachRow, CellRow } from "../api.ts";
import { direction, numeric, sectors } from "../../../src/server/analysis.ts";
import { rangeRings, fromKm } from "../units.ts";
import { useLab, Empty } from "./shared.tsx";
import { usePaint } from "./palette.ts";

export function Trend({
  values,
  color = "var(--accent)",
  height = 46,
}: {
  values: (number | null)[];
  color?: string;
  height?: number;
}) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const vv = values.filter(numeric);
  if (vv.length < 2) return <span className="muted">—</span>;
  const min = Math.min(...vv),
    max = Math.max(...vv),
    w = 260;
  const x = (i: number) => (i * w) / (values.length - 1);
  const y = (v: number) => height - 5 - (height - 10) * (max === min ? 0.5 : (v - min) / (max - min));
  let d = "",
    area = "",
    open = false,
    prev = 0;
  values.forEach((v, i) => {
    if (!numeric(v)) {
      if (open) area += " L" + prev + "," + height + " Z";
      open = false;
      return;
    }
    d += (open ? "L" : "M") + x(i) + "," + y(v);
    area += (!open ? "M" + x(i) + "," + height : "") + "L" + x(i) + "," + y(v);
    open = true;
    prev = x(i);
  });
  if (open) area += " L" + prev + "," + height + " Z";
  return (
    <svg className="trend" aria-hidden="true" viewBox={"0 0 " + w + " " + height} preserveAspectRatio="none" style={{ height }}>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={area} fill={"url(#" + id + ")"} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function Metric({
  icon,
  label,
  value,
  unit,
  sub,
  trend,
  color,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  unit?: string;
  sub?: ReactNode;
  trend?: (number | null)[];
  color?: string;
}) {
  return (
    <div className="metric panel" style={{ "--tone": color ?? "var(--accent)" } as React.CSSProperties}>
      <div>
        <span className="metricIcon">{icon}</span>
        {label}
      </div>
      <div className="metricNum">
        <bdi>
          {value} <small>{unit}</small>
        </bdi>
        {trend && trend.filter(numeric).length > 1 && <Trend values={trend} color="var(--tone)" height={36} />}
      </div>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export type GridData = { cells: CellRow[]; reach: ReachRow[] };
export const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const rad = Math.PI / 180;
function point(a: number, r: number) {
  return [+(Math.sin(a * rad) * r).toFixed(2), +(-Math.cos(a * rad) * r).toFixed(2)] as const;
}
function path(a: number, b: number, r1: number, r2: number) {
  return (
    "M" +
    point(a, r1) +
    "L" +
    point(a, r2) +
    "A" +
    r2 +
    " " +
    r2 +
    " 0 0 1 " +
    point(b, r2) +
    "L" +
    point(b, r1) +
    (r1 > 0 ? "A" + r1 + " " + r1 + " 0 0 0 " + point(a, r1) : "") +
    "Z"
  );
}
function envelope(rows: ReachRow[], mult: number) {
  const values = new Map(rows.map((r) => [r.slice, r.p995Km]));
  let line = "";
  for (let i = 0; i < 72; i++) {
    const v = values.get(i);
    if (!numeric(v) || v <= 0) continue;
    const r = +(v * mult).toFixed(2),
      a = i * 5;
    line += "M" + point(a, r) + "A" + r + " " + r + " 0 0 1 " + point(a + 5, r);
    const next = values.get((i + 1) % 72);
    if (next) line += "L" + point(a + 5, next * mult);
  }
  return line;
}
export function RadarPlot({
  data,
  planes = [],
  metric = 0,
  selected = -1,
  onSelect,
  commonMax,
}: {
  data: GridData;
  planes?: LiveAircraft[];
  metric?: number;
  selected?: number;
  onSelect?: (v: number) => void;
  commonMax?: number;
}) {
  const { unit, band, u, dirs, n, t, dist } = useLab();
  const paint = usePaint();
  const [hover, setHover] = useState<{ value: string; dir: number; km: number } | null>(null);
  const rows = data.reach.filter((r) => r.band === band && r.positions > 0);
  const all = data.reach.filter((r) => r.band === -1 && r.positions > 0);
  const maxKm = commonMax ?? Math.max(50, ...all.map((r) => r.maxKm));
  const { step, count } = rangeRings(fromKm(maxKm, unit));
  const factor = (190 * fromKm(1, unit)) / (count * step);
  const plot = useMemo(() => {
    const values = data.cells.map((c) => {
      const amount = band < 0 ? c.positions : (c.bandPositions[band] ?? 0);
      if (amount <= 0) return null;
      switch (metric) {
        case 1:
          return c.rssiCount ? c.rssiSum / c.rssiCount : null;
        case 2:
          return c.aircraftSeconds >= 15 ? Math.min(1, c.positions / c.aircraftSeconds) : null;
        case 3:
          return c.aircraftSeconds >= 15 ? c.messages / c.aircraftSeconds : null;
        case 4:
          return c.minAltFt === null ? null : c.minAltFt;
        default:
          return amount;
      }
    });
    const max = Math.max(1, ...values.filter(numeric));
    const paths = Array<string>(7).fill("");
    const index = new Map<number, number>();
    data.cells.forEach((c, i) => {
      const v = values[i];
      if (!numeric(v)) return;
      const score =
        metric === 1 ? (v + 38) / 34 : metric === 2 ? v : metric === 4 ? 1 - v / 45000 : Math.log1p(v) / Math.log1p(max);
      const j = Math.max(0, Math.min(6, Math.floor(score * 7)));
      const r = c.ring * 10 * factor;
      paths[j] += path(c.slice * 5 + 0.12, c.slice * 5 + 4.88, Math.max(0.1, r + 0.14), +(r + 10 * factor - 0.14).toFixed(2));
      index.set(c.slice * 10000 + c.ring, v);
    });
    return { paths, index, max };
  }, [data, metric, band, factor]);
  const angleAt = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget,
      p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const pos = p.matrixTransform(svg.getScreenCTM()!.inverse());
    const slice = Math.floor(((Math.atan2(pos.x, -pos.y) / rad + 360) % 360) / 5);
    return { slice, ring: Math.floor(Math.hypot(pos.x, pos.y) / factor / 10), radius: Math.hypot(pos.x, pos.y) };
  };
  if (data.cells.length === 0) return <Empty>{t("Waiting for positions", "بانتظار المواضع", "En attente de positions")}</Empty>;
  const legend =
    metric === 1
      ? ["−38", "−4 dBFS"]
      : metric === 2
        ? ["0", "100%"]
        : metric === 4
          ? ["45k ft", "0 ft"]
          : ["0", n(plot.max, metric ? 1 : 0)];
  return (
    <div className="radar" dir="ltr">
      <svg
        viewBox="-260 -222 520 444"
        className="polar"
        role="img"
        aria-label={t("Coverage by distance and bearing", "التغطية حسب المسافة والاتجاه", "Couverture par distance et cap")}
        onMouseMove={(e) => {
          const { slice, ring, radius } = angleAt(e);
          if (radius > 190) {
            setHover(null);
            return;
          }
          const v = plot.index.get(slice * 10000 + ring);
          setHover({
            dir: direction(slice),
            km: ring * 10,
            value: numeric(v) ? [n(v), n(v, 1) + " dBFS", n(v * 100) + "%", n(v, 1) + "/s", n(v) + " ft"][metric]! : "—",
          });
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const hit = angleAt(e);
          if (hit.radius <= 190) {
            const d = direction(hit.slice);
            onSelect?.(selected === d ? -1 : d);
          }
        }}
      >
        {Array.from({ length: 72 }, (_, i) => {
          const a = i * 5;
          const [x, y] = point(a, 194),
            [x2, y2] = point(a, i % 3 ? 196 : 199);
          return <line key={i} x1={x} y1={y} x2={x2} y2={y2} stroke={i % 3 ? paint.grid : paint.axis} />;
        })}
        {Array.from({ length: 24 }, (_, i) => {
          const [x, y] = point(i * 15, 190);
          return <line key={i} x2={x} y2={y} stroke={i % 3 ? paint.faint : paint.grid} strokeDasharray={i % 3 ? "2 5" : "4 4"} />;
        })}
        {Array.from({ length: count }, (_, i) => (
          <circle key={i} r={((i + 1) * 190) / count} fill="none" stroke={paint.grid} strokeWidth=".9" />
        ))}
        {plot.paths.map((d, i) => (
          <path d={d} key={i} fill={paint.heat[i]} />
        ))}
        {selected >= 0 && (
          <path
            d={path(selected * 45 - 25, selected * 45 + 20, 0, 190)}
            fill={paint.accent}
            fillOpacity=".12"
            stroke={paint.accent}
            strokeDasharray="4 4"
          />
        )}
        <path
          d={envelope(rows, factor)}
          stroke={paint.mark}
          strokeWidth="2.1"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {compass.map((d, i) => {
          const [x, y] = point(i * 45, 211);
          return (
            <text
              key={d}
              x={x}
              y={y + 4}
              fill={i % 2 ? paint.sub : paint.ink}
              textAnchor="middle"
              fontWeight="600"
              fontSize="12"
            >
              {d}
            </text>
          );
        })}
        {Array.from({ length: count }, (_, i) => {
          const [x, y] = point(23, ((i + 1) * 190) / count);
          return (
            <g key={i} transform={"translate(" + x + " " + y + ")"}>
              <rect x="-22" width="44" y="-8" height="16" rx="4" fill={paint.bg} opacity=".88" />
              <text fill={paint.sub} fontSize="10" textAnchor="middle" y="3">
                {n((i + 1) * step)} {u}
              </text>
            </g>
          );
        })}
        {planes
          .filter(
            (p) =>
              p.distKm * factor <= 190 &&
              (band === -1 || (p.altFt !== null && (p.altFt < 10000 ? 0 : p.altFt < 30000 ? 1 : 2) === band)),
          )
          .map((p, i) => {
            const [x, y] = point(p.bearing, p.distKm * factor);
            return (
              <circle key={i} cx={x} cy={y} r={3.1} stroke={paint.bg} fill={paint.ink} strokeWidth={1.1}>
                <title>
                  {p.flight ?? p.hex} · {dist(p.distKm, 1)}
                </title>
              </circle>
            );
          })}
        <circle r="10" fill={paint.bg} stroke={paint.accent} strokeWidth="1.2" />
        <circle r="4" fill={paint.accent} />
      </svg>
      <div className="radarLegend" dir="auto">
        <span>
          {legend[0]}
          <i className="gradient" />
          {legend[1]}
        </span>
        <span>
          <i className="orange" />
          {t("99.5% reach", "مدى 99.5٪", "Portée 99,5 %")}
        </span>
        {planes.length > 0 && (
          <span>
            <i className="planeDot" />
            {t("Aircraft", "الطائرات", "Avions")}
          </span>
        )}
      </div>
      {hover && (
        <span className="hoverBox">
          {dirs[hover.dir]} · {dist(hover.km)} – {dist(hover.km + 10)} · {hover.value}
        </span>
      )}
    </div>
  );
}
export function DirectionRows({
  rows,
  active = -1,
  pick,
}: {
  rows: ReturnType<typeof sectors>;
  active?: number;
  pick?: (d: number) => void;
}) {
  const { dirs, dist, n, t } = useLab();
  const max = Math.max(1, ...rows.map((r) => r.max ?? 0));
  return (
    <div className="directionRows">
      {rows.map((r) => (
        <button
          disabled={!pick}
          key={r.dir}
          aria-pressed={active === r.dir}
          onClick={() => pick?.(r.dir === active ? -1 : r.dir)}
        >
          <span className="compass" dir="ltr">
            <CaretRight angle={r.dir * 45} />
            {compass[r.dir]}
          </span>
          <span className="dirTrack" title={dirs[r.dir]}>
            <i style={{ width: ((r.max ?? 0) * 100) / max + "%" }} />
          </span>
          <bdi>{dist(r.max)}</bdi>
          <small title={t("Positions", "المواضع", "Positions")}>{n(r.positions)}</small>
        </button>
      ))}
    </div>
  );
}
export function ChartMetric({ value, set }: { value: number; set: (v: number) => void }) {
  const { t } = useLab();
  return (
    <select value={value} onChange={(e) => set(+e.target.value)} aria-label={t("Color by", "تلوين حسب", "Couleur")}>
      {[
        t("Positions", "المواضع", "Positions"),
        t("Signal", "الإشارة", "Signal"),
        t("Position rate", "معدل المواضع", "Taux de position"),
        t("Messages / s", "الرسائل / ث", "Messages / s"),
        t("Lowest altitude", "أدنى ارتفاع", "Altitude minimale"),
      ].map((v, i) => (
        <option key={i} value={i}>
          {v}
        </option>
      ))}
    </select>
  );
}
