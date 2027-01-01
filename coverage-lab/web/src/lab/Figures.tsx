import { useRef, type ReactNode } from "react";
import type { Result } from "../../../src/fleet/worker.ts";
import { rangeLabel } from "./RangeMethods.tsx";
import { Section, useLab } from "./shared.tsx";
import { usePaint } from "./palette.ts";
import { sectorStart } from "./bearing.ts";
import { Download, Maximize2 } from "lucide-react";
import { fromKm } from "../units.ts";
export type Site = Result["sites"][number];
export function download(file: string, content: Blob) {
  const a = document.createElement("a");
  a.download = file;
  a.href = URL.createObjectURL(content);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function pictureSvg(el: SVGSVGElement) {
  const copy = el.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(el.viewBox.baseVal.width));
  copy.setAttribute("height", String(el.viewBox.baseVal.height));
  copy.setAttribute("font-family", "Arial,sans-serif");
  copy.setAttribute("font-size", "12");
  return copy.outerHTML;
}
export async function png(svg: SVGSVGElement, paper: string) {
  const c = document.createElement("canvas"),
    im = new Image();
  im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pictureSvg(svg));
  await im.decode();
  c.width = im.width * 3;
  c.height = im.height * 3;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(im, 0, 0, c.width, c.height);
  c.toBlob((blob) => {
    if (blob) download("coverage.png", blob);
  });
}
export function Figure({
  title,
  children,
  sub,
  tools,
  picture = true,
}: {
  title: string;
  children: ReactNode;
  sub?: string;
  tools?: ReactNode;
  /** False while there is no drawing to save. */
  picture?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useLab(),
    paint = usePaint();
  return (
    <div className="figure" ref={ref}>
      <Section
        cls="plotPanel"
        title={title}
        sub={sub}
        action={
          <div className="inline noPrint">
            {tools}
            {picture && (<button
              className="link"
              onClick={() => {
                const svg = ref.current?.querySelector("svg.dataSvg");
                if (svg) void png(svg as SVGSVGElement, paint.bg);
              }}
            >
              <Download size={16} />
              PNG
            </button>)}
            <button
              className="icon"
              aria-label={t("Fullscreen", "ملء الشاشة", "Agrandir")}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void ref.current?.requestFullscreen();
              }}
            >
              <Maximize2 size={17} />
            </button>
          </div>
        }
      >
        {children}
      </Section>
    </div>
  );
}
export function Legend({ names, palette }: { names: string[]; palette?: string[] }) {
  const paint = usePaint();
  return (
    <div className="scaleLegend">
      {names.map((name, i) => (
        <span key={i}>
          <i style={{ background: (palette ?? paint.series)[i] }} />
          {name}
        </span>
      ))}
    </div>
  );
}
const rad = Math.PI / 180;
export function polar(r: number, a: number) {
  return [r * Math.sin(a * rad), -r * Math.cos(a * rad)];
}
export function Rose({
  sites,
  names,
  select,
  selected,
  step,
}: {
  sites: Site[];
  names: string[];
  select: (n: number) => void;
  selected: number;
  step: number;
}) {
  const { dist, t, n, unit, u } = useLab(),
    paint = usePaint(),
    colors = paint.series;
  const high = Math.max(50, ...sites.flatMap((s) => s.sectors.map((m) => m.max ?? 0))),
    limit = Math.ceil(fromKm(high, unit) / 50) * 50;
  const radius = (v: number) => (fromKm(v, unit) * 191) / limit;
  return (
    <Figure
      title={t("Range by direction", "المدى حسب الاتجاه", "Portée par direction")}
      sub={"P95 · " + rangeLabel(t, sites[0]?.total.basis ?? "position") + " · " + step + "° · " + u}
    >
      <svg viewBox="-265 -232 530 464" className="dataSvg" direction="ltr" fill={paint.sub}>
        {[1, 2, 3, 4].map((i) => (
          <g key={i}>
            <circle r={i * 47.75} fill="none" stroke={paint.grid} strokeDasharray="3 3" />
            <text x="4" y={-i * 47.75 + 12}>
              {n((limit * i) / 4, (limit * i) % 4 ? 1 : 0)}
            </text>
          </g>
        ))}
        {["N", "NE", "E", "SE", "S", "SW", "W", "NW"].map((s, i) => {
          const [x, y] = polar(210, i * 45);
          return (
            <g key={s}>
              <path d={"M0 0L" + x + " " + y} stroke={paint.faint} />
              <text x={x} y={y! + 4} textAnchor="middle">
                {s}
              </text>
            </g>
          );
        })}
        {sites[0]!.sectors.map((_, i) => (
          <path
            key={i}
            d={"M0 0L" + polar(191, sectorStart(i, step)) + "A191 191 0 0 1 " + polar(191, sectorStart(i + 1, step)) + "Z"}
            stroke={paint.grid}
            strokeOpacity=".5"
            fill={i === selected ? paint.mark : "transparent"}
            fillOpacity=".22"
            onClick={() => select(i)}
          />
        ))}
        {sites.map((s, j) =>
          s.sectors.map((m, i) => {
            const a = sectorStart(i, step),
              b = a + step,
              r = radius(m.p95 ?? 0),
              p = polar(r, a),
              v = polar(r, b);
            return m.p95 === null ? null : (
              <g key={i} onClick={() => select(i)} style={{ cursor: "pointer" }}>
                <path d={"M0 0 L" + p + " A" + r + " " + r + " 0 0 1 " + v + " Z"} fill={colors[j]} fillOpacity=".18" />
                <path d={"M" + p + " A" + r + " " + r + " 0 0 1 " + v} stroke={colors[j]} strokeWidth="3" fill="none" />
                <title>
                  {names[j]} · {a}°–{b}° · {dist(m.p95, 1)} · n={m.sampleSize}
                </title>
              </g>
            );
          }),
        )}
        <circle r="5" fill={paint.ink} />
      </svg>
      <Legend names={names} />
    </Figure>
  );
}
