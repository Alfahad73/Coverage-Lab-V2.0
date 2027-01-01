import { Section, useLab, type Translate } from "./shared.tsx";
import type { Result } from "../../../src/fleet/worker.ts";
import type { Metric, RangeMethod } from "../../../src/fleet/study.ts";
export const methods = ["position", "aircraft", "pass"] as const;
export function rangeLabel(t: Translate, k: RangeMethod) {
  return k === "position"
    ? t("Each position", "كل موضع", "Chaque position")
    : k === "aircraft"
      ? t("Peak per aircraft", "الأقصى لكل طائرة", "Maximum par avion")
      : t("Peak per pass", "الأقصى لكل عبور", "Maximum par passage");
}
export function byRange(r: Result | null | undefined, k: RangeMethod): Result | undefined {
  if (!r) return;
  const pick = <T extends Metric>(m: T): T => ({
    ...m,
    basis: k,
    sampleSize: m.ranges[k].n,
    p50: m.ranges[k].p50,
    p95: m.ranges[k].p95,
  });
  return {
    ...r,
    sites: r.sites.map((s) => ({
      ...s,
      total: pick(s.total),
      sectors: s.sectors.map(pick),
      heights: s.heights.map(pick),
      distances: s.distances.map(pick),
      hours: s.hours.map(pick),
      gains: s.gains.map((g) => ({
        ...g,
        all: pick(g.all),
        near: pick(g.near),
        far: pick(g.far),
        dirs: g.dirs.map(pick),
        heights: g.heights.map(pick),
      })),
      cells: Object.fromEntries(Object.entries(s.cells).map(([k, m]) => [k, pick(m)])),
    })),
  };
}
export function RangeNote({ basis, m, details = false }: { basis: RangeMethod; m: Metric; details?: boolean }) {
  const { t, n, dist } = useLab();
  return (
    <>
      <p className="hint">
        <strong>
          P50 / P95 · {rangeLabel(t, basis)} · n = {n(m.ranges[basis].n)}
        </strong>
        {" · "}
        {t(
          "Nearest rank to 0.1 km. P95 describes observed distances, not detection probability.",
          "الرتبة الأقرب بدقة 0.1 كم. يصف P95 المسافات المرصودة ولا يقيس احتمال الرصد.",
          "Rang supérieur à 0,1 km près. P95 décrit les distances mesurées, pas une probabilité de détection.",
        )}
      </p>
      {details && (
        <Section
          title={t("Range samples", "عيّنات المدى", "Échantillons de portée")}
          sub={t("Maximum observed", "أبعد موضع مرصود", "Maximum observé") + " · " + dist(m.max, 1)}
        >
          <div className="tableWrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Unit of observation", "وحدة العيّنة", "Unité observée")}</th>
                  <th>n</th>
                  <th>P50</th>
                  <th>P95</th>
                </tr>
              </thead>
              <tbody>
                {methods.map((k) => (
                  <tr key={k} className={k === basis ? "highlight" : ""}>
                    <td>{rangeLabel(t, k)}</td>
                    <td>{n(m.ranges[k].n)}</td>
                    <td>{dist(m.ranges[k].p50, 1)}</td>
                    <td>{dist(m.ranges[k].p95, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            {t(
              "Positions favour frequent updates. Aircraft contribute one maximum per address in each group. Passes contribute one maximum per visit, separated by over 60 s without a fix in that group or a recording gap. Repeated visits can still be correlated. Peaks are sensitive to outliers and short windows.",
              "ترجّح المواضع الطائرات كثيرة التحديث. لكل طائرة قراءة قصوى واحدة بحسب عنوانها في كل مجموعة. لكل عبور أقصى مدى خلال زيارة تفصلها فجوة تسجيل أو أكثر من 60 ثانية دون موقع في المجموعة. قد ترتبط الزيارات المتكررة وتتأثر القيم القصوى بالشواذ وقصر الفترة.",
              "Les positions favorisent les mises à jour fréquentes. Un maximum par adresse dans le groupe, ou par passage séparé de plus de 60 s sans position dans ce groupe ou par une coupure. Les visites peuvent être liées. Les extrêmes dépendent des valeurs aberrantes et de la durée.",
            )}
          </p>
        </Section>
      )}
    </>
  );
}
export function TimingInfo({ data, names }: { data: Result; names: string[] }) {
  const { t, n } = useLab(),
    q = data.timing;
  if (!q)
    return (
      <p className="notice">
        {t("No independent receiver available.", "لا يتوفر مستقبل مستقل.", "Aucun récepteur indépendant disponible.")}
      </p>
    );
  const why = {
    duplicate: t(
      "Repeated identical sources. Check receiver independence.",
      "المصدران متطابقان بصورة متكررة. تحقّق من استقلال المستقبلين.",
      "Sources identiques à répétition. Vérifiez leur indépendance.",
    ),
    overlap: t(
      "Less than 50% overlap during recorded source time. Narrow the time window.",
      "التزامن دون 50٪ من زمن التسجيل المتاح. ضيّق الفترة.",
      "Moins de 50 % de recouvrement des enregistrements disponibles. Réduisez la période.",
    ),
    volume: t(
      "Distant sites. Set a common upper range of at most 600 km, and an altitude band appropriate to both sites.",
      "المحطتان متباعدتان. حدّد مسافة قصوى مشتركة حتى 600 كم ونطاق ارتفاع يلائم المحطتين.",
      "Sites distants. Choisissez une portée commune de 600 km au plus et une altitude adaptée aux deux sites.",
    ),
    cadence: t(
      "Source cadence exceeds 5 seconds.",
      "فاصل تحديث المصدر يتجاوز 5 ثوانٍ.",
      "Période des sources supérieure à 5 secondes.",
    ),
    clock: t(
      "Unresolved timestamp offset. Check both clocks and remote delay.",
      "فارق زمني غير محسوم. تحقّق من الساعتين وتأخّر الاتصال البعيد.",
      "Décalage horaire non résolu. Vérifiez les horloges et le délai du réseau.",
    ),
    airspace: t(
      "Fewer than 3 matching aircraft in this volume. Shared airspace is unverified.",
      "تطابقت أقل من 3 طائرات في النطاق. لا يكفي ذلك لإثبات مجال مشترك.",
      "Moins de 3 avions appariés dans ce volume. Espace partagé non vérifié.",
    ),
  };
  return (
    <Section
      title={t("Reference quality", "جودة المرجع", "Qualité de la référence")}
      sub={t("Source time · first pair", "توقيت المصدر · أول محطتين", "Heure source · première paire")}
    >
      {q.unsuitable && <p className="notice">{why[q.unsuitable as keyof typeof why]}</p>}
      <div className="specs compact">
        <div>
          {t("Shared time", "زمن التزامن", "Temps commun")}
          <bdi>
            {n(q.seconds / 60, 1)} min · {n(100 * q.fraction, 1)}%
          </bdi>
        </div>
        <div>
          {t("Overlap / available time", "التزامن من الوقت المتاح", "Recouvrement / durée disponible")}
          <bdi>{n(q.sharedFraction * 100, 1)}%</bdi>
        </div>
        <div>
          {t("Matched aircraft", "طائرات متطابقة", "Avions appariés")}
          <bdi>{n(q.shared)}</bdi>
        </div>
        <div>
          {t("Reference time minus target", "وقت المرجع ناقص وقت المحطة", "Référence moins cible")}
          <bdi>{q.skew == null ? "—" : n(q.skew, 2) + " s"}</bdi>
        </div>
        <div>
          {t("Clock sample · aircraft", "عينة التوقيت · طائرات", "Avions pour l’horloge")}
          <bdi>{n(q.anchors)}</bdi>
        </div>
      </div>
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              {[
                t("Station", "المحطة", "Station"),
                t("Arrival − source · P50 / P95 s", "الوصول − المصدر · P50 / P95 ث", "Arrivée − source · P50 / P95 s"),
                t("Update · P50 s", "تحديث · P50 ث", "Cadence · P50 s"),
                t("Fix age · P95 s", "عمر الموضع · P95 ث", "Âge position · P95 s"),
                t("Direct %", "مباشر %", "Direct %"),
                t("Repeats · files / fixes", "التكرار · ملفات / مواضع", "Répétitions · fichiers / positions"),
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.sites.slice(0, 2).map(({ timing: f }, i) => (
              <tr key={i}>
                <td>{names[i]}</td>
                <td>
                  {n(f.age, 2)} / {n(f.age95, 2)}
                </td>
                <td>{n(f.cadence, 2)}</td>
                <td>{n(f.observationAge95, 2)}</td>
                <td>{n(f.directFraction === null ? null : f.directFraction * 100, 1)}</td>
                <td>
                  {n(f.duplicates)} / {n(f.repeatedFixes)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        {t(
          "Only visits in the intersection of both distance filters count. Beyond 25 km between sites, select a common radius ≤600 km. Choose ranges before comparing results. A conditional percentage describes this volume only.",
          "تُحسب عبورات التقاطع بين نطاقي المسافة للمحطتين فقط. عند تباعدهما بأكثر من 25 كم اختر نصف قطر مشتركًا لا يتجاوز 600 كم. حدّد المنطقة قبل المقارنة. تصف النسبة المشروطة المنطقة المحددة وحدها.",
          "Seuls les passages dans l’intersection des portées comptent. Au-delà de 25 km entre sites, choisissez au préalable un rayon commun ≤600 km. Le taux ne concerne que ce volume.",
        )}
      </p>
      <p className="hint">
        {t(
          "Repetitions count only archived input. Clocks are checked using coincident locations across 3 or more aircraft and 12 fixes. Arrival delay includes network, file age and clock effects. No timestamps are shifted. Select a physically independent reference observing the same airspace.",
          "يخصّ التكرار الدخل المؤرشف فقط. تُفحص الساعتان بمواقع متطابقة من 3 طائرات و12 موضعًا على الأقل. يجمع تأخر الوصول أثر الشبكة وعمر الملف وفارق الساعة. لا يُعدَّل التوقيت. اختر مرجعًا مستقلًا ماديًا يغطي المجال نفسه.",
          "Répétitions parmi les entrées archivées. Vérification d’horloge sur 3 avions et 12 positions coïncidentes au moins. Le délai inclut réseau, âge du fichier et horloge. Aucun décalage appliqué. Sélectionnez une référence indépendante dans le même espace.",
        )}
      </p>
    </Section>
  );
}
export function GainProgress() {
  const { t, n, insights } = useLab(),
    g = insights?.gain;
  if (!g) return null;
  const reason = {
    samples: t(
      "No gain values. Check stats.json and its timestamp.",
      "لا قراءات للكسب. تحقّق من stats.json وتوقيته.",
      "Aucune mesure de gain. Vérifiez stats.json et sa date.",
    ),
    single: t(
      "Only one setting observed. Continue recording before comparing.",
      "رُصد إعداد واحد. واصل التسجيل قبل المقارنة.",
      "Un seul réglage observé. Poursuivez l’enregistrement.",
    ),
    stable: t(
      "Need three stable blocks each for at least two values. Short automatic steps are excluded.",
      "يلزم ثلاث كتل مستقرة لكل من قيمتين على الأقل. تُستبعد القفزات التلقائية العابرة.",
      "Il faut trois blocs stables pour deux réglages au moins. Variations brèves exclues.",
    ),
    geometry: t(
      "Traffic geometry is incomplete. Check altitude coverage and collect more matched blocks.",
      "بيانات توزيع الحركة غير مكتملة. راجع توفر الارتفاع واجمع كتلًا متناظرة إضافية.",
      "Trafic mal caractérisé. Vérifiez les altitudes et recueillez davantage de blocs.",
    ),
    traffic: t(
      "Need three comparable pairs across at least two groups. Collect similar routes at comparable hours.",
      "يلزم ثلاثة أزواج متقاربة من مجموعتين على الأقل. اجمع مسارات متشابهة في ساعات متقاربة.",
      "Trois paires dans au moins deux groupes sont nécessaires. Comparez routes et heures similaires.",
    ),
    incomplete: t(
      "Check missing position counts and receiver range statistics.",
      "تحقّق من نقص إحصاءات المواضع ومدى المستقبل.",
      "Vérifiez les statistiques de positions et de portée.",
    ),
    safeguards: t(
      "No consistent advantage across all safeguards. Keep the current setup and repeat the comparison.",
      "لا تفوّق مستمر ضمن كل الشروط. أبق الإعداد الحالي وأعد المقارنة.",
      "Aucun avantage répondant à tous les critères. Gardez le réglage et répétez la comparaison.",
    ),
    trial: t(
      "Moderate evidence. Verify the candidate in a controlled A/B experiment.",
      "أدلة متوسطة. تحقّق من المرشّح في تجربة A/B مضبوطة.",
      "Indice modéré. Vérifiez le candidat par un essai A/B contrôlé.",
    ),
  };
  return (
    <Section
      title={t("Gain evidence · last 7 days", "أدلة الكسب · آخر 7 أيام", "Données de gain · 7 derniers jours")}
      sub={t(
        "Readiness checks, not a probability",
        "اكتمال شروط المقارنة وليس احتمالًا إحصائيًا",
        "Vérifications de préparation, sans probabilité",
      )}
    >
      <div className="specs compact">
        <div>
          {t("Observed span", "بين أول وآخر عيّنة", "Étendue observée")}
          <bdi>{g.observed ? n(g.elapsed / 3600, 2) + " h" : "—"}</bdi>
        </div>
        <div>
          {t("Minute samples", "عينات الدقائق", "Mesures minute")}
          <bdi>{n(g.observed)}</bdi>
        </div>
        <div>
          {t("Paired blocks", "أزواج الكتل", "Paires de blocs")}
          <bdi>{n(g.pairs)}</bdi>
        </div>
        <div>
          {t("Checks met", "الشروط المستوفاة", "Étapes atteintes")}
          <bdi>{g.stage} / 5</bdi>
        </div>
      </div>
      <p className="notice">{reason[g.reason as keyof typeof reason]}</p>
      <p className="hint">
        {t(
          "Checks cover measured gain, alternatives, stability, matched traffic and complete statistics. Compare four-hour groups with similar aircraft load. Require ≥80% known altitude and ≤35% total variation across direction, altitude and distance bins. The traffic mix itself depends on reception.",
          "الشروط هي توفر الكسب والبدائل والثبات وتقارب الحركة واكتمال الإحصاءات. نقارن ضمن فئات أربع ساعات وحمل طيران متقارب، مع ارتفاع معلوم لـ80٪ على الأقل ومسافة تباين كلي لا تتجاوز 35٪ بين توزيعات الاتجاه والارتفاع والبعد. تتأثر الحركة المرصودة بجودة الاستقبال.",
          "Mesure, alternatives, stabilité, trafic comparable et statistiques complètes. Groupes de quatre heures avec trafic similaire. Altitude connue pour au moins 80 % et distance en variation totale ≤35 % par direction, altitude et distance. La réception influence le trafic observé.",
        )}
      </p>
    </Section>
  );
}
