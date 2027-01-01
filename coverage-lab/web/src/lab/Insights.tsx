import { MarkerPassComparison } from "./Lab.tsx";
import { GainProgress } from "./RangeMethods.tsx";
import { ChannelCheck } from "./ReportFiles.tsx";
import { useState } from "react";
import {
  AudioLines,
  Radio,
  Activity,
  ShieldCheck,
  Bell,
  BellRing,
  CheckCircle2,
  FileDown,
  Printer,
  TriangleAlert,
  MapPin,
} from "lucide-react";
import { Band, Empty, Section, Seg, alarm, csv, get, markerTitle, More, useLab, useResource } from "./shared.tsx";
import { DirectionRows, Metric, RadarPlot, Trend } from "./Charts.tsx";
import * as api from "../api.ts";
import { numeric, sectors, type Comparison } from "../../../src/server/analysis.ts";
import { fromKm } from "../units.ts";

export function Gain() {
  const { t, stats, insights, n, dist, time, live } = useLab();
  if (!insights) return <Empty />;
  const g = insights.gain,
    raw = stats?.stats ?? [],
    selected = g.suggested;
  const current = live?.feed.ok && live.stats && live.time - live.stats.time < 100 ? live.stats.gainDb : null;
  const title = t("Suggested gain for a trial", "كسب مقترح للتجربة", "Gain suggéré pour un essai");
  return (
    <>
      <div className="split">
        <Section title={title} cls="recommend" action={<ShieldCheck />}>
          <h3>
            {numeric(selected)
              ? n(selected, 1) + " dB"
              : g.comparable
                ? t("No clear winner", "لا يتفوق إعداد بوضوح", "Aucun avantage net")
                : t("Collecting evidence", "جارٍ جمع الأدلة", "Collecte de données")}
          </h3>
          <p>
            {numeric(selected)
              ? t(
                  "Estimated minimum advantage in messages per second per aircraft",
                  "أقل تحسّن تقديري في معدل الرسائل لكل طائرة",
                  "Avantage minimal estimé en messages par seconde et par avion",
                ) +
                " · " +
                n(g.advantage, 1) +
                "%"
              : t(
                  "Keep your current setting until there are enough stable, comparable periods. Changes are never applied automatically.",
                  "أبقِ الإعداد الحالي حتى تتوفر فترات مستقرة وقابلة للمقارنة. لن تُطبّق تغييرات تلقائيًا.",
                  "Conservez le réglage actuel en attendant assez de périodes comparables. Aucun réglage automatique.",
                )}
          </p>
          <div className="inline wrap">
            <span>
              {t("Last reading", "آخر قراءة", "Dernière mesure")}{" "}
              <bdi>
                {n(current, 1)} dB · {current != null && live?.stats ? n(Math.max(0, live.time - live.stats.time)) + " s" : "—"}
              </bdi>
            </span>
            <span>
              {t("Eligible gains", "القيم المؤهلة", "Gains admissibles")} {g.eligible}/{g.samples.length}
            </span>
          </div>
        </Section>
        <Section
          title={t("Gain over time", "الكسب عبر الوقت", "Gain au fil du temps")}
          sub={t("Last 6 hours · dB", "آخر 6 ساعات · dB", "6 dernières heures · dB")}
        >
          {raw.length > 1 ? (
            <>
              <Trend height={122} values={raw.map((r) => r.gainDb)} />
              <div className="spread sub" dir="ltr">
                {[raw[0], raw.at(-1)].map((r, i) => (
                  <bdi key={i}>
                    {time(r!.time, "short")} · {n(r?.gainDb, 1)} dB
                  </bdi>
                ))}
              </div>
            </>
          ) : (
            <Empty>{t("Waiting for minute samples", "بانتظار قراءات الدقائق", "En attente des mesures")}</Empty>
          )}
        </Section>
      </div>
      <p className="hint">
        {t(
          "Gain comes from stats.json about once per minute. Auto gain may change between samples. Aircraft RSSI is read from binCraft or aircraft.json.",
          "يأتي الكسب من stats.json نحو مرة في الدقيقة. قد يتغير الضبط الآلي بين العينات. تُقرأ إشارة الطائرة من binCraft أو aircraft.json.",
          "Le gain provient de stats.json chaque minute environ. Le mode automatique peut varier entre les mesures. Le RSSI vient de binCraft ou aircraft.json.",
        )}
      </p>
      <GainProgress />
      <Section
        title={t("Observed settings", "القيم المرصودة", "Réglages observés")}
        sub={t(
          "Last 7 days · medians · recalculated every 10 minutes",
          "آخر 7 أيام · قيم وسيطة · تُحدّث كل عشر دقائق",
          "7 derniers jours · médianes · mise à jour toutes les 10 minutes",
        )}
        action={<More page="markers" />}
      >
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                {[
                  t("Gain", "الكسب", "Gain"),
                  t("Samples", "عينات", "Mesures"),
                  t("Stable blocks", "كتل مستقرة", "Blocs stables"),
                  t("Matched blocks", "كتل متقابلة", "Blocs appariés"),
                  t("Msg/s/aircraft", "رسائل/ث/طائرة", "Msg/s/avion"),
                  t("Strong", "قوية", "Forts"),
                  t("Signal", "الإشارة", "Signal"),
                  t("Noise", "الضجيج", "Bruit"),
                  t("Minute max", "أبعد رصد بالدقيقة", "Max. par minute"),
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.samples.map((r) => (
                <tr key={r.gain} className={selected === r.gain ? "highlight" : ""}>
                  <td>
                    <bdi>{n(r.gain, 1)} dB</bdi>
                    {r.gain === current && <i className="greenDot" />}
                  </td>
                  <td>{r.count}</td>
                  <td>{r.stable}</td>
                  <td>{r.matched}</td>
                  <td>{n(r.rate, 2)}</td>
                  <td>
                    <bdi>{n(r.strong, 1)}%</bdi>
                  </td>
                  <td>
                    <bdi>{n(r.signal, 1)} dBFS</bdi>
                  </td>
                  <td>
                    <bdi>{n(r.noise, 1)} dBFS</bdi>
                  </td>
                  <td>
                    <bdi>{dist(r.range)}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!g.samples.length && <Empty>{t("No gain readings yet", "لم تصل قيم الكسب بعد", "Aucune valeur de gain")}</Empty>}
        <p className="hint">
          {t(
            "A stable 10-minute block requires one observed gain, 8 usable samples and at least 5 aircraft per sample. Rates approximate valid messages divided by time and visible aircraft.",
            "تتطلب كل كتلة مستقرة مدتها 10 دقائق قيمة كسب واحدة و8 عينات صالحة بحد أدنى 5 طائرات لكل عينة. يقدّر المعدل من الرسائل الصالحة والزمن والطائرات الظاهرة.",
            "Chaque bloc stable de 10 min exige un seul gain et 8 mesures avec 5 avions au minimum. Le taux estime les messages valides par seconde et par avion visible.",
          )}
        </p>
      </Section>
      <Section title={t("How the suggestion works", "كيف يُحسب الاقتراح؟", "Méthode de sélection")}>
        <p className="hint">
          {t(
            "We compare at least two observed settings, each with 3 matched blocks across two or more time and traffic groups. A candidate must outperform every eligible alternative by at least 5% in median relative rate, with no more than a 1 percentage point increase in strong messages. Traffic and automatic gain can bias this estimate. Verify it with a controlled trial.",
            "نقارن قيمتين مرصودتين على الأقل في 3 كتل متطابقة لكل قيمة ضمن مجموعتين أو أكثر حسب الوقت وكثافة الطيران. نرشّح قيمة إذا تفوقت على كل بديل مؤهّل بما لا يقل عن 5٪ في وسيط التحسّن النسبي، ولم ترتفع نسبة الرسائل القوية بأكثر من نقطة مئوية. قد تتأثر النتيجة بالحركة والكسب التلقائي، لذا تحقّق بتجربة مضبوطة.",
            "Au moins deux gains observés, chacun avec 3 blocs appariés sur deux groupes horaires et de trafic ou plus. Le candidat doit battre chaque alternative admissible de 5 % au moins en amélioration relative médiane, sans hausse des messages forts de plus d’un point. Vérifiez cette estimation par un essai contrôlé.",
          )}
        </p>
      </Section>
    </>
  );
}

export function Compare() {
  const { t, markers, markerId, insights, station, live, list, band, dirs, time, dist, u, n, unit } = useLab();
  const [chosen, choose] = useState(markerId ?? 0),
    [days, offset] = useState(2),
    [dir, select] = useState(0);
  const [mode, change] = useState(0);
  const others = list.stations.filter((s) => s.id !== station.id);
  const [second, pick] = useState(others[0]?.id ?? "");
  const [hours, duration] = useState(1);
  const automatic = insights?.automatic;
  const id = chosen || automatic?.id;
  const selected = markers.find((m) => m.id === id);
  const auto = !!automatic && id === automatic.id && days === 2;
  const query = mode === 0 && id && !auto ? api.withStation("/api/insights/change?id=" + id + "&days=" + days) : "";
  const result = useResource(query, (s) => get<Comparison>(query, s), 60000);
  const c = auto ? automatic : result.data;
  const to = Math.floor((live?.time ?? Date.now() / 1000) / 600) * 600;
  const pair = useResource(mode === 1 && second ? second + "-" + to + "-" + hours : "", (s) =>
    api.fetchPair(second, to - hours * 3600, to, s),
  );
  const choices = t("Measurement", "القياس", "Mesure"),
    by = t("Before & after", "قبل وبعد", "Avant et après");
  const general = t(
    "Select a saved change to compare two matching days in six 4-hour periods.",
    "اختر علامة لمقارنة يومين متناظرين على ست فترات، كل منها أربع ساعات.",
    "Sélectionnez un repère pour comparer deux journées en six tranches de quatre heures.",
  );
  const group = c?.data[band + 1] ?? [],
    detail = group[dir];
  const max = Math.max(20, ...group.map((r) => Math.abs(r.delta ?? 0)));
  const delta = (v: number | null) => (numeric(v) ? (v > 0 ? "+" : "") + n(fromKm(v, unit), 1) : "—");
  const verdict = (s: string) =>
    (
      ({
        up: t("Repeated increase", "زيادة متكررة", "Hausse répétée"),
        down: t("Repeated decrease", "انخفاض متكرر", "Baisse répétée"),
        mixed: t("Inconclusive", "غير حاسم", "Non concluant"),
        few: t("Insufficient data", "بيانات غير كافية", "Données insuffisantes"),
      }) as Record<string, string>
    )[s];
  const scale = pair.data ? Math.max(50, ...[...pair.data.a.reach, ...pair.data.b.reach].map((r) => r.maxKm)) : 0;
  return (
    <>
      <div className="spread wrap">
        <Seg
          label={choices}
          items={[
            [0, by],
            [1, t("Two stations", "محطتان", "Deux stations")],
          ]}
          value={mode}
          onChange={change}
        />
        <Band />
      </div>
      {mode === 1 ? (
        <>
          {!others.length ? (
            <Section
              title={t("Another station is required", "تحتاج محطة ثانية", "Une autre station est nécessaire")}
              action={<More page="stations" />}
            >
              <p className="hint">
                {t(
                  "Only intervals recorded by both stations are included.",
                  "تُقارن الفترات المسجّلة في المحطتين فقط.",
                  "Seules les périodes communes sont retenues.",
                )}
              </p>
            </Section>
          ) : (
            <>
              <div className="spread panel controls">
                <select
                  aria-label={t("Other station", "المحطة الأخرى", "Autre station")}
                  value={second}
                  onChange={(e) => pick(e.target.value)}
                >
                  {others.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <Seg
                  label={choices}
                  value={hours}
                  items={[
                    [1, "1 h"],
                    [6, "6 h"],
                    [24, "24 h"],
                  ]}
                  onChange={duration}
                />
              </div>
              {!pair.data ? (
                <Empty error={pair.error} />
              ) : (
                <>
                  <p className="hint">
                    {t("Shared blocks", "الكتل المشتركة", "Blocs communs")} {pair.data.sharedBlocks}/{pair.data.blocksInWindow}
                  </p>
                  <div className="split">
                    {[pair.data.a, pair.data.b].map((p, i) => (
                      <Section key={i} title={i ? others.find((s) => s.id === second)?.name : station.name}>
                        <RadarPlot data={p} commonMax={scale} />
                        <DirectionRows rows={sectors(p.reach, band)} />
                      </Section>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <Section
            title={t("Change analysis", "تحليل التعديل", "Analyse du changement")}
            sub={general}
            action={<More page="markers" />}
          >
            <div className="spread wrap">
              <select
                className="grow"
                aria-label={t("Change", "التعديل", "Changement")}
                value={chosen}
                onChange={(e) => choose(+e.target.value)}
              >
                <option value="0">
                  {t(
                    "Automatic · latest manual change or gain",
                    "تلقائي · أحدث علامة يدوية أو كسب",
                    "Auto · dernier repère manuel ou gain",
                  )}
                </option>
                {markers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {time(m.time, "both")} · {markerTitle(m, t)}
                  </option>
                ))}
              </select>
              <Seg
                label={by}
                value={days}
                onChange={offset}
                items={[
                  [2, t("2 days earlier", "قبل يومين", "2 jours avant")],
                  [7, t("Week earlier", "قبل أسبوع", "7 jours avant")],
                ]}
              />
            </div>
            {selected && (
              <p className="hint">
                <FlagLabel />
                {markerTitle(selected, t)} · <bdi>{time(selected.time, "both")}</bdi>
              </p>
            )}
            {c && (
              <div className="comparisonDates">
                <div>
                  {t("Before", "قبل", "Avant")}
                  <bdi>{time(c.before, "both")}</bdi>
                </div>
                <div>
                  {t("After", "بعد", "Après")}
                  <bdi>{time(c.after, "both")}</bdi>
                </div>
                <div>
                  {t("Elapsed periods", "الفترات المنقضية", "Périodes écoulées")}
                  <bdi>{c.progress} / 6</bdi>
                </div>
              </div>
            )}
          </Section>
          {!id ? (
            <Empty>{t("Add a marker to start", "أضف علامة للبدء", "Ajoutez un repère")}</Empty>
          ) : !c ? (
            <Empty error={result.error} />
          ) : (
            <>
              {c.missing ? (
                <p className="notice">
                  {t(
                    "No usable baseline before this change. Select a later marker or a different interval.",
                    "لا توجد فترة سابقة صالحة لهذا التعديل. اختر علامة أحدث أو فاصلًا مختلفًا.",
                    "Période de référence indisponible. Choisissez un autre repère ou intervalle.",
                  )}
                </p>
              ) : (
                c.progress < 6 && (
                  <p className="notice">
                    {t(
                      "Waiting for recorded periods. Full window ends",
                      "بانتظار اكتمال التسجيل. تنتهي المقارنة في",
                      "Collecte en cours. Fin de la période",
                    )}{" "}
                    <bdi>{time(c.end, "both")}</bdi>
                  </p>
                )
              )}
              {c.progress > 0 && !c.missing && (
                <MarkerPassComparison
                  key={c.id + "-" + c.days}
                  before={c.before}
                  after={c.after}
                  duration={c.progress * 14400}
                  band={band}
                  automatic={selected?.kind === "antenna"}
                />
              )}
              {(c.other > 0 || c.gains.some((v) => v > 1)) && (
                <p className="notice">
                  {t(
                    "Other markers or gain changes can affect this result.",
                    "قد تؤثر علامات أو تغييرات كسب أخرى على النتيجة.",
                    "D’autres événements ou gains peuvent influencer le résultat.",
                  )}{" "}
                  {t("Other markers", "علامات أخرى", "Autres repères")} · {c.other}
                </p>
              )}
              <div className="split">
                <Section
                  title={t("Median reach change", "وسيط تغير المدى", "Écart médian de portée") + " · " + u}
                  sub={t(
                    "Position-based P99.5 by slice · select a direction to inspect six periods",
                    "حسب المواضع P99.5 لكل شريحة · اختر اتجاهًا لفحص الفترات الست",
                    "P99,5 des positions par tranche · choisissez une direction pour six périodes",
                  )}
                >
                  {group.map((r, i) => (
                    <button key={i} className="diffRow" aria-pressed={dir === i} onClick={() => select(i)}>
                      <span>{dirs[i]}</span>
                      <span className="delta" dir="ltr">
                        <i
                          style={{
                            width: (Math.abs(r.delta ?? 0) * 50) / max + "%",
                            left: 50 + (Math.min(0, r.delta ?? 0) * 50) / max + "%",
                            background: (r.delta ?? 0) < 0 ? "var(--red)" : "var(--accent)",
                          }}
                        />
                      </span>
                      <bdi>{delta(r.delta)}</bdi>
                      <small>{r.count}/6</small>
                    </button>
                  ))}
                </Section>
                <Section title={dirs[dir]} sub={verdict(detail?.state ?? "few")}>
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{t("Hours", "الساعات", "Heures")}</th>
                          <th>{t("Before", "قبل", "Avant")}</th>
                          <th>{t("After", "بعد", "Après")}</th>
                          <th>Δ {u}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail?.pairs.map((p, i) => (
                          <tr key={i}>
                            <td>
                              <bdi>
                                {time(c.after + i * 14400, "short")}–{time(c.after + (i + 1) * 14400, "short")}
                              </bdi>
                            </td>
                            {p.why ? (
                              <td colSpan={3}>
                                {p.why === "waiting"
                                  ? t("Pending", "قيد الانتظار", "En attente")
                                  : p.why === "gaps"
                                    ? t("Missing readings", "قراءات ناقصة", "Données manquantes")
                                    : t("Small sample", "عينة صغيرة", "Échantillon faible")}
                              </td>
                            ) : (
                              <>
                                <td>
                                  <bdi>{dist(p.before, 1)}</bdi>
                                </td>
                                <td>
                                  <bdi>{dist(p.after, 1)}</bdi>
                                </td>
                                <td>
                                  <bdi>{delta(p.diff)}</bdi>
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              </div>
              <p className="hint">
                {t(
                  "The same 5 or more slices must have 20 positions each on both sides. A repeated change needs at least 20 km in 4 of 6 periods with no opposite change that large. This is a screening rule, not proof of cause.",
                  "يلزم تطابق خمس شرائح على الأقل مع 20 موضعًا في كل شريحة على الجانبين. التغيّر المتكرر يتجاوز أو يساوي 20 كم في 4 فترات من 6 دون فرق مماثل بالعكس. هذه قاعدة استرشادية لا تثبت السبب.",
                  "Au moins cinq secteurs fins communs de 20 positions chacun. Écart répété si au moins 20 km sur 4 périodes sur 6 sans écart inverse aussi fort. Cette règle ne prouve pas la cause.",
                )}
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}
function FlagLabel() {
  return <MapPin size={14} />;
}
export function Alerts() {
  const { t, dirs, n, time, dist, insights, notify, setNotify } = useLab();
  const [filter, set] = useState(0),
    [denied, deny] = useState(false);
  const supported = typeof Notification !== "undefined";
  const enabled = notify && supported && Notification.permission === "granted";
  const ask = async () => {
    if (enabled) {
      setNotify(false);
      return;
    }
    try {
      if (!supported || (await Notification.requestPermission()) !== "granted") {
        deny(true);
        return;
      }
      setNotify(true);
      deny(false);
      new Notification("Coverage Lab", { body: t("Notifications enabled", "فُعّلت الإشعارات", "Notifications activées") });
    } catch {
      deny(true);
    }
  };
  const events = insights?.events ?? [];
  const rows = events.filter((e) => filter === 0 || !!e.end === (filter === 2));
  const active = t("Active", "نشطة", "Actives"),
    closed = t("Closed", "منتهية", "Terminées");
  return (
    <>
      <Section
        title={t("Local monitoring", "المراقبة المحلية", "Surveillance locale")}
        action={
          <button className="primary" onClick={ask}>
            {enabled ? <Bell /> : <BellRing />}
            {enabled
              ? t("Disable notifications", "إيقاف الإشعارات", "Désactiver les notifications")
              : t("Enable notifications", "تفعيل الإشعارات", "Activer les notifications")}
          </button>
        }
      >
        <p className="hint">
          {t(
            "Alerts are logged while the recorder runs. Browser notifications require permission and an open dashboard tab. If the recorder stops, the open tab can warn you. Gaps are logged on restart.",
            "يُحفظ السجل أثناء تشغيل المسجّل. تتطلب إشعارات المتصفح إذنًا وتبويبًا مفتوحًا، ويمكن للتبويب التنبيه عند توقف المسجّل. تُسجّل الفجوات عند إعادة التشغيل.",
            "Les événements sont enregistrés pendant le fonctionnement. Les notifications nécessitent une autorisation et un onglet ouvert. L’onglet peut avertir en cas d’arrêt. Les interruptions sont signalées au redémarrage.",
          )}
        </p>
        {denied && (
          <p role="alert" className="notice">
            {t(
              "Check notification permissions in your browser.",
              "تحقّق من إذن الإشعارات في المتصفح.",
              "Vérifiez les autorisations du navigateur.",
            )}
          </p>
        )}
      </Section>
      <Section
        title={t("Alert log", "سجل التنبيهات", "Journal des alertes")}
        action={
          <Seg
            label={t("Filter", "تصفية", "Filtrer")}
            value={filter}
            onChange={set}
            items={[
              [0, t("All", "الكل", "Toutes")],
              [1, active],
              [2, closed],
            ]}
          />
        }
      >
        {!rows.length && (
          <Empty>
            {insights
              ? t("No matching alerts", "لا توجد تنبيهات مطابقة", "Aucune alerte correspondante")
              : t("Monitoring is starting", "بدء المراقبة", "Démarrage de la surveillance")}
          </Empty>
        )}
        {rows.map((e, i) => (
          <div className="event" key={i}>
            {e.end ? <CheckCircle2 className="green" /> : <TriangleAlert className="red" />}
            <div>
              <strong>{alarm(e, t, dirs)}</strong>
              <small>
                <bdi>
                  {time(e.start, "both")} – {e.end ? time(e.end, "both") : active}
                </bdi>
              </small>
            </div>
            {numeric(e.baseline) && (
              <bdi>
                {e.kind === "direction" ? dist(e.baseline) : n(e.baseline)} →{" "}
                {e.kind === "direction"
                  ? dist(e.current)
                  : n(e.current, 1) +
                    (e.kind === "weak"
                      ? " / min"
                      : e.kind === "gain"
                        ? " dB"
                        : e.kind === "messages"
                          ? " msg/s"
                          : e.kind === "range"
                            ? " km"
                            : e.kind === "rssi"
                              ? " dBFS"
                              : "%")}
              </bdi>
            )}
            <span className={"state " + (e.end ? "ok" : "warn")}>{e.end ? closed : active}</span>
          </div>
        ))}
      </Section>
      <ChannelCheck />
      <Section title={t("Detection rules", "قواعد التنبيه", "Règles de détection")}>
        <ul className="explain">
          <li>
            {t(
              "Receiver unreachable for 20 seconds, recording paused, storage failure or more than 12½ minutes without a saved block.",
              "انقطاع المصدر 20 ثانية، أو إيقاف التسجيل مؤقتًا، أو تعذّر الحفظ، أو مرور 12 دقيقة ونصف دون كتلة محفوظة.",
              "Flux perdu 20 s, enregistrement suspendu, échec de sauvegarde ou aucun bloc depuis 12 min 30 s.",
            )}
          </li>
          <li>
            {t(
              "Positions per minute below half the recent median for two consecutive readings, with a baseline of at least 100/min. Traffic can also fall.",
              "أقل من نصف الوسيط الحديث لمعدل المواضع لقراءتين متتاليتين بمرجع لا يقل عن 100 موضع بالدقيقة. قد يكون السبب حركة الطيران.",
              "Positions par minute sous la moitié de la médiane récente pendant deux mesures, référence minimale de 100/min. Le trafic peut aussi baisser.",
            )}
          </li>
          <li>
            {t(
              "A sector loses at least 30% and 30 km of reach or goes silent over two consecutive 10-minute blocks while overall traffic remains at least 60% of normal. At least four prior usable blocks are required.",
              "فقد قطاع 30٪ و30 كم على الأقل من المدى أو اختفاؤه خلال كتلتين متتاليتين من عشر دقائق مع بقاء إجمالي المواضع عند 60٪ على الأقل من المعتاد. يلزم أربع كتل مرجعية صالحة على الأقل.",
              "Perte de 30 % et 30 km de portée ou silence sur deux blocs de 10 min avec au moins 60 % du trafic global habituel. Quatre blocs de référence minimum.",
            )}
          </li>
        </ul>
      </Section>
    </>
  );
}

export function Reports() {
  const { insights, t, station, dirs, dist, n, time, zone } = useLab();
  const [period, change] = useState(0),
    [start, pick] = useState(0);
  const rows = insights?.reports.filter((r) => +r.weekly === period) ?? [];
  const r = rows.find((x) => x.start === start) ?? rows[0];
  if (!r) return <Empty />;
  const kind = period ? t("Weekly", "أسبوعي", "Hebdomadaire") : t("Daily", "يومي", "Quotidien");
  const p = t("Positions", "المواضع", "Positions"),
    m = t("Messages", "الرسائل", "Messages"),
    far = t("Farthest", "الأبعد", "Maximum"),
    ok = t("Successful polls", "القراءات الناجحة", "Relevés réussis");
  const events = insights!.events.filter((e) => e.start < r.until && (!e.end || e.end > r.start));
  const exportCSV = () =>
    csv("coverage-" + (period ? "week" : "day") + "-" + r.start, [
      [kind, zone, time(r.start, "both"), time(r.until, "both")],
      [
        p,
        m,
        far + " km",
        ok + "%",
        t("Blocks", "الفترات", "Blocs"),
        t("Expected", "المتوقعة", "Attendus"),
        t("Valid", "الصالحة", "Valides"),
        t("Min gain dB", "أدنى كسب dB", "Gain min dB"),
        t("Max gain dB", "أعلى كسب dB", "Gain max dB"),
        t("Alerts", "التنبيهات", "Alertes"),
      ],
      [
        r.blocks ? r.positions : null,
        r.minutes ? r.messages : null,
        r.max,
        r.success,
        r.blocks,
        r.expected,
        r.valid,
        r.gainMin,
        r.gainMax,
        events.length,
      ],
      [t("Direction", "الاتجاه", "Direction"), p, far + " km", t("p99.5 median km", "وسيط مدى 99.5٪ كم", "Médiane p99,5 km")],
      ...r.dirs.map((q) => [dirs[q.dir]!, q.positions, q.max, q.reach]),
    ]);
  return (
    <div className="report">
      <div className="spread wrap noPrint">
        <div className="inline wrap">
          <Seg
            label={kind}
            value={period}
            onChange={(v) => {
              change(v);
              pick(0);
            }}
            items={[
              [0, t("Daily", "يومي", "Quotidien")],
              [1, t("Weekly", "أسبوعي", "Hebdomadaire")],
            ]}
          />
          <select aria-label={kind} value={start} onChange={(e) => pick(+e.target.value)}>
            {rows.map((a, i) => (
              <option key={a.start} value={i ? a.start : 0}>
                {time(a.start, "date")}
                {!i ? " · " + t("In progress", "جارٍ", "En cours") : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="inline">
          <button className="secondary" onClick={exportCSV}>
            <FileDown />
            CSV
          </button>
          <button className="primary" onClick={() => window.print()}>
            <Printer />
            {t("Print / PDF", "طباعة / PDF", "Imprimer / PDF")}
          </button>
        </div>
      </div>
      <div className="reportTitle">
        <h2>
          {station.name} · {kind}
        </h2>
        <div className="sub">
          <bdi>
            {time(r.start, "both")} — {time(r.until, "both")} · {zone}
          </bdi>
        </div>
      </div>
      <div className="metrics">
        <Metric label={p} icon={<MapPin />} value={r.blocks ? n(r.positions) : "—"} />
        <Metric label={m} icon={<AudioLines />} value={r.minutes ? n(r.messages) : "—"} />
        <Metric label={far} icon={<Radio />} value={dist(r.max)} />
        <Metric label={ok} icon={<Activity />} value={n(r.success, 1)} unit="%" />
      </div>
      <div className="split">
        <Section
          title={t("By direction", "حسب الاتجاه", "Par direction")}
          sub={t("Maximum distance and position count", "أبعد مسافة وعدد المواضع", "Distance maximale et nombre de positions")}
        >
          <DirectionRows rows={r.dirs} />
        </Section>
        <Section title={t("Recording quality", "جودة التسجيل", "Qualité de l’enregistrement")}>
          {[
            [
              t("Saved / elapsed blocks", "الكتل المحفوظة / المنقضية", "Blocs enregistrés / écoulés"),
              r.blocks + " / " + r.expected,
            ],
            [t("Usable blocks", "الكتل الصالحة", "Blocs exploitables"), n(r.valid)],
            [t("Failed polls", "قراءات فاشلة", "Relevés en échec"), n(r.errors)],
            [t("Peak aircraft per block", "أقصى طائرات في كتلة", "Pic d’avions par bloc"), n(r.peak)],
            [t("Gain range", "نطاق الكسب", "Plage de gain"), n(r.gainMin, 1) + " – " + n(r.gainMax, 1) + " dB"],
            [t("Manual changes", "تعديلات يدوية", "Modifications manuelles"), n(r.changes)],
            [t("Logged alerts", "التنبيهات المسجّلة", "Alertes consignées"), n(events.length)],
          ].map(([k, v]) => (
            <div className="kv" key={k}>
              {k}
              <bdi>{v}</bdi>
            </div>
          ))}
          {(r.blocks < r.expected || r.until < r.end) && (
            <p className="notice">
              {t(
                "Partial period. Missing intervals are excluded.",
                "الفترة غير مكتملة. استُبعدت الفجوات.",
                "Période partielle. Les lacunes sont exclues.",
              )}
            </p>
          )}
        </Section>
      </div>
      <p className="hint">
        {t(
          "Calendar reports update after closed blocks and are archived at midnight and on Mondays in the recorder’s time zone. Poll success excludes periods without attempts.",
          "تتحدث التقارير بعد إغلاق الكتل وتُؤرشف عند منتصف الليل ويوم الاثنين بتوقيت المسجّل. نسبة نجاح القراءة لا تشمل الفترات دون محاولات.",
          "Les rapports sont actualisés après chaque bloc et archivés à minuit et le lundi, dans le fuseau de l’enregistreur. Le taux de réussite exclut les périodes sans tentative.",
        )}
      </p>
    </div>
  );
}
