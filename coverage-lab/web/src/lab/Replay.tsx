// Recorded flights played back over the map, with a timeline that shows busy times and gaps.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Search, X } from "lucide-react";
import type { Result } from "../../../src/fleet/worker.ts";
import { AltitudeKey, nothing, planeTint, Stage, type Layers, type Spot } from "./Stage.tsx";
import { busy, byAircraft, flightAt, opening, silences, type Fix, type Flight } from "./playback.ts";
import { usePaint } from "./palette.ts";
import { bearingOf, named } from "./bearing.ts";
import { alarm, useLab } from "./shared.tsx";

const BINS = 120;
/** Pictures per second while playing. */
const FPS = 6;

export function Replay({ data, names, palette }: { data: Result; names: string[]; palette: string[] }) {
  const { t, n, time, dist, dirs, mask, list, overview, markers, hidePlanes } = useLab(),
    paint = usePaint();
  const quiet = mask || hidePlanes || !list.showAircraft;
  const tracks = useMemo(() => data.sites.map((s) => byAircraft(s.trail)), [data]);
  const merged = useMemo(() => {
    const all = new Map<string, Fix[]>(tracks[0]);
    for (const other of tracks.slice(1)) for (const [id, list] of other) if (!all.has(id)) all.set(id, list);
    return all;
  }, [tracks]);
  const [when, seek] = useState(() => opening(merged, data.from, data.to)),
    [speed, rate] = useState(30),
    [playing, play] = useState(false),
    [query, search] = useState(""),
    [chosen, choose] = useState(""),
    [follow, track] = useState(false);
  useEffect(() => {
    seek(opening(merged, data.from, data.to));
    play(false);
    choose("");
    track(false);
  }, [data.from, data.to, merged]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (!document.hidden) seek((v) => Math.min(data.to, v + speed / FPS));
    }, 1000 / FPS);
    return () => clearInterval(id);
  }, [playing, speed, data.to]);
  useEffect(() => {
    if (when >= data.to) play(false);
  }, [when, data.to]);

  const flights = useMemo(() => {
    const out = new Map<string, Flight & { seen: number[] }>();
    tracks.forEach((site, i) => {
      for (const list of site.values()) {
        const f = flightAt(list, when);
        if (!f) continue;
        const old = out.get(f.id);
        if (old) old.seen.push(i);
        else out.set(f.id, { ...f, seen: [i] });
      }
    });
    return out;
  }, [tracks, when]);
  const extent = useMemo(
    () => Math.max(60, ...data.sites.flatMap((s) => s.sectors.map((m) => m.max ?? 0))),
    [data],
  );
  const layers = useMemo((): Layers => {
    const list = [...flights.values()];
    return {
      ...nothing,
      stations: data.sites.flatMap((s, i) => (s.center ? [{ at: s.center as Spot, color: palette[i]!, name: names[i]! }] : [])),
      tracks: list.flatMap((f) => f.tail.map((points) => ({ color: planeTint(f), points, strong: f.id === chosen }))),
      planes: list.map((f) => ({ key: f.id, at: [f.x, f.y] as Spot, heading: f.heading, ft: f.ft, ground: f.ground, label: f.call })),
      chosen,
      follow,
    };
  }, [flights, chosen, follow, palette, data]);
  const counts = useMemo(() => busy(merged, data.from, data.to, BINS), [merged, data]),
    most = Math.max(1, ...counts);
  const gaps = useMemo(() => silences(data.sites.flatMap((s) => s.segments as [number, number][]), data.from, data.to), [data]);
  const before = gaps.filter(([, b]) => b < when - 1).at(-1),
    after = gaps.find(([a]) => a > when + 1);
  const silent = gaps.some(([a, b]) => when >= a && when < b);
  const events = [
    ...markers.map((m) => ({ at: m.time, title: mask ? "•" : m.label })),
    ...(overview?.sites ?? []).flatMap((s) => s.events.map((e) => ({ at: e.start, title: alarm(e, t, dirs) }))),
  ].filter((m) => m.at >= data.from && m.at < data.to);
  const found = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (q.length < 2) return [];
    return [...merged.values()]
      .map((l) => ({ id: l[0]!.id, call: l.find((f) => f.call)?.call ?? "", first: l[0]!.t, last: l.at(-1)!.t }))
      .filter((f) => (f.id + " " + f.call).toUpperCase().includes(q))
      .slice(0, 8);
  }, [query, merged]);
  const open = (f: { id: string; first: number; last: number }) => {
    choose(f.id);
    track(true);
    search("");
    if (when < f.first || when > f.last) seek(Math.min(f.last, f.first + 60));
  };
  const tape = useRef<HTMLDivElement>(null);
  const toTime = (x: number) => {
    const r = tape.current!.getBoundingClientRect();
    return data.from + Math.max(0, Math.min(1, (x - r.left) / r.width)) * (data.to - data.from);
  };
  const share = (v: number) => ((v - data.from) * 100) / (data.to - data.from);
  const f = flights.get(chosen),
    thinned = Math.max(0, ...data.sites.map((s) => s.trailStep ?? 0));
  return (
    <>
      <Stage
        title={time(when, "both")}
        sub={t(`${n(flights.size)} aircraft at this moment`, `${n(flights.size)} طائرة في هذه اللحظة`, `${n(flights.size)} avions à cet instant`)}
        layers={layers}
        extent={extent}
        onPlane={(id) => {
          if (id !== chosen) track(false);
          choose(id);
        }}
        onSpot={() => {
          choose("");
          track(false);
        }}
        card={
          chosen && (
            <div className="stageCard top" role="status">
              <button
                className="icon"
                aria-label={t("Close", "إغلاق", "Fermer")}
                onClick={() => {
                  choose("");
                  track(false);
                }}
              >
                <X />
              </button>
              <strong>{f?.call ?? chosen}</strong>
              {f ? (
                <>
                  <div>
                    {t("Altitude", "الارتفاع", "Altitude")}
                    <bdi>{f.ground ? t("on the ground", "على الأرض", "au sol") : n(f.ft) + " ft"}</bdi>
                  </div>
                  <div>
                    {t("Distance", "المسافة", "Distance")}
                    <bdi dir="auto">
                      {dist(Math.hypot(f.x, f.y))} · {named(bearingOf(f.x, f.y), dirs)}
                    </bdi>
                  </div>
                  <div>
                    {t("Signal", "الإشارة", "Signal")}
                    <bdi>{n(f.rssi, 1)} dBFS</bdi>
                  </div>
                  <div>
                    {t("Seen for", "مدة الرصد", "Suivi pendant")}
                    <bdi>{t(`${n((f.last - f.first) / 60)} min`, `${n((f.last - f.first) / 60)} د`, `${n((f.last - f.first) / 60)} min`)}</bdi>
                  </div>
                  {names.length > 1 && (
                    <div>
                      {t("Seen by", "رصدتها", "Vu par")}
                      <bdi dir="auto">{f.seen.map((i) => names[i]).join(" · ")}</bdi>
                    </div>
                  )}
                  <button className="link" aria-pressed={follow} onClick={() => track(!follow)}>
                    {follow ? t("Stop following", "إيقاف المتابعة", "Ne plus suivre") : t("Follow this aircraft", "متابعة هذه الطائرة", "Suivre cet avion")}
                  </button>
                </>
              ) : (
                <span>{t("Not received at this moment.", "غير مرصودة في هذه اللحظة.", "Non reçu à cet instant.")}</span>
              )}
            </div>
          )
        }
        note={
          quiet
            ? t(
                "Aircraft are hidden. Replay needs permission to display them.",
                "الطائرات مخفية. تتطلب الإعادة السماح بعرضها.",
                "Avions masqués. Autorisez leur affichage pour la relecture.",
              )
            : silent
              ? t("Nothing was recorded at this moment.", "لم يُسجَّل شيء في هذه اللحظة.", "Rien n’a été enregistré à cet instant.")
              : t("Click an aircraft for its details.", "انقر طائرة لعرض تفاصيلها.", "Cliquez un avion pour ses détails.")
        }
        foot={
          <div className="scaleBar">
            <AltitudeKey />
          </div>
        }
      />
      <section className="panel noPrint">
        <div className="player">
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
          <bdi className="when">{time(when)}</bdi>
          <select aria-label={t("Speed", "السرعة", "Vitesse")} value={speed} onChange={(e) => rate(+e.target.value)}>
            {[1, 5, 10, 30, 60, 120].map((v) => (
              <option value={v} key={v}>
                {v}×
              </option>
            ))}
          </select>
          <button className="chip" disabled={!before} onClick={() => before && seek(Math.max(data.from, before[0] - 20))}>
            <ChevronLeft className="forward" />
            {t("Previous gap", "الفجوة السابقة", "Interruption précédente")}
          </button>
          <button className="chip" disabled={!after} onClick={() => after && seek(Math.max(when + 2, after[0] - 20))}>
            {t("Next gap", "الفجوة التالية", "Interruption suivante")}
            <ChevronRight className="forward" />
          </button>
          {!quiet && (
            <label className="search">
              <Search size={16} />
              <input
                type="search"
                aria-label={t("Find a flight", "ابحث عن رحلة", "Chercher un vol")}
                placeholder={t("Find a flight", "ابحث عن رحلة", "Chercher un vol")}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && found[0]) open(found[0]);
                }}
              />
            </label>
          )}
        </div>
        {query.trim().length > 1 && (
          <div className="inline wrap actions">
            {found.map((v) => (
              <button className="chip" key={v.id} onClick={() => open(v)}>
                <bdi>
                  {v.call || v.id} · {time(v.first, "short")}–{time(v.last, "short")}
                </bdi>
              </button>
            ))}
            {!found.length && <small>{t("No such flight in this period.", "لا توجد رحلة مطابقة في هذه الفترة.", "Aucun vol correspondant.")}</small>}
          </div>
        )}
        <div
          className="tape"
          ref={tape}
          role="slider"
          tabIndex={0}
          aria-label={t("Time", "الوقت", "Heure")}
          aria-valuemin={data.from}
          aria-valuemax={data.to}
          aria-valuenow={Math.round(when)}
          aria-valuetext={time(when, "both")}
          onKeyDown={(e) => {
            const step = ({ ArrowLeft: -10, ArrowRight: 10, PageDown: -60, PageUp: 60 } as Record<string, number>)[e.key];
            if (!step) return;
            e.preventDefault();
            seek(Math.max(data.from, Math.min(data.to, when + step)));
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(toTime(e.clientX));
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(toTime(e.clientX));
          }}
        >
          <svg viewBox={"0 0 " + BINS + " 50"} preserveAspectRatio="none" aria-hidden="true">
            {counts.map((v, i) => (
              <rect key={i} x={i + 0.1} width=".8" y={50 - (47 * v) / most} height={(47 * v) / most} fill={paint.accent} opacity=".85" />
            ))}
            <path d={"M0 49.6H" + BINS} stroke={paint.grid} strokeWidth=".8" />
          </svg>
          {events.slice(0, 60).map((v, i) => (
            <button
              key={i}
              className="flag"
              title={time(v.at, "short") + " · " + v.title}
              aria-label={v.title}
              style={{ left: share(v.at) + "%" }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => seek(v.at)}
            />
          ))}
          <i className="needle" style={{ left: share(when) + "%" }} />
        </div>
        <div className="tapeEnds">
          {[0, 0.5, 1].map((k) => (
            <bdi key={k}>{time(data.from + k * (data.to - data.from), data.to - data.from > 86400 ? "both" : "short")}</bdi>
          ))}
        </div>
        {data.sites.length > 1 &&
          data.sites.map((s, i) => (
            <div className="tapeLine" key={i} title={names[i]}>
              {s.segments.map(([a, b], k) => (
                <i key={k} style={{ background: palette[i], left: share(a!) + "%", width: share(b!) - share(a!) + "%" }} />
              ))}
            </div>
          ))}
        <p className="hint">
          {t(
            "Bar height is the number of aircraft. An empty stretch is a recording gap. Orange dots are alerts and markers.",
            "ارتفاع العمود هو عدد الطائرات. المساحة الفارغة فجوة في التسجيل. النقاط البرتقالية تنبيهات وعلامات.",
            "La hauteur indique le nombre d’avions. Un vide est une interruption. Les points orange sont des alertes et repères.",
          )}
          {data.sites.length > 1 && " " + t("The thin lines show when each station was recording.", "تبيّن الخطوط الرفيعة وقت تسجيل كل محطة.", "Les lignes fines montrent l’enregistrement de chaque station.")}
          {thinned > 0 &&
            " " +
              t(
                `Busy period: one position per aircraft every ${thinned} s.`,
                `فترة مزدحمة: موقع واحد لكل طائرة كل ${thinned} ث.`,
                `Période chargée : un point par avion toutes les ${thinned} s.`,
              )}
        </p>
      </section>
    </>
  );
}
