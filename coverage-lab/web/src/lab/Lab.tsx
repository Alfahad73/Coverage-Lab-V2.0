import { ReportFiles } from "./ReportFiles.tsx";
import { byRange, methods, rangeLabel, RangeNote, TimingInfo, GainProgress } from "./RangeMethods.tsx";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, FileDown, Printer, RefreshCw, SlidersHorizontal } from "lucide-react";
import { csv, alarm, Section, Empty, get, More, useLab, useResource, useSaved, titles, type Translate } from "./shared.tsx";
import { download, Rose, type Site } from "./Figures.tsx";
import { CoverageMap, layerNames } from "./CoverageMap.tsx";
import { Matrix } from "./Matrix.tsx";
import { Replay } from "./Replay.tsx";
import { usePaint } from "./palette.ts";
import { sectorAt, sectorName, takeAim } from "./bearing.ts";
import { dateInput, epoch, useStation } from "./Fleet.tsx";
import type { Result } from "../../../src/fleet/worker.ts";
import type { Metric, RangeMethod } from "../../../src/fleet/study.ts";
import type { LabRecord } from "../../../src/fleet/api.ts";
import type { Report } from "../../../src/server/analysis.ts";
type Sample = Site["total"];
const floors = ["< 5,000 ft", "5,000 – 10,000 ft", "10,000 – 20,000 ft", "20,000 – 30,000 ft", "≥ 30,000 ft", "—"];
const limits = [-2000, 5000, 10000, 20000, 30000, 100000];
const stepName = (a: number, step: number, dirs?: string[]) => (dirs ? sectorName(a, step, dirs) : a * step + "°–" + (a + 1) * step + "°");
function ratio(a: Sample | undefined, n: (v?: number | null, p?: number) => string) {
  return a?.ref.rate == null ? "—" : n(a.ref.rate, 1) + "%";
}
export function Table({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>
                  <bdi>{v}</bdi>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Readings({ labels, values, title }: { labels: string[]; values: (Metric | Sample)[]; title: string }) {
  const { t, n, dist } = useLab();
  return (
    <Section
      title={title}
      sub={t(
        "n and mean use positions. A new visit starts after 60 s or a gap. Continuity uses intervals ≤ 5 s.",
        "n والمتوسط للمواضع · يبدأ عبور جديد بعد 60 ثانية أو انقطاع التسجيل · الاستمرارية نسبة الفواصل حتى 5 ث",
        "n et moyenne par position · nouvelle visite après 60 s ou interruption · continuité ≤ 5 s",
      )}
    >
      <Table
        heads={[
          t("Group", "المجموعة", "Groupe"),
          "n",
          t("Aircraft", "الطائرات", "Avions"),
          t("Passes", "عبورات", "Passages"),
          "P50",
          "P95 · " + rangeLabel(t, values[0]?.basis ?? "position"),
          t("Mean", "المتوسط", "Moyenne"),
          t("Max", "الأقصى", "Max"),
          "RSSI · dBFS",
          t("Continuity", "الاستمرارية", "Continuité"),
          t("Reference", "المرجع", "Référence"),
        ]}
        rows={values.map((m, i) => [
          labels[i],
          n(m.n),
          n(m.aircraft),
          n(m.passes),
          dist(m.p50, 1),
          dist(m.p95, 1),
          dist(m.mean, 1),
          dist(m.max, 1),
          n(m.rssi, 1),
          m.continuity === null ? "—" : n(m.continuity, 1) + "%",
          "ref" in m ? ratio(m, n) : "—",
        ])}
      />
    </Section>
  );
}
function Bars({ labels, values, digits = 1 }: { labels: string[]; values: (number | null)[]; digits?: number }) {
  const { n } = useLab();
  const m = Math.max(1, ...values.map((v) => Math.abs(v ?? 0)));
  return (
    <div className="vbars">
      {values.map((v, i) => (
        <div key={i} title={labels[i] + " · " + n(v, digits)}>
          <small>{n(v, digits)}</small>
          <i style={{ height: v === null ? 0 : (Math.abs(v) * 90) / m + "px" }} />
          <span>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}
function Signal({ data }: { data: Result }) {
  const { t, n, dist, dirs } = useLab(),
    s = data.sites[0]!,
    v = data.summary[0]!;
  return (
    <>
      <Section
        title={t("Receiver statistics", "إحصاءات المستقبِل", "Statistiques du récepteur")}
        sub={t(
          "Receiver-wide minute samples · altitude and range filters apply only to fixes",
          "عينات الدقيقة للمستقبِل كله · مرشحات المدى والارتفاع تخص المواضع فقط",
          "Minutes globales · filtres appliqués uniquement aux positions",
        )}
      >
        <div className="specs">
          {[
            ["Msg/s", n(v.msg, 1)],
            [t("Strong signals", "إشارات قوية", "Signaux forts"), n(v.strong, 2) + " %"],
            [t("Noise floor", "أرضية الضجيج", "Bruit"), n(v.noise, 1) + " dBFS"],
            ["SNR ≈", n(v.signal !== null && v.noise !== null ? v.signal - v.noise : null, 1) + " dB"],
            [
              t("Fixes / s", "مواضع في الثانية", "Positions / s"),
              n(s.covered > 0 && !s.legacy ? s.total.n / s.covered : null, 1),
            ],
            [
              t("Recorded time", "نسبة الزمن المسجّل", "Temps enregistré"),
              n(s.frames ? (100 * s.covered) / (data.to - data.from) : null, 1) + " %",
            ],
          ].map(([k, v]) => (
            <div key={k}>
              {k}
              <bdi>{v}</bdi>
            </div>
          ))}
        </div>
      </Section>
      <Section
        title={t("RSSI distribution · 3 dB bins", "توزيع الإشارة · فئات 3 ديسيبل", "Distribution RSSI · classes de 3 dB")}
        sub={t("Lower edge in dBFS · count", "الحد الأدنى بالديسيبل · عدد القراءات", "Borne basse en dBFS · nombre")}
      >
        {s.histogram.length ? (
          <Bars labels={s.histogram.map(([k]) => String(k))} values={s.histogram.map(([, v]) => v)} digits={0} />
        ) : (
          <Empty>—</Empty>
        )}
      </Section>
      <Section title={t("Mean RSSI by hour", "متوسط الإشارة حسب الساعة", "RSSI moyen par heure")} sub="|dBFS|">
        <Bars labels={s.hours.map((_, i) => String(i).padStart(2, "0"))} values={s.hours.map((q) => q.rssi)} />
      </Section>
      <Section title={t("Position sources", "مصادر المواضع", "Sources de position")}>
        <Table heads={[t("Type", "النوع", "Type"), "n"]} rows={Object.entries(s.sources).map(([k, v]) => [k, n(v)])} />
      </Section>
      <Readings
        title={t("By distance", "حسب المسافة", "Par distance")}
        labels={s.distances.map((_, i) => (i === 11 ? "≥ " + dist(550) : dist(i * 50) + " – " + dist(i * 50 + 50)))}
        values={s.distances}
      />
      <Readings title={t("By altitude", "حسب الارتفاع", "Par altitude")} labels={floors} values={s.heights} />
      <Readings
        title={t("By bearing", "حسب الاتجاه", "Par azimut")}
        labels={s.sectors.map((_, i) => stepName(i, data.step, dirs))}
        values={s.sectors}
      />
    </>
  );
}
function GainDetail({ data }: { data: Result }) {
  const { t, n, dist, insights } = useLab(),
    s = data.sites[0]!,
    raw = data.summary[0]!,
    g = insights?.gain;
  return (
    <>
      <Section
        title={t("Gain trials · observed time", "تجارب الكسب · الوقت المرصود", "Essais de gain · temps observé")}
        sub={t(
          "Mode from equipment history · near < 50 km · far ≥ 150 km · range and position safeguards",
          "الوضع من سجل المعدات · قريب دون 50 كم وبعيد من 150 كم · مراعاة المدى والمواضع",
          "Mode déclaré · proche < 50 km · loin ≥ 150 km · contrôle portée et positions",
        )}
      >
        <p>
          {g?.suggested != null
            ? t(
                "Moderate confidence · verify with a controlled trial.",
                "ثقة متوسطة · تحقّق بتجربة مضبوطة.",
                "Confiance modérée · confirmer par un essai.",
              )
            : t(
                "Insufficient evidence for a recommendation.",
                "أدلة غير كافية للتوصية.",
                "Données insuffisantes pour recommander.",
              )}
        </p>
        <Table
          heads={[
            "Mode · dB",
            "min",
            "n",
            "P95",
            "RSSI",
            t("Near · n", "قريب · n", "Proche · n"),
            t("Far · n", "بعيد · n", "Loin · n"),
            t("Continuity", "الاستمرارية", "Continuité"),
          ]}
          rows={s.gains.map((x) => [
            x.key,
            n(x.seconds / 60, 1),
            n(x.all.n),
            dist(x.all.p95),
            n(x.all.rssi, 1),
            n(x.near.n),
            n(x.far.n),
            n(x.all.continuity, 1),
          ])}
        />
        <Table
          heads={[
            "Gain · dB",
            "min",
            "Msg/s",
            t("Fixes/min", "مواضع بالدقيقة", "Positions/min"),
            t("Strong %", "قوية %", "Forts %"),
          ]}
          rows={raw.gainRows.map((r) => [r.gain, r.n, n(r.msg, 1), n(r.pos, 1), n(r.strong, 2)])}
        />
        <p className="hint">
          {t(
            "Suggestions also require median matched position rate ≥ 98% and median range ≥ 95% of each alternative.",
            "تتطلب التوصية أيضًا الحفاظ على 98٪ من معدل المواضع و95٪ من المدى في وسيط المقارنات لكل بديل.",
            "Conserver au moins 98 % du taux de positions et 95 % de la portée en médiane pour chaque alternative.",
          )}
        </p>
      </Section>
      {s.gains.map((x) => (
        <details className="panel" key={x.key}>
          <summary>{x.key} dB · P95</summary>
          <Readings
            title="P95"
            labels={[...x.dirs.map((_, i) => stepName(i, 45)), ...floors]}
            values={[...x.dirs, ...x.heights]}
          />
        </details>
      ))}
    </>
  );
}
function Compare({ r, names, layer, opacity, palette }: { r: Result & { ids: string[] }; names: string[]; layer: number; opacity: number; palette: string[] }) {
  const { t, n, dist, overview, time } = useLab();
  const [together, set] = useState(true);
  return (
    <>
      <Section
        title={t("Shared airspace", "المجال المشترك", "Espace commun")}
        sub={t(
          "Direct geolocated aircraft only. Unique counts use ICAO over the selected window. Extra time counts aircraft-seconds with one receiver while every feed reported.",
          "طائرات مباشرة معلومة الموقع فقط. التفرد بالمعرّف خلال الفترة. الوقت الإضافي بالثانية لكل طائرة رصدتها محطة واحدة مع وصول جميع الملفات.",
          "ADS-B direct géolocalisé. Unicité par ICAO. Secondes-avion exclusives quand tous les flux répondent.",
        )}
      >
        {r.sites.length < 2 && (
          <p className="notice">
            {t("Add a second station to measure overlap.", "أضف محطة ثانية لقياس التداخل.", "Ajoutez une deuxième station.")}
          </p>
        )}
        {r.sites.length >= 2 && (
          <div className="specs">
            <div>
              {t("Distinct aircraft", "طائرات فريدة", "Avions distincts")}
              <b>{n(r.unique)}</b>
            </div>
            <div>
              {t("Seen by all", "رصدها الجميع", "Vus par tous")}
              <b>{n(r.common)}</b>
            </div>
          </div>
        )}
        <Table
          heads={[
            t("Station", "المحطة", "Station"),
            t("Device / antenna", "الجهاز والهوائي", "Appareil / antenne"),
            t("Height · m", "الارتفاع · م", "Hauteur · m"),
            t("Cable / m", "الكابل / م", "Câble / m"),
            "Gain Ø",
            "Msg/s",
            t("Matched", "متطابقة", "Appariés"),
            t("Only", "منفردة", "Exclusifs"),
            "+ s",
          ]}
          rows={r.sites.map((s, i) => {
            const p = overview?.sites.find((x) => x.id === r.ids[i])?.prefs;
            return [
              names[i],
              (p?.device || "—") + " / " + (p?.antenna || "—"),
              p?.height || "—",
              (p?.cable || "—") + " / " + (p?.length || "—"),
              n(r.summary[i]?.gain, 1),
              n(r.summary[i]?.msg, 1),
              ...(r.sites.length > 1 && s.frames ? [s.shared, s.only, s.extra] : ["—", "—", "—"]),
            ];
          })}
        />
        {r.sites.length > 1 && (
          <Table
            heads={[t("Matched tracks", "مسارات متطابقة", "Pistes appariées"), ...names]}
            rows={[
              [
                t("Continuity %", "الاستمرارية %", "Continuité %") + " · " + r.matchedTracks,
                ...r.commonContinuity.map((v) => n(v, 1)),
              ],
              [
                t("Shared cells", "خلايا مشتركة", "Mailles communes"),
                ...r.sites.map((s) => (s.frames ? s.tiles.filter((x) => x.shared).length : "—")),
              ],
              [
                t("Shared fixes", "مواضع في خلايا مشتركة", "Positions dans les mailles communes"),
                ...r.sites.map((s) => (s.frames ? s.tiles.filter((x) => x.shared).reduce((a, b) => a + b.n, 0) : "—")),
              ],
            ]}
          />
        )}
        <p className="hint">
          {t(
            "Sites, terrain and schedules differ. Shared cells do not imply identical geometry or hardware performance.",
            "تختلف المواقع والتضاريس وساعات العمل. تداخل الخلايا وحده لا يقيس جودة الجهاز.",
            "Relief, sites et horaires différents. Les cellules communes ne prouvent pas la qualité du matériel.",
          )}
        </p>
        <button className="secondary" onClick={() => set(!together)}>
          {together ? t("Side by side", "جنبًا إلى جنب", "Côte à côte") : t("Overlay", "دمج", "Superposer")}
        </button>
      </Section>
      <div className={together ? "" : "split"}>
        {(together ? [r.sites] : r.sites.map((s) => [s])).map((ss, i) => (
          <Rose key={i} step={r.step} sites={ss} names={together ? names : [names[i]!]} select={() => {}} selected={-1} />
        ))}
      </div>
      <Readings
        title={t("Fleet measurements", "قياسات المجموعة", "Mesures du parc")}
        labels={names}
        values={r.sites.map((s) => s.total)}
      />
      <Section title={t("RSSI by distance", "الإشارة حسب المسافة", "RSSI par distance")}>
        <Table
          heads={["dBFS", ...names]}
          rows={r.sites[0]!.distances.map((_, i) => [dist(50 * i) + " +", ...r.sites.map((s) => n(s.distances[i]?.rssi, 1))])}
        />
      </Section>
      <Section
        title={t("Peak per pass · P95 by station", "أقصى مدى لكل عبور · P95 للمحطات", "Pic par passage · P95 des stations")}
      >
        <Table
          heads={[t("Group", "المجموعة", "Groupe"), ...names]}
          rows={[
            [t("Passes", "عبورات", "Passages"), ...r.sites.map((s) => n(s.total.passes))],
            ["P95", ...r.sites.map((s) => dist(s.total.ranges.pass.p95, 1))],
            ...floors.map((h, i) => [
              h,
              ...r.sites.map((s) => dist(s.heights[i]!.ranges.pass.p95, 1) + " · n=" + n(s.heights[i]!.ranges.pass.n)),
            ]),
          ]}
        />
      </Section>
      <Section title={t("P95 by altitude", "مدى P95 حسب الارتفاع", "P95 par altitude")}>
        <Table heads={["ft", ...names]} rows={floors.map((h, i) => [h, ...r.sites.map((s) => dist(s.heights[i]?.p95))])} />
      </Section>
      <Section
        title={t("Candidate handovers", "انتقالات تتبّع محتملة", "Relais possibles")}
        sub={t(
          "Same ICAO · consecutive observations 6–60 seconds apart with plausible displacement.",
          "المعرّف نفسه · تتابع خلال 6 إلى 60 ثانية بمسافة حركة معقولة.",
          "Même ICAO · 6 à 60 secondes et déplacement plausible.",
        )}
      >
        {r.handovers.length ? (
          r.handovers.slice(0, 35).map((h, i) => (
            <div className="kv" key={i}>
              <bdi>
                {time(h.t)} · {h.id}
              </bdi>
              <span>
                {names[h.from]} → {names[h.to]}
              </span>
            </div>
          ))
        ) : (
          <Empty>—</Empty>
        )}
      </Section>
      <CoverageMap data={r} names={names} layer={layer} opacity={opacity} palette={palette} hideFirst={false} />
    </>
  );
}

/** A report that can be saved. With `open` the page's own Export button shows or hides the formats. */
export function Publish({ children, title, open }: { children: ReactNode; title: string; open?: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const { t, lang, mask, toggleMask } = useLab(),
    paint = usePaint();
  const [own, show] = useState(false);
  const preview = open ?? own;
  function snapshot() {
    const el = body.current!.cloneNode(true) as HTMLElement;
    el.querySelectorAll(".heatGrid button").forEach((x) => {
      const v = document.createElement("span");
      v.className = "cell " + x.className;
      v.title = (x as HTMLElement).title;
      v.style.cssText = (x as HTMLElement).style.cssText;
      v.textContent = x.textContent;
      x.replaceWith(v);
    });
    el.querySelectorAll("button,select,input,form,.noPrint,.icon,.link,.stageMap,.stageCard,.stageNote,script").forEach((x) => x.remove());
    el.querySelectorAll("svg:not(.dataSvg)").forEach((x) => x.remove());
    const tables = Array.from(el.querySelectorAll("table"), (tbl) =>
      Array.from(tbl.querySelectorAll("tr"), (tr) => Array.from(tr.cells, (td) => td.textContent ?? "")),
    );
    const result = {
      title,
      language: lang,
      masked: mask,
      period: el.querySelector(".reportStamp")?.textContent ?? null,
      chartSamples: Array.from(el.querySelectorAll(".vbars>div,.heatGrid span"), (x) => x.getAttribute("title") || x.textContent),
      measures: Array.from(el.querySelectorAll(".specs>div,.hint,h2,.notice,.kv"), (x) => x.textContent),
      tables,
    };
    const doc = document.implementation.createHTMLDocument(title);
    doc.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    doc.documentElement.lang = lang;
    const meta = doc.createElement("meta");
    meta.setAttribute("charset", "utf-8");
    doc.head.prepend(meta);
    const style = doc.createElement("style");
    style.textContent =
      "body{font:15px/1.65 Arial;color:#10273c;max-width:1120px;margin:22px auto;padding:0 24px}section,.panel{break-inside:avoid;margin:22px 0}table{font-size:12px;border-collapse:collapse;width:100%}td,th{padding:5px;border-bottom:1px solid #cde;text-align:start}th{background:#e1f5f4}.tableWrap{overflow:auto}.specs{display:flex;flex-wrap:wrap;gap:12px}.specs bdi,.specs b{display:block;font-weight:700}.dataSvg{display:block;width:100%;max-height:460px;border-radius:14px;background:" +
      paint.bg +
      "}.strip{display:flex;flex-wrap:wrap;gap:8px 28px}.strip bdi{font-weight:700}.scaleBar{display:flex;flex-wrap:wrap;gap:14px;font-size:13px}.scaleBar i{display:inline-block;width:14px;height:9px;margin:0 3px}.edge{border-inline-start:6px solid #0a8f80;padding-inline-start:14px}.hint{color:#416178}.vbars{display:flex;align-items:end;gap:8px}.vbars i{display:block;background:#007e76}.scaleLegend span{margin:10px}.scaleLegend i{display:inline-block;width:14px;height:9px;margin:4px}.heatGrid{display:grid;gap:4px;font-size:12px}.heatGrid span{padding:8px 2px;text-align:center;border-radius:6px}.heatGrid .none{background:#eef3f6}";
    doc.head.append(style);
    const h = doc.createElement("h1");
    h.textContent = title;
    doc.body.append(h, el);
    return { html: "<!doctype html>" + doc.documentElement.outerHTML, result };
  }
  const save = (type: string) => {
    const { html, result } = snapshot();
    if (type === "csv") {
      csv("coverage-report", [
        [title],
        [result.period],
        ...result.chartSamples.map((v) => [v]),
        ...result.measures.map((v) => [v]),
        ...result.tables.flatMap((table) => [...table, []]),
      ]);
      return;
    }
    download(
      "coverage-report." + type,
      new Blob([type === "html" ? html : JSON.stringify(result, null, 2)], {
        type: type === "html" ? "text/html;charset=utf-8" : "application/json",
      }),
    );
  };
  return (
    <div className="pub">
      {(open === undefined || open) && (
        <div className="panel shareBar noPrint">
          <button className="chip" aria-pressed={mask} onClick={toggleMask}>
            <i />
            {t("Privacy", "الخصوصية", "Confidentialité")}
          </button>
          {open === undefined && (
            <button className="primary" aria-expanded={own} onClick={() => show(!own)}>
              <FileDown />
              {t("Preview & export", "معاينة وتصدير", "Aperçu et export")}
            </button>
          )}
          {preview && (
            <>
              {["csv", "json", "html"].map((x) => (
                <button className="secondary" key={x} onClick={() => save(x)}>
                  {x.toUpperCase()}
                </button>
              ))}
              <button className="secondary" onClick={() => window.print()}>
                <Printer />
                PDF
              </button>
            </>
          )}
        </div>
      )}
      {preview && (
        <>
          <p className="notice noPrint">
            {mask
              ? t(
                  "Private preview · inspect before sharing",
                  "معاينة خاصة · راجعها قبل النشر",
                  "Aperçu privé · vérifiez avant partage",
                )
              : t(
                  "Review real names and identifiers first or enable privacy.",
                  "راجع الأسماء والمعرّفات أو فعّل الخصوصية قبل المشاركة.",
                  "Contrôlez les noms et identifiants ou activez le mode privé.",
                )}
          </p>
          <iframe title={title} className="preview noPrint" sandbox="" srcDoc={body.current ? snapshot().html : ""} />
        </>
      )}
      <div ref={body} className="published">
        {children}
      </div>
    </div>
  );
}
function Changes({ a, b, names }: { a: Result; b: Result; names: string[] }) {
  const { t, n, dist, dirs } = useLab(),
    x = byRange(a, "pass")!.sites[0]!,
    y = byRange(b, "pass")!.sites[0]!;
  const pct = (z: Site, r: Result) => z.covered / (r.to - r.from);
  const enough =
    [x, y].every((s) => s.total.n >= 500 && (s.total.aircraft ?? 0) >= 10 && (s.total.passes ?? 0) >= 20) &&
    Math.min(x.total.passes!, y.total.passes!) / Math.max(x.total.passes!, y.total.passes!) >= 0.8 &&
    pct(x, a) >= 0.85 &&
    pct(y, b) >= 0.85 &&
    Math.min(x.total.aircraft!, y.total.aircraft!) / Math.max(x.total.aircraft!, y.total.aircraft!) >= 0.8;
  const rows: [string, number | null, number | null][] = [
    [t("Aircraft", "الطائرات", "Avions"), x.total.aircraft, y.total.aircraft],
    [t("Passes", "عبورات", "Passages"), x.total.passes, y.total.passes],
    ["Msg/s", a.summary[0]!.msg, b.summary[0]!.msg],
    [t("Fixes", "مواضع", "Positions"), x.total.n || null, y.total.n || null],
    ["P50 · " + rangeLabel(t, "pass") + " · km", x.total.p50, y.total.p50],
    ["P95 · " + rangeLabel(t, "pass") + " · km", x.total.p95, y.total.p95],
    ["Max km", x.total.max, y.total.max],
    ["RSSI dBFS", x.total.rssi, y.total.rssi],
    [t("Continuity %", "الاستمرارية %", "Continuité %"), x.total.continuity, y.total.continuity],
    [t("Reference %", "المرجع %", "Référence %"), x.total.ref.rate, y.total.ref.rate],
  ];
  const diff = (v: number | null, w: number | null, usable: boolean) =>
    !usable || v === null || w === null ? "—" : (w > v ? "+" : "") + n(w - v, 1);
  return (
    <>
      <p className="notice">
        {enough
          ? t(
              "Comparable sample sizes. Changes are descriptive, not proof of a cause.",
              "حجم العينة متقارب. الفروق وصفية ولا تثبت السبب.",
              "Tailles comparables. Écarts descriptifs sans attribution causale.",
            )
          : t(
              "Insufficient data · require 85% recorded time, 500 fixes, 10 aircraft, 20 passes and counts within 20%.",
              "بيانات غير كافية · يلزم 85٪ من الوقت و500 موضع و10 طائرات و20 عبورًا وتقارب العدد ضمن 20٪.",
              "Données insuffisantes · 85 % du temps, 500 positions, 10 avions, 20 passages et écart ≤ 20 %.",
            )}
      </p>
      <Section title={"A / B · " + rangeLabel(t, "pass")}>
        <p className="hint">
          {t(
            "Each visit contributes one peak. Sector and altitude differences require 20 visits per side with counts within 20%.",
            "لكل عبور قيمة قصوى واحدة. يتطلب فرق القطاعات والارتفاع عشرين عبورًا لكل طرف وتقارب العدد ضمن 20٪.",
            "Un maximum par visite. Les écarts par secteur et altitude exigent 20 visites par période et des effectifs proches à 20 % près.",
          )}
        </p>
        <Table heads={["", ...names, "Δ B − A"]} rows={rows.map(([k, v, w]) => [k, n(v, 1), n(w, 1), diff(v, w, enough)])} />
      </Section>
      <Rose sites={[x, y]} names={names} step={a.step} select={() => {}} selected={-1} />
      <Section title={t("Change by sector and altitude", "التغيّر حسب الاتجاه والارتفاع", "Écart par secteur et altitude")}>
        <Table
          heads={["P95 · " + rangeLabel(t, "pass"), ...names, "Δ km", t("Passes", "العبورات", "Passages") + " A / B"]}
          rows={[...x.sectors, ...x.heights].map((v, i) => {
            const w = [...y.sectors, ...y.heights][i]!;
            return [
              i < x.sectors.length ? stepName(i, a.step, dirs) : floors[i - x.sectors.length],
              dist(v.p95, 1),
              dist(w.p95, 1),
              diff(
                v.p95,
                w.p95,
                enough &&
                  v.sampleSize >= 20 &&
                  w.sampleSize >= 20 &&
                  Math.min(v.sampleSize, w.sampleSize) / Math.max(v.sampleSize, w.sampleSize) >= 0.8,
              ),
              v.sampleSize + " / " + w.sampleSize,
            ];
          })}
        />
      </Section>
    </>
  );
}
function useStudy(ids: string[], from: number, to: number, params: string, reference = false) {
  const { mask, hidePlanes } = useLab();
  const url =
    ids.length && from > 0 && to > from
      ? "/api/fleet/study?ids=" +
        ids.join(",") +
        "&from=" +
        from +
        "&to=" +
        to +
        "&" +
        params +
        (mask || hidePlanes ? "&mask=1" : "") +
        (reference ? "&ref=1" : "")
      : "";
  return useResource(url, (s) => get<Result>(url, s));
}
export function MarkerPassComparison({
  before,
  after,
  duration,
  band,
  automatic,
}: {
  before: number;
  after: number;
  duration: number;
  band: number;
  automatic: boolean;
}) {
  const { t, station, time } = useLab();
  const [run, start] = useState(automatic);
  const ids = run ? [station.id] : [];
  const cutoff = [-2000, 10000, 30000, 100000];
  const args = "step=15" + (band < 0 ? "" : "&low=" + cutoff[band] + "&high=" + cutoff[band + 1]);
  const a = useStudy(ids, before, before + duration, args);
  const b = useStudy(ids, after, after + duration, args);
  const title = t("Pass-based comparison", "مقارنة العبورات", "Comparaison des passages");
  return !run ? (
    <button className="secondary fit" onClick={() => start(true)}>
      {title}
    </button>
  ) : a.data && b.data ? (
    <Publish title={title}>
      <h2>{title}</h2>
      <p className="hint">
        {time(before, "both")} – {time(before + duration, "both")} · {time(after, "both")} – {time(after + duration, "both")}
      </p>
      <Changes a={a.data} b={b.data} names={["A", "B"]} />
    </Publish>
  ) : (
    <Empty error={a.error || b.error} />
  );
}
export function ExperimentResult({ event: e }: { event: LabRecord }) {
  const { t, station, list, time } = useLab(),
    second = e.detail.second,
    ref = e.detail.reference;
  const [radius, setRadius] = useState(1301);
  const args = "step=15&max=" + radius;
  const cmp = second && second !== station.id,
    anchor = ref && ref !== station.id && ref !== second;
  const a = useStudy(
    [station.id, ...(anchor ? [ref] : [])],
    cmp ? e.t : e.t - (e.stop - e.t),
    cmp ? e.stop : e.t,
    args,
    !!anchor,
  );
  const b = useStudy([second || station.id, ...(anchor ? [ref] : [])], e.t, e.stop, args, !!anchor);
  const labels = ["A · " + station.name, "B · " + (list.stations.find((s) => s.id === second)?.name ?? station.name)];
  if (e.stop <= e.t || e.stop > Date.now() / 1000)
    return (
      <p className="notice">
        {t(
          "Check the duration or wait for the end.",
          "تحقّق من المدة أو انتظر انتهاء التجربة.",
          "Vérifiez la durée ou attendez la fin.",
        )}
      </p>
    );
  return (
    <>
      {anchor && (
        <label>
          {t("Common radius", "نصف القطر المشترك", "Rayon commun")}{" "}
          <select value={radius} onChange={(e) => setRadius(+e.target.value)}>
            {[1301, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600].map((v) => (
              <option key={v} value={v}>
                {v === 1301 ? t("All", "الكل", "Tout") : v + " km"}
              </option>
            ))}
          </select>
        </label>
      )}
      {a.data && b.data ? (
        <Publish title={e.detail.title}>
          <h2>{e.detail.title}</h2>
          <p className="hint">
            {time(a.data.from, "both")} – {time(a.data.to, "both")} · {time(b.data.from, "both")} – {time(b.data.to, "both")}
          </p>
          {anchor && (
            <>
              <p className="hint">
                {t("Common radius", "نصف القطر المشترك", "Rayon commun")} · {radius} km
              </p>
              <TimingInfo data={a.data} names={["A", t("Reference", "المرجع", "Référence")]} />
              <TimingInfo data={b.data} names={["B", t("Reference", "المرجع", "Référence")]} />
            </>
          )}
          <Changes a={a.data} b={b.data} names={labels} />
        </Publish>
      ) : (
        <Empty error={a.error || b.error} />
      )}
    </>
  );
}
function Archives() {
  const { station, t, time, n, dist } = useLab(),
    url = "/api/fleet/archive?id=" + station.id;
  const list = useResource(url, (s) => get<Report[]>(url, s), 60000);
  return (
    <Section
      title={t("Scheduled reports", "التقارير المجدولة", "Rapports planifiés")}
      action={<More page="alerts" text={t("Schedule", "الجدولة", "Planifier")} />}
    >
      {!list.data?.length ? (
        <p className="hint">
          {t(
            "Set a schedule in Alerts. Completed intervals will appear here.",
            "حدّد الجدول من التنبيهات. ستظهر الفترات المكتملة هنا.",
            "Planifiez dans Alertes. Les périodes closes apparaîtront ici.",
          )}
        </p>
      ) : (
        list.data.map((r) => (
          <details key={r.start + "-" + r.end}>
            <summary>
              {time(r.start, "date")} – {time(r.end - 1, "date")} · {n(r.positions)}
            </summary>
            <p>
              {n(r.messages)} · {dist(r.max)} · {r.valid} / {r.expected}
            </p>
            <Table heads={["°", "n", "Max"]} rows={r.dirs.map((d) => [d.dir * 45, d.positions, dist(d.max)])} />
          </details>
        ))
      )}
    </Section>
  );
}

export function Lab() {
  const { page, t, n, dist, time, station, list, mask, zone, dirs, hidePlanes } = useLab(),
    paint = usePaint();
  const [basis, setBasis] = useSaved<RangeMethod>("range-basis", "position", (v) => methods.some((k) => k === v));
  const [duration, setDuration] = useSaved("period", 3600, (v) => [600, 3600, 21600, 86400, 604800].includes(Number(v)));
  const [step, divide] = useSaved(
    page === "matrix" ? "division-matrix" : "division",
    page === "matrix" ? 45 : 15,
    (v) => [5, 10, 15, 30, 45].includes(Number(v)),
  );
  const [end, finish] = useState(() => Math.floor(Date.now() / 1000));
  const [custom, setCustom] = useState<number[] | null>(null),
    [level, alt] = useSaved("level", 0, (v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 6);
  const [range, change] = useState([0, 1301]),
    [customHeight, bounds] = useState([0, 5000]);
  const [aim] = useState(() => (page === "direction" ? takeAim() : null));
  const [direct, only] = useState(false),
    [selected, focus] = useState<number | null>(aim ? sectorAt(aim.bearing, step) : null),
    [view, pick] = useState(0);
  const [more, expand] = useState(false),
    [exporting, share] = useState(false),
    [layer, paintBy] = useSaved("map-layer", 0, (v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 9),
    [opacity, fade] = useState(0.9),
    [tints, tint] = useState<Record<number, string>>({}),
    [hideFirst, hide] = useState(false);
  const palette = paint.series.map((c, i) => tints[i] ?? c);
  const others = list.stations.filter((s) => s.id !== station.id && s.demo === station.demo);
  const [chosen, choose] = useState<string[]>(
    page === "overlap" ? others.slice(0, 11).map((s) => s.id) : [],
  );
  const [ref, reference] = useState(""),
    [before, compare] = useState<"" | "period" | "day">(aim?.versus ?? (page === "matrix" || page === "direction" ? "period" : ""));
  const ids = Array.from(new Set([station.id, ...(ref ? [ref] : []), ...chosen])).slice(0, 12);
  const names = ids.map((id) => list.stations.find((a) => a.id === id)?.name ?? "—");
  const low = level === 6 ? customHeight[0]! : level ? limits[level - 1]! : -2000,
    high = level === 6 ? customHeight[1]! : level ? limits[level]! : 100000;
  const [from, to] = custom ?? [end - duration, end];
  const params =
    new URLSearchParams({
      step: String(step),
      low: String(low),
      high: String(high),
      min: String(range[0]),
      max: String(range[1]),
    }) +
    (page === "replay" && !mask && !hidePlanes ? "&replay=1" : "") +
    (direct ? "&direct=1" : "");
  const a = useStudy(ids, from!, to!, params, !!ref);
  // Yesterday only makes sense for periods that do not reach into it.
  const byDay = before === "day" && to! - from! <= 86400,
    back = byDay ? 86400 : to! - from!;
  const b = useStudy(before ? [station.id, ...(ref ? [ref] : [])] : [], from! - back, to! - back, params, !!ref);
  const data = useMemo(() => byRange(a.data, basis), [a.data, basis]),
    site = data?.sites[0],
    previous = useMemo(() => byRange(b.data, basis)?.sites[0], [b.data, basis]),
    i = selected ?? site?.sectors.reduce((idx, v, k, arr) => (v.n > arr[idx]!.n ? k : idx), 0) ?? 0,
    sector = site?.sectors[i];
  const month = () => {
    const d = new Date(),
      last = +new Date(d.getFullYear(), d.getMonth(), 1) / 1000;
    setCustom([+new Date(d.getFullYear(), d.getMonth() - 1, 1) / 1000, last]);
  };
  const pageTitle = titles(t)[page];
  const modes = [titles(t).direction, titles(t).signal, titles(t).gain, titles(t).overlap, titles(t).diagnostics, titles(t).map];
  const screen = page === "exports" ? ["direction", "signal", "gain", "overlap", "diagnostics", "map"][view] : page;
  const relative = byDay
    ? t("Same time yesterday", "الوقت نفسه بالأمس", "Même heure hier")
    : t("Previous period", "الفترة السابقة", "Période précédente");
  const missing = t(
    "No detailed data in this interval. Choose a recorded interval.",
    "لا توجد تفاصيل لهذه الفترة. اختر فترة مسجلة.",
    "Aucune mesure détaillée. Choisissez une période enregistrée.",
  );
  const summary = useStation();
  const onMap = screen === "map" || page === "overlap",
    sectored = page === "matrix" || page === "direction",
    stationed = page === "map" || page === "replay" || page === "overlap";
  const directions = (
    <select
      aria-label={t("Directions", "الاتجاهات", "Directions")}
      value={step}
      onChange={(e) => {
        divide(+e.target.value);
        focus(null);
      }}
    >
      {[45, 30, 15, 10, 5].map((s) => (
        <option value={s} key={s}>
          {t(`${360 / s} directions`, s === 45 ? "8 اتجاهات" : `${360 / s} اتجاهًا`, `${360 / s} directions`)}
        </option>
      ))}
    </select>
  );
  const chipOf = (x: (typeof others)[number]) => (
    <button
      className="chip"
      key={x.id}
      aria-pressed={chosen.includes(x.id)}
      onClick={() => {
        const next = chosen.includes(x.id) ? chosen.filter((k) => k !== x.id) : [...chosen, x.id];
        choose(next);
        if (!next.length) hide(false);
      }}
    >
      <i />
      {x.name}
    </button>
  );
  const strip = site && (
    <div className="panel strip">
      <span>
        {t("Positions", "المواضع", "Positions")}
        <bdi>{site.frames || site.legacy ? n(site.total.n) : "—"}</bdi>
      </span>
      <span>
        P50 / P95
        <bdi>
          {dist(site.total.p50)} / {dist(site.total.p95)}
        </bdi>
      </span>
      <span>
        {t("Signal", "الإشارة", "Signal")}
        <bdi>{n(site.total.rssi, 1)} dBFS</bdi>
      </span>
      <span>
        {t("Continuity", "الاستمرارية", "Continuité")}
        <bdi>{n(site.total.continuity, 1)}%</bdi>
      </span>
    </div>
  );
  const picture = screen === "map" || screen === "replay";
  return (
    <>
      <div className="panel optionBar noPrint">
        <div className="optionRow">
          {page === "exports" && (
            <select aria-label={t("Report", "التقرير", "Rapport")} value={view} onChange={(e) => pick(+e.target.value)}>
              {modes.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label={t("Period", "الفترة", "Période")}
            value={custom ? 0 : duration}
            onChange={(e) => {
              const d = +e.target.value;
              if (d) {
                setDuration(d);
                setCustom(null);
                finish(Math.floor(Date.now() / 1000));
              } else {
                setCustom([from!, to!]);
                expand(true);
              }
            }}
          >
            {(
              [
                [600, t("Last 10 minutes", "آخر 10 دقائق", "10 dernières minutes")],
                [3600, t("Last hour", "آخر ساعة", "Dernière heure")],
                [21600, t("Last 6 hours", "آخر 6 ساعات", "6 dernières heures")],
                [86400, t("Last 24 hours", "آخر 24 ساعة", "24 dernières heures")],
                [604800, t("Last 7 days", "آخر 7 أيام", "7 derniers jours")],
                [0, t("Chosen dates", "تواريخ محددة", "Dates choisies")],
              ] as const
            ).map(([d, label]) => (
              <option key={d} value={d}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label={t("Altitude", "الارتفاع", "Altitude")}
            value={level}
            onChange={(e) => {
              alt(+e.target.value);
              if (+e.target.value === 6) expand(true);
            }}
          >
            {[
              t("All altitudes", "كل الارتفاعات", "Toutes altitudes"),
              ...floors.slice(0, 5),
              t("Chosen altitudes", "ارتفاعات محددة", "Altitudes choisies"),
            ].map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
          {onMap && (
            <select aria-label={t("Map layer", "طبقة الخريطة", "Couche")} value={layer} onChange={(e) => paintBy(+e.target.value)}>
              {layerNames(t).map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          )}
          {sectored && directions}
          {stationed && (
            <>
              {page === "map" && others.length > 0 && (
                <button className="chip" aria-pressed={!hideFirst} onClick={() => chosen.length && hide(!hideFirst)}>
                  <i />
                  {station.name}
                </button>
              )}
              {others.slice(0, 4).map(chipOf)}
            </>
          )}
          <button
            className="chip"
            title={t("Load the latest readings", "تحميل أحدث القراءات", "Charger les dernières mesures")}
            onClick={() => {
              setCustom(null);
              finish(Math.floor(Date.now() / 1000));
              a.reload();
            }}
          >
            <RefreshCw />
            {t("Latest", "الأحدث", "Actualiser")}
          </button>
          <div className="optionEnd">
          <button className="chip" aria-expanded={more} onClick={() => expand(!more)}>
            <SlidersHorizontal />
            {t("More options", "خيارات إضافية", "Plus d’options")}
          </button>
          <button className="primary" aria-expanded={exporting} onClick={() => share(!exporting)}>
            <Download />
            {t("Export", "تصدير", "Exporter")}
          </button>
          </div>
        </div>
        {more && (
          <div className="moreOptions">
            <label>
              {t("Range method", "طريقة قياس المدى", "Méthode de portée")}
              <select value={basis} onChange={(e) => setBasis(e.target.value as RangeMethod)}>
                {methods.map((k) => (
                  <option key={k} value={k}>
                    P95 · {rangeLabel(t, k)}
                  </option>
                ))}
              </select>
            </label>
            {!sectored && (
              <label>
                {t("Directions", "الاتجاهات", "Directions")}
                {directions}
              </label>
            )}
            <label>
              {t("Independent reference", "مرجع مستقل", "Référence indépendante")}
              <select value={ref} disabled={!others.length} onChange={(e) => reference(e.target.value)}>
                <option value="">{t("None", "بدون", "Aucune")}</option>
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {level === 6 && (
              <label>
                {t("Altitude · ft", "الارتفاع · قدم", "Altitude · ft")}
                <span className="pairInput">
                  {[0, 1].map((k) => (
                    <input
                      key={k}
                      type="number"
                      value={customHeight[k]}
                      onChange={(e) => bounds(customHeight.map((x, i) => (i === k ? +e.target.value : x)))}
                    />
                  ))}
                </span>
              </label>
            )}
            {onMap && (
              <label>
                {t("Opacity", "الشفافية", "Opacité")}
                <input type="range" min=".2" max="1" step=".05" value={opacity} onChange={(e) => fade(+e.target.value)} />
              </label>
            )}
            <div className="wide">
              <label className="tick">
                <input type="checkbox" checked={direct} onChange={() => only(!direct)} />
                {t("Direct ADS-B only", "رصد ADS-B المباشر فقط", "ADS-B direct seulement")}
              </label>
              <label className="tick">
                {t("Compare with", "مقارنة مع", "Comparer à")}
                <select value={before} onChange={(e) => compare(e.target.value as typeof before)}>
                  <option value="">{t("Nothing", "بلا مقارنة", "Rien")}</option>
                  <option value="period">{t("Previous period", "الفترة السابقة", "Période précédente")}</option>
                  <option value="day">{t("Same time yesterday", "الوقت نفسه بالأمس", "Même heure hier")}</option>
                </select>
              </label>
              {(stationed ? others.slice(4) : others).map(chipOf)}
              {onMap &&
                names.map((v, i) => (
                  <label className="tick" key={i}>
                    <input type="color" value={palette[i]} onChange={(e) => tint({ ...tints, [i]: e.target.value })} />
                    {v}
                  </label>
                ))}
            </div>
            <form
              key={from + "-" + to}
              className="wide"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget),
                  a = epoch(String(form.get("start"))),
                  b = epoch(String(form.get("end")));
                if (b > a && b - a <= 32 * 86400) {
                  setCustom([a, b]);
                  change([+form.get("min")!, +form.get("max")!]);
                }
              }}
            >
              <label>
                {t("From · device time", "من · توقيت الجهاز", "Début · appareil")}
                <input type="datetime-local" name="start" required defaultValue={dateInput(from!)} />
              </label>
              <label>
                {t("To", "إلى", "Fin")}
                <input type="datetime-local" name="end" required defaultValue={dateInput(to!)} />
              </label>
              <label>
                {t("Distance · km", "المسافة · كم", "Distance · km")}
                <span className="pairInput">
                  <input type="number" name="min" defaultValue={range[0]} min="0" />
                  <input type="number" name="max" defaultValue={range[1]} min="1" />
                </span>
              </label>
              <button className="secondary">{t("Apply · up to 32 days", "تطبيق · حتى 32 يومًا", "Appliquer · 32 jours max.")}</button>
              <button type="button" className="link" onClick={month}>
                {t("Last month", "الشهر السابق", "Mois précédent")}
              </button>
            </form>
          </div>
        )}
      </div>
      {page === "exports" && (
        <>
          <ReportFiles />
          <Archives />
        </>
      )}
      {a.error || from! >= to! || low >= high ? (
        <Empty>
          {t(
            "Range unavailable. Check limits or shorten the period for large data sets.",
            "تعذّر عرض النطاق. تحقّق من الحدود أو قصّر المدة للبيانات الكبيرة.",
            "Plage indisponible. Vérifiez ou réduisez la période.",
          )}
        </Empty>
      ) : !data || !site ? (
        <Empty />
      ) : (
        <Publish open={exporting} title={(page === "exports" ? modes[view] : pageTitle) + " · " + station.name}>
          {page === "exports" && <HistoryReport from={from!} to={to!} />}
          <div className="reportStamp">
            <b>
              {station.name} · {page === "exports" ? modes[view] : pageTitle}
            </b>
            <bdi>
              {time(data.from, "both")} — {time(data.to, "both")} · {zone}
            </bdi>
          </div>
          {!site.frames && !site.legacy && <p className="notice">{missing}</p>}
          {!picture && strip}
          {ref && (
            <>
              <p className="hint">
                {t("Intersection", "التقاطع", "Intersection")} · {range[0]}–{range[1]} km · {low}–{high} ft
              </p>
              <TimingInfo data={data} names={names} />
            </>
          )}
          {screen === "gain" && page === "exports" && <GainProgress />}
          {screen === "direction" && (
            <>
              <div className="fleetSplit">
                <Rose
                  names={[...names, ...(previous ? [relative] : [])]}
                  sites={[...data.sites, ...(previous ? [previous] : [])]}
                  selected={i}
                  select={focus}
                  step={step}
                />
                <Section title={stepName(i, step, dirs)} sub={"P95 · " + rangeLabel(t, basis) + " · n=" + n(sector?.sampleSize)}>
                  <select value={i} onChange={(e) => focus(+e.target.value)}>
                    {site.sectors.map((_, j) => (
                      <option value={j} key={j}>
                        {stepName(j, step, dirs)}
                      </option>
                    ))}
                  </select>
                  {sector &&
                    [
                      ["P50", dist(sector.p50, 1)],
                      ["P95", dist(sector.p95, 1)],
                      [relative + " · P95", dist(previous?.sectors[i]?.p95, 1)],
                      ["RSSI", n(sector.rssi, 1) + " dBFS"],
                      ["n", n(sector.n)],
                      [t("Aircraft", "طائرات", "Avions"), n(sector.aircraft)],
                      [t("Passes", "عبورات", "Passages"), n(sector.passes)],
                      [t("Reference", "المرجع", "Référence"), ratio(sector, n)],
                    ].map(([k, v]) => (
                      <div className="kv" key={k}>
                        {k}
                        <bdi>{v}</bdi>
                      </div>
                    ))}
                  <More page="matrix" />
                </Section>
              </div>
              <Readings
                labels={site.sectors.map((_, i) => stepName(i, step, dirs))}
                values={site.sectors}
                title={titles(t).direction}
              />
              <Readings
                labels={floors}
                values={site.heights}
                title={t("Range by altitude", "المدى حسب الارتفاع", "Portée par altitude")}
              />
              {previous && b.data && <Changes a={b.data} b={data} names={[relative, station.name]} />}
            </>
          )}
          {screen === "matrix" && <Matrix s={site} prior={previous} past={relative} step={step} />}
          {screen === "signal" && <Signal data={data} />}
          {screen === "gain" && <GainDetail data={data} />}
          {screen === "overlap" && <Compare r={{ ...data, ids }} names={names} layer={layer} opacity={opacity} palette={palette} />}
          {screen === "map" && (
            <CoverageMap
              data={previous ? { ...data, sites: [...data.sites, previous] } : data}
              names={previous ? [...names, relative] : names}
              layer={layer}
              opacity={opacity}
              palette={palette}
              hideFirst={hideFirst && data.sites.length > 1}
            />
          )}
          {screen === "replay" && <Replay data={data} names={names} palette={palette} />}
          {picture && strip}
          {screen === "diagnostics" && (
            <Section title={titles(t).diagnostics}>
              {summary?.events
                .filter((e) => e.start < to! && (!e.end || e.end >= from!))
                .map((v, j) => (
                  <div className="kv" key={j}>
                    {alarm(v, t, dirs)}
                    <bdi>
                      {time(v.start, "both")} · {n(v.baseline, 1)} → {n(v.current, 1)}
                    </bdi>
                  </div>
                ))}
              <p className="hint">
                {t(
                  "Compare matched traffic and receiver health before changing equipment.",
                  "قارن حركة متقاربة وصحة المستقبِل قبل تغيير المعدات.",
                  "Comparez trafic et état du récepteur avant toute modification.",
                )}
              </p>
            </Section>
          )}
          <details className="aboutNumbers">
            <summary>{t("About these numbers", "عن هذه الأرقام", "À propos de ces chiffres")}</summary>
            <RangeNote basis={basis} m={site.total} details={screen === "direction" || page === "exports"} />
          {site.legacy > 0 && (
            <p className="hint">
              {t(
                "Includes older recorder-time fixes without source timestamps. They are excluded from matching.",
                "يتضمن مواضع قديمة بتوقيت المسجّل دون توقيت المصدر. استُبعدت من المطابقة.",
                "Les anciens relevés sans horodatage source sont exclus des appariements.",
              )}
            </p>
          )}
            {picture && (
              <p className="hint">
                {t(
                  "Recorded positions only. Each cell is 10 km wide. An empty area can mean no flights, no reception or a gap in the recording.",
                  "مواضع مسجّلة فقط. عرض الخلية 10 كم. المنطقة الفارغة قد تعني عدم وجود رحلات أو استقبال أو فجوة في التسجيل.",
                  "Positions enregistrées uniquement. Mailles de 10 km. Une zone vide peut signifier aucun vol, aucune réception ou une interruption.",
                )}
              </p>
            )}
          </details>
        </Publish>
      )}
    </>
  );
}

function HistoryReport({ from, to }: { from: number; to: number }) {
  const { station, markers, overview, t, n, dist, time } = useLab();
  const path = "/api/fleet/report?ids=" + station.id + "&from=" + from + "&to=" + to;
  const history = useResource(path, (s) => get<Report[]>(path, s));
  const r = history.data?.[0];
  const marks = markers.filter((m) => m.time >= from && m.time < to);
  if (!r) return <Empty error={history.error} />;
  const events =
    overview?.sites.find((s) => s.id === station.id)?.events.filter((e) => e.start < to && (!e.end || e.end >= from)) ?? [];
  return (
    <Section
      title={t("Saved history · all altitudes", "السجل المحفوظ · كل الارتفاعات", "Historique · toutes altitudes")}
      sub={t(
        "Includes available 10-minute blocks. Detailed filters apply to the sections below.",
        "يشمل فترات العشر دقائق المحفوظة. تنطبق المرشحات التفصيلية على الأقسام التالية.",
        "Blocs de 10 min disponibles. Filtres détaillés appliqués ci-dessous.",
      )}
    >
      <div className="specs compact">
        {[
          [t("Positions", "المواضع", "Positions"), r.blocks ? n(r.positions) : "—"],
          [t("Messages", "الرسائل", "Messages"), r.minutes ? n(r.messages) : "—"],
          ["Max", dist(r.max)],
          [t("Usable / expected", "صالحة / متوقعة", "Valides / attendus"), r.valid + " / " + r.expected],
          [t("Events", "الحوادث", "Incidents"), n(events.length)],
          [t("Markers", "العلامات", "Repères"), n(marks.length)],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <bdi>{v}</bdi>
          </div>
        ))}
      </div>
      {marks.slice(0, 16).map((m) => (
        <div className="kv" key={m.id}>
          <span>{m.label}</span>
          <bdi>{time(m.time, "both")}</bdi>
        </div>
      ))}
      <p className="hint">
        {r.valid < r.expected
          ? t(
              "Partial recording. Check gaps before interpreting performance.",
              "سجل جزئي. افحص الفجوات قبل تفسير الأداء.",
              "Enregistrement partiel. Vérifiez les lacunes.",
            )
          : t(
              "Compare similar traffic periods before adjusting gain.",
              "قارن فترات متقاربة الحركة قبل تعديل الكسب.",
              "Comparez des trafics similaires avant de régler le gain.",
            )}
      </p>
    </Section>
  );
}
