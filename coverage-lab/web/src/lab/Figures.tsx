import { useState, useRef, useEffect, type ReactNode } from "react";
import type { Result } from "../../../src/fleet/worker.ts";
import { rangeLabel } from "./RangeMethods.tsx";
import { Section, useLab, Empty } from "./shared.tsx";
import { Download, Maximize2, Play, Pause } from "lucide-react";
import { fromKm } from "../units.ts";
export const colors = [
  "#20dbb5",
  "#ffb752",
  "#70adff",
  "#f48ba9",
  "#be9cf9",
  "#85d45b",
  "#58d6f6",
  "#e27757",
  "#b5cdff",
  "#eed246",
  "#dd4e92",
  "#ade2d5",
];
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
export async function png(svg: SVGSVGElement) {
  const c = document.createElement("canvas"),
    im = new Image();
  im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pictureSvg(svg));
  await im.decode();
  c.width = im.width * 3;
  c.height = im.height * 3;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#10273c";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(im, 0, 0, c.width, c.height);
  c.toBlob((blob) => {
    if (blob) download("coverage.png", blob);
  });
}
export function Figure({ title, children, sub }: { title: string; children: ReactNode; sub?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useLab();
  return (
    <div className="figure" ref={ref}>
      <Section
        cls="plotPanel"
        title={title}
        sub={sub}
        action={
          <>
            <button
              className="link"
              onClick={() => {
                const svg = ref.current?.querySelector("svg.dataSvg");
                if (svg) void png(svg as SVGSVGElement);
              }}
            >
              <Download size={16} />
              PNG
            </button>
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
          </>
        }
      >
        {children}
      </Section>
    </div>
  );
}
export function Legend({ names, palette = colors }: { names: string[]; palette?: string[] }) {
  return (
    <div className="scaleLegend">
      {names.map((name, i) => (
        <span key={i}>
          <i style={{ background: palette[i] }} />
          {name}
        </span>
      ))}
    </div>
  );
}
const rad = Math.PI / 180;
function polar(r: number, a: number) {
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
  const { dist, t, n, unit, u } = useLab();
  const high = Math.max(50, ...sites.flatMap((s) => s.sectors.map((m) => m.max ?? 0))),
    limit = Math.ceil(fromKm(high, unit) / 50) * 50;
  const radius = (v: number) => (fromKm(v, unit) * 191) / limit;
  return (
    <Figure
      title={t("Range by direction", "المدى حسب الاتجاه", "Portée par direction")}
      sub={"P95 · " + rangeLabel(t, sites[0]?.total.basis ?? "position") + " · " + step + "° · " + u}
    >
      <svg viewBox="-265 -232 530 464" className="dataSvg" direction="ltr" fill="#c2d7e4">
        {[1, 2, 3, 4].map((i) => (
          <g key={i}>
            <circle r={i * 47.75} fill="none" stroke="#416079" strokeDasharray="3 3" />
            <text x="4" y={-i * 47.75 + 12}>
              {n((limit * i) / 4, 1)}
            </text>
          </g>
        ))}
        {["N", "NE", "E", "SE", "S", "SW", "W", "NW"].map((s, i) => {
          const [x, y] = polar(210, i * 45);
          return (
            <g key={s}>
              <path d={"M0 0L" + x + " " + y} stroke="#42627a" strokeOpacity=".55" />
              <text x={x} y={y! + 4} textAnchor="middle">
                {s}
              </text>
            </g>
          );
        })}
        {sites[0]!.sectors.map((_, i) => (
          <path
            key={i}
            d={"M0 0L" + polar(191, i * step) + "A191 191 0 0 1 " + polar(191, (i + 1) * step) + "Z"}
            stroke="#5c7589"
            strokeOpacity=".23"
            fill={i === selected ? "#f7b95533" : "transparent"}
            onClick={() => select(i)}
          />
        ))}
        {sites.map((s, j) =>
          s.sectors.map((m, i) => {
            const a = i * step,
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
        <circle r="5" fill="white" />
      </svg>
      <Legend names={names} />
    </Figure>
  );
}
export function Geographic({ data, names, replay = false }: { data: Result; names: string[]; replay?: boolean }) {
  const { t, n, time, dist, mask, list, station, overview, markers, live, hidePlanes } = useLab();
  const [layer, set] = useState(0),
    [opacity, fade] = useState(0.85),
    [zoom, scale] = useState(1),
    [palette, color] = useState(colors);
  const [when, seek] = useState(data.from),
    [speed, rate] = useState(10),
    [playing, play] = useState(false),
    [query, search] = useState("");
  const [hidden, hide] = useState<number[]>([]);
  useEffect(() => {
    seek(data.from);
    play(false);
  }, [data.from]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => seek((v) => Math.min(data.to, v + 0.25 * speed)), 250);
    return () => clearInterval(id);
  }, [playing, data.to, speed]);
  useEffect(() => {
    if (when >= data.to) play(false);
  }, [when, data.to]);
  const layers = [
    t("Position density", "كثافة المواضع", "Densité"),
    t("Altitude", "الارتفاع", "Altitude"),
    "RSSI",
    t("Unique cells", "خلايا منفردة", "Zones exclusives"),
    t("Overlap", "التداخل", "Recouvrement"),
    t("Track handover", "انتقال التتبّع", "Relais"),
    t("3D altitude", "ارتفاع مجسّم", "Altitude 3D"),
    t("Reference gaps", "فجوات المرجع", "Écarts de référence"),
    t("Direction", "الاتجاه", "Direction"),
    t("Live aircraft", "الطائرات الحية", "Avions en direct"),
  ];
  const extent = Math.max(
    60,
    ...data.sites.map((s) => s.tiles.reduce((r, p) => Math.max(r, Math.abs(p.x) + 12, Math.abs(p.y) + 12), 0)),
  );
  const unit = (193 * zoom) / extent,
    cell = 10 * unit;
  const three = layer === 6;
  const privateView = mask || hidePlanes || !list.showAircraft;
  const selected = query.toUpperCase().trim();
  const events = [
    ...markers.map((m) => ({ at: m.time, title: mask ? "•" : m.label })),
    ...(overview?.sites ?? []).flatMap((s) => s.events.map((e) => ({ at: e.start, title: e.kind }))),
  ].filter((m) => m.at >= data.from && m.at < data.to);
  const actual = data.sites[0]!;
  const step = Math.max(0, ...data.sites.map((s) => s.trailStep ?? 0));
  const name = t("Measured positions", "المواضع المرصودة", "Positions observées");
  const [pos, move] = useState([0, 0]);
  const drag = useRef<number[]>([]);
  return (
    <>
      {replay && (
        <Section
          title={time(when, "both")}
          sub={t(
            "Drag to seek. Dots expire after 5 seconds. Gaps break paths.",
            "حرّك المؤشر. تختفي النقاط بعد 5 ثوانٍ وتقطع الفجوات المسارات.",
            "Faites glisser. Points valides 5 s, trajets interrompus aux lacunes.",
          ) +
            (step > 0 ? " " + t(`Busy period: one fix per aircraft every ${step} s.`, `فترة مزدحمة: موقع واحد لكل طائرة كل ${step} ث.`, `Période chargée : un point par avion toutes les ${step} s.`) : "")}
        >
          <div className="playRow">
            <button
              className="primary"
              aria-label={t("Play / pause", "تشغيل وإيقاف", "Lecture / pause")}
              onClick={() => {
                if (when >= data.to) seek(data.from);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <input
              type="range"
              dir="ltr"
              min={data.from}
              max={data.to}
              step="1"
              value={when}
              onChange={(e) => seek(+e.target.value)}
            />
            <select value={speed} onChange={(e) => rate(+e.target.value)}>
              {[1, 5, 10, 30, 60, 120].map((v) => (
                <option value={v} key={v}>
                  {v}×
                </option>
              ))}
            </select>
            {!privateView && <input placeholder="ICAO / Callsign" value={query} onChange={(e) => search(e.target.value)} />}
          </div>
          {data.sites.map((s, i) => (
            <div className="playLine" dir="ltr" key={i}>
              {s.segments.map(([a, b], k) => (
                <i
                  key={k}
                  style={{
                    background: palette[i],
                    left: ((a - data.from) * 100) / (data.to - data.from) + "%",
                    width: (100 * (b - a)) / (data.to - data.from) + "%",
                  }}
                />
              ))}
              {events.map((m, k) => (
                <button
                  key={k}
                  title={m.title}
                  onClick={() => seek(m.at)}
                  style={{ left: ((m.at - data.from) * 100) / (data.to - data.from) + "%" }}
                />
              ))}
              <b style={{ left: ((when - data.from) * 100) / (data.to - data.from) + "%" }} />
            </div>
          ))}
          {!actual.segments.some(([a, b]) => when >= a && when <= b) && (
            <span className="warn">{t("No recorded fixes here", "لا توجد قراءات مسجلة هنا", "Aucune mesure ici")}</span>
          )}
          {privateView && (
            <p className="notice">
              {t(
                "Aircraft are hidden. Replay requires permission to display aircraft.",
                "المعرّفات مخفية. تتطلب الإعادة السماح بعرض الطائرات.",
                "Avions masqués. Autorisez leur affichage pour la relecture.",
              )}
            </p>
          )}
          <div className="inline wrap">
            {events.slice(0, 25).map((v, i) => (
              <button className="link" key={i} onClick={() => seek(v.at)}>
                {time(v.at, "short")} · {v.title}
              </button>
            ))}
          </div>
        </Section>
      )}
      <div className="panel inline wrap mapOptions">
        {!replay && (
          <select value={layer} onChange={(e) => set(+e.target.value)}>
            {layers.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        )}
        <label>
          {t("Opacity", "الشفافية", "Opacité")}{" "}
          <input type="range" min=".15" max="1" step=".05" value={opacity} onChange={(e) => fade(+e.target.value)} />
        </label>
        <label>
          {t("Zoom", "تكبير", "Zoom")}{" "}
          <input type="range" min=".5" max="6" step=".25" value={zoom} onChange={(e) => scale(+e.target.value)} />
        </label>
        <button
          className="link"
          onClick={() => {
            move([0, 0]);
            scale(1);
          }}
        >
          {t("Reset", "إعادة ضبط", "Réinitialiser")}
        </button>
        {names.map((v, i) => (
          <label key={i}>
            <input
              type="checkbox"
              checked={!hidden.includes(i)}
              onChange={() => hide(hidden.includes(i) ? hidden.filter((h) => h !== i) : [...hidden, i])}
            />
            {v}
            <input
              type="color"
              value={palette[i]}
              onChange={(e) => color(palette.map((c, j) => (i === j ? e.target.value : c)))}
            />
          </label>
        ))}
      </div>
      <Figure
        title={replay ? t("Recorded tracks", "مسارات مسجّلة", "Trajectoires enregistrées") : layers[layer]!}
        sub={
          name + " · " + t("Local coordinates · north up", "إحداثيات محلية · الشمال للأعلى", "Coordonnées locales · nord en haut")
        }
      >
        <svg
          className="dataSvg"
          viewBox="-325 -225 650 450"
          direction="ltr"
          fill="#a6c7da"
          style={{ touchAction: "none", cursor: "grab" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = [e.clientX, e.clientY, ...pos];
          }}
          onPointerMove={(e) => {
            if (!drag.current.length) return;
            const f = 650 / e.currentTarget.clientWidth,
              d = drag.current;
            move([d[2]! + (e.clientX - d[0]!) * f, d[3]! + (e.clientY - d[1]!) * f]);
          }}
          onPointerUp={() => (drag.current = [])}
          onPointerCancel={() => (drag.current = [])}
        >
          <g transform={"translate(" + pos[0] + "," + pos[1] + ") scale(1," + (three ? 0.6 : 1) + ")"}>
            {Array.from({ length: 21 }, (_, i) => (
              <path
                key={i}
                d={"M-550 " + (i - 10) * 50 + "h1100 M" + (i - 10) * 50 + " -550v1100"}
                stroke="#365067"
                opacity=".5"
              />
            ))}
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <g key={f}>
                <circle r={f * extent * unit} fill="none" stroke="#57839b" strokeDasharray="3 5" />
                <text x={5} y={-f * extent * unit + 12}>
                  {dist(extent * f)}
                </text>
              </g>
            ))}
            {data.sites.map((s, i) => {
              if (hidden.includes(i)) return null;
              const max = Math.max(1, ...s.tiles.map((v) => v.n));
              const paths = new Map<string, Site["trail"]>();
              if (replay)
                for (const p of s.trail)
                  if (p.t <= when && p.t >= when - 120 && (!selected || (p.id + " " + p.call).toUpperCase().includes(selected))) {
                    if (!paths.has(p.id)) paths.set(p.id, []);
                    paths.get(p.id)!.push(p);
                  }
              return (
                <g key={i} fill={palette[i]} opacity={opacity}>
                  {!replay &&
                    layer !== 7 &&
                    layer !== 8 &&
                    s.tiles.map((p, k) => {
                      if (
                        (layer === 3 && p.shared) ||
                        (layer === 4 && !p.shared) ||
                        (layer === 2 && p.rssi === null) ||
                        ((layer === 1 || three) && p.alt === null)
                      )
                        return null;
                      const x = p.x * unit,
                        y = -p.y * unit - cell,
                        z = three ? Math.max(0, p.alt ?? 0) / 420 : 0;
                      const c =
                        layer === 2
                          ? "hsl(" + Math.min(245, Math.max(0, -p.rssi! * 6)) + " 85% 61%)"
                          : layer === 1 || three
                            ? "hsl(" + Math.max(15, 200 - (p.alt ?? 0) / 230) + " 83% 57%)"
                            : palette[i];
                      return (
                        <g key={k}>
                          <title>
                            {names[i]} · {n(p.n)} · {n(p.rssi, 1)} dBFS · {n(p.alt)} ft
                          </title>
                          {three && <path d={"M" + x + " " + y + "v-" + z} stroke={c} strokeWidth={cell * 0.8} />}
                          <rect
                            x={x}
                            y={y - z}
                            width={cell}
                            height={cell}
                            fill={c}
                            opacity={layer === 0 ? 0.18 + (0.82 * Math.log(1 + p.n)) / Math.log(1 + max) : 0.8}
                          />
                        </g>
                      );
                    })}
                  {!replay &&
                    layer === 8 &&
                    s.sectors.map((m, j) => {
                      if (!m.p95 || !s.center) return null;
                      const [x, y] = polar(m.p95 * unit, (j + 0.5) * data.step);
                      return (
                        <path
                          key={j}
                          d={"M" + s.center[0]! * unit + " " + -s.center[1]! * unit + "l" + x + " " + y}
                          stroke={palette[i]}
                          strokeWidth="4"
                        />
                      );
                    })}
                  {s.center && <circle cx={s.center[0]! * unit} cy={-s.center[1]! * unit} r="5" stroke="white" strokeWidth="2" />}
                  {Array.from(paths, ([id, pp]) => {
                    const p = pp.at(-1)!;
                    const valid = s.segments.some(([a, b]) => a <= when && b + 1 >= when && p.t >= a - 1);
                    if (!valid) return null;
                    return (
                      <g key={id}>
                        <path
                          fill="none"
                          stroke={palette[i]}
                          strokeWidth="1.6"
                          d={pp
                            .map(
                              (v, k) =>
                                (!k || v.gap !== pp[k - 1]!.gap || v.t - pp[k - 1]!.t > 5 ? "M" : "L") +
                                v.x * unit +
                                " " +
                                -v.y * unit,
                            )
                            .join("")}
                        />
                        {when - p.t <= 5 && (
                          <g>
                            <circle cx={p.x * unit} cy={-p.y * unit} r="3.5" />
                            <text x={p.x * unit + 5} y={-p.y * unit - 4}>
                              {p.call || id}
                            </text>
                            <title>
                              {id} · {p.ft} ft
                            </title>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {layer === 9 &&
              !privateView &&
              live?.feed.ok &&
              live.aircraft?.map((p) => {
                const [x, y] = polar(p.distKm * unit, p.bearing);
                return (
                  <g key={p.hex}>
                    <path transform={"translate(" + x + " " + y + ")"} d="M0 -6L5 6 0 3 -5 6Z" fill="white" />
                    <text x={x! + 7} y={y}>
                      {p.flight || p.hex}
                    </text>
                  </g>
                );
              })}
            {layer === 7 &&
              Object.entries(actual.cells).map(([k, v]) => {
                const rate = v.ref.rate;
                if (rate === null) return null;
                const d = 50 * (+k % 12) + 25,
                  a = (Math.floor(+k / 12) + 0.5) * data.step,
                  [x, y] = polar(d * unit, a);
                return (
                  <circle key={k} cx={x} cy={y} r="6" fill={rate < 60 ? "#ff9074" : rate < 85 ? "#f4ce6c" : "#23d8b7"}>
                    <title>{n(rate, 1)}%</title>
                  </circle>
                );
              })}
            {layer === 5 &&
              data.handovers.map((h, i) => (
                <circle key={i} fill="white" cx={h.x * unit} cy={-h.y * unit} r="4">
                  <title>
                    {time(h.t)} · {names[h.from]} → {names[h.to]}
                  </title>
                </circle>
              ))}
          </g>
          <text x="288" y="-197">
            N ↑
          </text>
        </svg>
        <Legend palette={palette} names={names} />
      </Figure>
      <p className="hint">
        {layer === 7 && !data.pairedSeconds
          ? t("A simultaneous reference is required.", "يلزم مرجع متزامن.", "Référence simultanée requise.")
          : t(
              "Recorded fixes only. Grid cells are 10 km wide. A blank area may mean no traffic or missing data. Brighter cells have more fixes. Drag to pan.",
              "مواضع مرصودة فقط. الخلية بعرض 10 كم. الفراغ قد يعني غياب الحركة أو البيانات. الإضاءة تزيد مع عدد المواضع. اسحب لتحريك الخريطة.",
              "Positions reçues uniquement. Mailles de 10 km. Une zone vide peut manquer de trafic ou de relevés. Faites glisser pour déplacer.",
            )}
      </p>
    </>
  );
}
