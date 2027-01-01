import { heatAt, usePaint } from "./palette.ts";
import { useMemo, useState } from "react";
import {
  Plane,
  MapPin,
  Radio,
  AudioLines,
  Maximize2,
  Minimize2,
  Search,
  Activity,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import * as api from "../api.ts";
import { numeric, sectors, direction } from "../../../src/server/analysis.ts";
import { periodOf } from "../../../src/collector/periods.ts";
import { altGrid, lowestLine } from "../../../src/server/altitude.ts";
import { blocksOf, type Mode3D } from "../view3d.ts";
import { Band, Empty, More, Section, Seg, useLab, useResource } from "./shared.tsx";
import { Metric, RadarPlot, DirectionRows, ChartMetric, Trend, compass, type GridData } from "./Charts.tsx";

function Plot({
  data,
  planes,
  selected,
  pick,
}: {
  data: GridData;
  planes?: api.LiveAircraft[];
  selected: number;
  pick: (d: number) => void;
}) {
  const { t } = useLab();
  const [metric, set] = useState(0),
    [large, expand] = useState(false);
  const title = t("Coverage by bearing", "التغطية حسب الاتجاه", "Couverture par azimut");
  const label = large ? t("Collapse", "تصغير", "Réduire") : t("Expand", "تكبير", "Agrandir");
  return (
    <Section
      title={title}
      cls={"plotPanel" + (large ? " large" : "")}
      action={
        <div className="inline">
          <ChartMetric value={metric} set={set} />
          <Band />
          <button className="icon" title={label} aria-label={label} onClick={() => expand(!large)}>
            {large ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      }
    >
      <RadarPlot data={data} planes={planes} metric={metric} selected={selected} onSelect={pick} />
      {metric > 0 && (
        <div className="plotNote">
          {t(
            "Cell measurements include all altitudes. Filtering limits visible cells and reach.",
            "قياسات الخلية تشمل جميع الارتفاعات. يحدِّد المرشّح الخلايا الظاهرة والمدى.",
            "Les mesures couvrent toutes les altitudes. Le filtre limite les cellules visibles et la portée.",
          )}
        </div>
      )}
    </Section>
  );
}
function Directions({ data, selected, pick }: { data: GridData; selected: number; pick: (v: number) => void }) {
  const { band, t, dirs, dist } = useLab();
  const rows = sectors(data.reach, band);
  const top = rows.reduce((x, y) => ((y.max ?? 0) > (x.max ?? 0) ? y : x));
  const focus = rows[selected] ?? top;
  return (
    <Section
      title={t("Directional range", "المدى حسب الاتجاه", "Portée par direction")}
      cls="rangePanel"
      action={<More page="compare" />}
    >
      <div className="dirHead">
        <span>{t("Sector", "القطاع", "Secteur")}</span>
        <span>{t("Farthest", "الأبعد", "Maximum")}</span>
        <span>{t("Positions", "المواضع", "Positions")}</span>
      </div>
      <DirectionRows rows={rows} active={selected} pick={pick} />
      <div className="sectorFoot">
        <span>
          {selected < 0
            ? t("Farthest sector", "أبعد قطاع", "Secteur le plus éloigné")
            : t("Selected sector", "القطاع المحدد", "Secteur sélectionné")}
        </span>
        <strong>
          {focus.max !== null || selected >= 0 ? dirs[focus.dir] : "—"} <bdi>{dist(focus.max)}</bdi>
        </strong>
        <small>
          {t("Median sector reach", "وسيط المدى", "Portée médiane")} · <bdi>{dist(focus.reach)}</bdi>
        </small>
      </div>
    </Section>
  );
}

export function Overview() {
  const { live, t, stats, n, km, u, minutes, setMinutes, dist, hidePlanes, list, offline, time, insights, band } = useLab();
  const [selected, pick] = useState(-1),
    [query, search] = useState(""),
    [limit, setLimit] = useState(10);
  const raw = stats?.stats.slice(-50) ?? [];
  if (!live) return <Empty error={offline} />;
  if (offline || !live.feed.ok || live.time - (live.feed.lastOk ?? 0) > 20)
    return (
      <Empty>
        {t(
          "Live feed unavailable · see the timeline for recorded data.",
          "لا توجد قراءة حيّة · السجل الزمني متاح.",
          "Flux en direct indisponible · consultez l’historique.",
        )}
      </Empty>
    );
  const current = live.stats && live.time - live.stats.time < 100 ? live.stats : null;
  const strength =
    current?.messagesValid && numeric(current.strongSignals) ? (100 * current.strongSignals) / current.messagesValid : null;
  const rows = live.window.reach.filter((r) => r.band === -1);
  const far = rows.length ? Math.max(...rows.map((r) => r.maxKm)) : null;
  const reach = rows.length ? Math.max(...rows.map((r) => r.p995Km)) : null;
  const planes = (live.aircraft ?? [])
    .filter(
      (p) =>
        (selected === -1 || direction(Math.floor(p.bearing / 5)) === selected) &&
        (band === -1 || (p.altFt !== null && (p.altFt < 10000 ? 0 : p.altFt < 30000 ? 1 : 2) === band)) &&
        ((p.flight ?? "") + " " + p.hex).toLowerCase().includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => b.distKm - a.distKm);
  const overview = t("Observation window", "مدة الرصد", "Période observée");
  return (
    <>
      <div className="summaryBar">
        <div>
          <Activity size={15} />
          {overview}
          {live.filledSeconds < minutes * 60 - 4 && (
            <small>
              {n(Math.floor(live.filledSeconds / 60))} / {minutes} min
            </small>
          )}
        </div>
        <Seg
          label={overview}
          value={minutes}
          onChange={setMinutes}
          items={[10, 30, 60].map((v) => [v, v + t(" min", " د", " min")])}
        />
      </div>
      <div className="metrics">
        <Metric
          icon={<Plane />}
          label={t("Aircraft now", "الطائرات حاليًا", "Avions actuels")}
          value={n(live.aircraftCount)}
          trend={raw.map((x) => x.aircraft)}
          sub={
            n(live.window.uniqueAircraft) + " " + t("distinct in window", "طائرة مختلفة خلال الفترة", "avions sur la période")
          }
        />
        <Metric
          icon={<MapPin />}
          label={t("Positions / min", "موضع في الدقيقة", "Positions / min")}
          value={n(live.positionsLastMinute)}
          color="var(--blue)"
          trend={stats?.blocks.slice(-24).map((b) => b.positions / 10)}
          sub={n(live.window.positions) + " " + t("total positions", "موضعًا في الفترة", "positions au total")}
        />
        <Metric
          icon={<Radio />}
          label={t("Farthest position", "أبعد موضع", "Distance maximale")}
          value={km(far)}
          unit={u}
          color="var(--violet)"
          trend={stats?.blocks.slice(-24).map((b) => b.maxKm)}
          sub={
            <>
              {t("Best 99.5% reach", "أفضل مدى 99.5٪", "Portée 99,5 %")} · <bdi>{dist(reach)}</bdi>
            </>
          }
        />
        <Metric
          icon={<AudioLines />}
          label={t("Receiver gain", "كسب المستقبِل", "Gain du récepteur")}
          value={n(current?.gainDb, 1)}
          unit="dB"
          color="var(--amber)"
          trend={raw.map((x) => x.gainDb)}
          sub={<More page="gain" />}
        />
      </div>
      {live.gap && (
        <p className="notice">
          {t("Gap in this window", "فجوة في الفترة", "Interruption sur la période")} ·{" "}
          <bdi>
            {time(live.gap.from)} – {time(live.gap.to)}
          </bdi>
        </p>
      )}
      <div className="dashboard">
        <Plot data={live.window} planes={live.aircraft} selected={selected} pick={pick} />
        <Directions data={live.window} selected={selected} pick={pick} />
      </div>
      <div className="split bottomGrid">
        <Section title={t("Receiver health", "حالة المستقبِل", "État du récepteur")} action={<More page="timeline" />}>
          {[
            [t("Signal", "الإشارة", "Signal"), n(current?.signalDbfs, 1) + " dBFS"],
            [t("Noise", "الضجيج", "Bruit"), n(current?.noiseDbfs, 1) + " dBFS"],
            [t("Strong messages", "الرسائل القوية", "Messages forts"), n(strength, 1) + "%"],
            [t("Reference positions / min", "خط أساس المواضع بالدقيقة", "Référence positions/min"), n(insights?.baseline)],
          ].map(([k, v]) => (
            <div className="kv" key={k}>
              {k}
              <bdi>{v}</bdi>
            </div>
          ))}
        </Section>
        {list.showAircraft && !hidePlanes ? (
          <Section
            title={t("Aircraft in view", "الطائرات المرصودة", "Avions visibles") + " · " + n(planes.length)}
            action={
              <label className="search">
                <Search size={16} />
                <input
                  value={query}
                  placeholder={t("Callsign or ICAO", "النداء أو ICAO", "Indicatif ou ICAO")}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            }
          >
            <div className="tableWrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("Aircraft", "الطائرة", "Avion")}</th>
                    <th>{t("Distance", "المسافة", "Distance")}</th>
                    <th>{t("Bearing", "الاتجاه", "Azimut")}</th>
                    <th>{t("Altitude", "الارتفاع", "Altitude")}</th>
                    <th>{t("Signal", "الإشارة", "Signal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {planes.slice(0, limit).map((p) => (
                    <tr key={p.hex}>
                      <td>
                        <bdi>{p.flight || p.hex}</bdi>
                      </td>
                      <td>
                        <bdi>{dist(p.distKm, 1)}</bdi>
                      </td>
                      <td>
                        <bdi>{n(p.bearing)}°</bdi>
                      </td>
                      <td>
                        <bdi>{n(p.altFt)} ft</bdi>
                      </td>
                      <td>
                        <bdi>{n(p.rssi, 1)} dBFS</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!planes.length && <Empty>{t("No matching aircraft", "لا توجد طائرات مطابقة", "Aucun résultat")}</Empty>}
            {planes.length > 10 && (
              <button className="link" onClick={() => setLimit(limit === 10 ? 100000 : 10)}>
                {limit === 10 ? t("View all", "عرض الكل", "Tout voir") : t("Show less", "عرض أقل", "Réduire")}
              </button>
            )}
          </Section>
        ) : (
          <Section title={t("Privacy", "الخصوصية", "Confidentialité")} action={<More page="settings" />}>
            <Empty>{t("Individual aircraft hidden", "تفاصيل الطائرات مخفية", "Avions individuels masqués")}</Empty>
          </Section>
        )}
      </div>
    </>
  );
}

function useWindow() {
  const { station, zone, live } = useLab();
  const [length, setLength] = useState(3600),
    [fixed, set] = useState<number | null>(null);
  const now = live?.time ?? Date.now() / 1000;
  const end = periodOf("block", now, zone).start;
  const range = useResource(station.id, api.fetchRange, 15000).data;
  const latest = range?.last ? Math.min(end, range.last) : end;
  const to = Math.min(latest, fixed ?? latest),
    from = to - length;
  const key = range?.first ? station.id + "/" + from + "/" + to : "";
  const data = useResource(key, (s) => api.fetchWindow(from, to, s), 60000);
  return { range, latest, key, from, to, move: set, length, setLength, data: data.data, error: data.error, fixed };
}
function TimeSelector({ win }: { win: ReturnType<typeof useWindow> }) {
  const { time, t } = useLab();
  const { range, latest, from, to, move, length, setLength } = win;
  const first = range?.first ?? latest;
  const min = Math.min(first + length, latest);
  return (
    <div className="panel controls">
      <div className="spread">
        <div>
          <bdi>
            {time(from, "both")} – {time(to, "both")}
          </bdi>
        </div>
        <Seg
          label={t("Window", "الفترة", "Durée")}
          items={[
            [600, t("10 min", "10 د", "10 min")],
            [3600, t("1 h", "1 س", "1 h")],
            [21600, t("6 h", "6 س", "6 h")],
            [86400, t("24 h", "24 س", "24 h")],
            [604800, t("7 d", "7 أيام", "7 j")],
          ]}
          value={length}
          onChange={(v) => {
            setLength(v);
            move(null);
          }}
        />
      </div>
      <div className="rangeSlider" dir="ltr">
        <button
          className="icon"
          aria-label={t("Earlier", "أقدم", "Précédent")}
          disabled={to <= min}
          onClick={() => move(Math.max(min, to - length))}
        >
          <ArrowLeft />
        </button>
        <input
          type="range"
          aria-label={t("End of window", "نهاية الفترة", "Fin de période")}
          min={min}
          step={600}
          max={latest}
          value={to}
          disabled={latest <= min}
          onChange={(e) => move(+e.target.value)}
        />
        <button
          className="icon"
          aria-label={t("Later", "أحدث", "Suivant")}
          disabled={to >= latest}
          onClick={() => move(Math.min(latest, to + length))}
        >
          <ArrowRight />
        </button>
        <button className="secondary" onClick={() => move(null)} disabled={win.fixed === null}>
          {t("Latest", "الأحدث", "Récent")}
        </button>
      </div>
    </div>
  );
}
function WaitHistory() {
  const { t } = useLab();
  return (
    <Empty>
      {t(
        "Waiting for the first saved 10-minute block.",
        "بانتظار أول كتلة محفوظة من عشر دقائق.",
        "En attente du premier bloc de dix minutes.",
      )}
    </Empty>
  );
}
export function Timeline() {
  const win = useWindow();
  const { from, to, key, data } = win;
  const { t, time, n, go } = useLab();
  const [selected, pick] = useState(-1);
  const series = useResource(key, (s) => api.fetchSeries(from, to, s), 60000).data;
  const defs = [
    ["aircraft", t("Aircraft", "الطائرات", "Avions")],
    ["gainDb", t("Gain", "الكسب", "Gain") + " · dB"],
    ["signalDbfs", t("Signal", "الإشارة", "Signal") + " · dBFS"],
    ["noiseDbfs", t("Noise", "الضجيج", "Bruit") + " · dBFS"],
  ] as const;
  const bars = Array.from({ length: Math.ceil(win.length / 600) }, (_, i) => from + i * 600);
  const byTime = new Map(series?.blocks.map((b) => [b.start, b]));
  const max = Math.max(1, ...(series?.blocks.map((b) => b.positions) ?? []));
  return (
    <>
      <TimeSelector win={win} />
      {!key ? (
        <WaitHistory />
      ) : !data ? (
        <Empty error={win.error} />
      ) : (
        <>
          <Section
            title={t("Positions over time", "المواضع عبر الوقت", "Évolution des positions")}
            sub={
              n(data.positions) +
              " · " +
              t("Saved blocks", "الكتل المحفوظة", "Blocs enregistrés") +
              " " +
              data.blocksWithData +
              "/" +
              data.blocksInWindow
            }
          >
            <div className="histogram" dir="ltr">
              {bars.map((timeKey) => {
                const b = byTime.get(timeKey);
                return (
                  <span
                    key={timeKey}
                    title={time(timeKey, "both") + " · " + n(b?.positions)}
                    className={b ? "" : "missing"}
                    style={{ height: b ? Math.max(1, (b.positions / max) * 100) + "%" : "100%" }}
                  />
                );
              })}
            </div>
            <div className="spread sub" dir="ltr">
              <bdi>{time(from, "both")}</bdi>
              <bdi>{time(to, "both")}</bdi>
            </div>
            <div className="inline wrap">
              {series?.markers.slice(-10).map((m) => (
                <button className="secondary" key={m.id} onClick={() => go("compare", m.id)}>
                  <MapPin size={13} />
                  {time(m.time, "short")} · {m.source === "manual" ? m.label : t("Event", "حدث", "Événement")}
                </button>
              ))}
            </div>
          </Section>
          <div className="dashboard">
            <Plot data={data} selected={selected} pick={pick} />
            <Directions data={data} selected={selected} pick={pick} />
          </div>
          <div className="split">
            {defs.map(([field, label]) => {
              const v = series?.stats.map((r) => r[field]) ?? [],
                valid = v.filter(numeric);
              return (
                <Section
                  key={field}
                  title={label}
                  sub={valid.length ? n(Math.min(...valid), 1) + " – " + n(Math.max(...valid), 1) : "—"}
                >
                  <Trend values={v} height={92} />
                  <div className="spread sub" dir="ltr">
                    {[series?.stats[0], series?.stats.at(-1)].map((r, i) => (
                      <span key={i}>{r ? time(r.time, "both") : ""}</span>
                    ))}
                  </div>
                </Section>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
function Floor3D({ a, low, data }: { a: api.AltitudeResult; low: api.LowResult; data: GridData }) {
  const paint = usePaint();
  const { t, n } = useLab();
  const [mode, change] = useState<Mode3D>("floor"),
    [angle, rotate] = useState(18),
    [tilt, setTilt] = useState(30);
  const blocks = useMemo(() => blocksOf(data.cells, low, mode, a), [a, low, mode, data]);
  const max = Math.max(5, ...blocks.map((b) => b.ring + 1));
  const xy = (a: number, r: number, h: number) => {
    const rad = ((a + angle) * Math.PI) / 180,
      depth = -Math.cos(rad) * r;
    return { x: Math.sin(rad) * r, y: depth * Math.sin((tilt * Math.PI) / 180) - h * Math.cos((tilt * Math.PI) / 180), depth };
  };
  const poly = blocks
    .map((b, i) => {
      const pts = [
        [b.a0, b.ring],
        [b.a0, b.ring + 1],
        [b.a1, b.ring + 1],
        [b.a1, b.ring],
      ].map(([a, r]) => xy(a!, (r! * 238) / max, (b.lo / (mode === "layers" ? 10000 : 50000)) * 155));
      return {
        id: i,
        depth: pts[0]!.depth,
        points: pts.map((p) => p.x + "," + p.y).join(" "),
        color: heatAt(paint, Math.log2(b.n + 1) / 11),
        block: b,
      };
    })
    .sort((a, b) => a.depth - b.depth);
  return (
    <>
      <div className="spread">
        <Seg<Mode3D>
          label="3D"
          value={mode}
          onChange={change}
          items={[
            ["floor", t("Floor", "أرضية الرصد", "Plancher")],
            ["layers", t("Below 10k ft", "تحت 10 آلاف قدم", "Sous 10 000 ft")],
            ["dirs", t("Directions", "الاتجاهات", "Directions")],
          ]}
        />
        <button
          className="secondary"
          onClick={() => {
            rotate(18);
            setTilt(30);
          }}
        >
          <RotateCcw size={15} />
          {t("Reset", "إعادة الضبط", "Réinitialiser")}
        </button>
      </div>
      <div className="floor">
        <svg
          viewBox="-300 -378 600 650"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              rotate((v) => (v + e.movementX + 360) % 360);
              setTilt((v) => Math.min(65, Math.max(10, v + e.movementY / 3)));
            }
          }}
        >
          {[60, 120, 180, 238].map((r) => (
            <ellipse key={r} rx={r} ry={r * Math.sin((tilt * Math.PI) / 180)} stroke={paint.grid} fill="none" />
          ))}
          {poly.map((p) => (
            <polygon key={p.id} points={p.points} fill={p.color} stroke={paint.bg} strokeWidth=".6">
              <title>
                {p.block.ring * 10} km · {n(p.block.lo)} ft · {n(p.block.n)}
              </title>
            </polygon>
          ))}
          {compass.map((d, i) => {
            const q = xy(i * 45, 265, 0);
            return (
              <text key={i} x={q.x} y={q.y} fill={paint.ink} textAnchor="middle">
                {d}
              </text>
            );
          })}
        </svg>
      </div>
      <div className="spread">
        <label>
          {t("Rotate", "الدوران", "Rotation")}{" "}
          <input type="range" value={angle} min={0} max={360} onChange={(e) => rotate(+e.target.value)} />
        </label>
        <label>
          {t("Tilt", "الميل", "Inclinaison")}{" "}
          <input type="range" min={10} max={65} value={tilt} onChange={(e) => setTilt(+e.target.value)} />
        </label>
      </div>
    </>
  );
}
export function Altitude() {
  const win = useWindow(),
    { t, dirs, n, dist } = useLab();
  const { from, to, key } = win;
  const [three, set] = useState(0),
    [dir, choose] = useState(-1);
  const alt = useResource(key, (s) => api.fetchAltitude(from, to, s), 60000),
    low = useResource(three ? key : "", (s) => api.fetchLow(from, to, s), 60000);
  const grid = altGrid(alt.data?.cells ?? [], dir === -1 ? null : dir);
  const line = lowestLine(grid.grid);
  const max = Math.max(1, grid.rings);
  const title = t("Lowest observed altitude", "أدنى ارتفاع مرصود", "Altitude minimale observée");
  return (
    <>
      <TimeSelector win={win} />
      <Section
        title={title}
        action={
          <Seg
            label={title}
            items={[
              [0, "2D"],
              [1, "3D"],
            ]}
            value={three}
            onChange={set}
          />
        }
      >
        {!key ? (
          <WaitHistory />
        ) : !alt.data || !win.data ? (
          <Empty error={alt.error || win.error} />
        ) : three ? (
          low.data ? (
            <Floor3D data={win.data} low={low.data} a={alt.data} />
          ) : (
            <Empty error={low.error} />
          )
        ) : (
          <>
            <select aria-label={t("Direction", "الاتجاه", "Direction")} value={dir} onChange={(e) => choose(+e.target.value)}>
              <option value="-1">{t("All directions", "كل الاتجاهات", "Toutes directions")}</option>
              {dirs.map((d, i) => (
                <option value={i} key={i}>
                  {d}
                </option>
              ))}
            </select>
            {!grid.rings ? (
              <Empty>
                {t(
                  "No airborne positions in this window",
                  "لا توجد مواضع جوية في الفترة",
                  "Aucune position en vol sur cette période",
                )}
              </Empty>
            ) : (
              <svg className="heat" viewBox="0 0 820 380" direction="ltr">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <g key={i}>
                    <text x="4" y={340 - i * 64}>
                      {i * 10}k ft
                    </text>
                    <path d={"M65 " + (336 - i * 64) + "H796"} stroke="var(--line)" />
                    <text x={65 + 141 * i} y="365" textAnchor="middle">
                      {dist(i * 2 * max)}
                    </text>
                  </g>
                ))}
                {grid.grid.map((col, i) =>
                  col.map(
                    (v, j) =>
                      v > 0 && (
                        <rect
                          key={i + "-" + j}
                          x={65 + (i * 705) / max}
                          y={336 - (j + 1) * 6.4}
                          width={705 / max}
                          height={6.3}
                          fill="var(--accent)"
                          opacity={Math.min(1, 0.17 + Math.log1p(v) / 10)}
                        >
                          <title>
                            {dist((i + 0.5) * 10)} · {n(j * 1000)} ft · {n(v)}
                          </title>
                        </rect>
                      ),
                  ),
                )}
                <polyline
                  points={line.map((p) => 65 + (p.distKm * 70.5) / max + "," + (336 - p.altFt * 0.0064)).join(" ")}
                  stroke="var(--mark)"
                  fill="none"
                  strokeWidth="3"
                />
              </svg>
            )}
          </>
        )}
        <p className="hint">
          {t(
            "The 2D line is the 1st percentile, shown after 50 positions per distance ring. The 3D view shows observed floors, not terrain. Gaps can reflect traffic.",
            "الخط في العرض الثنائي هو المئين الأول بعد 50 موضعًا لكل حلقة. المجسّم يعرض أدنى رصد. قد يكون الفراغ نتيجة مسارات الطائرات وليس التضاريس.",
            "La courbe 2D indique le 1er centile dès 50 positions par anneau. La 3D représente les observations. Une zone vide peut refléter le trafic.",
          )}
        </p>
      </Section>
    </>
  );
}
