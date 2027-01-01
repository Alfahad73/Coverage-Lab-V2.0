// Alerts: what is open first, then what has passed with repeats on one line, then the settings.
import { useState } from "react";
import { Bell, BellRing, ChevronDown } from "lucide-react";
import type { Incident } from "../../../src/server/monitor.ts";
import { grouped, type Group } from "./health.ts";
import { useQuiet } from "./quiet.ts";
import { pointAt } from "./bearing.ts";
import { AlertSetup, useWrite } from "./Fleet.tsx";
import { ChannelCheck } from "./ReportFiles.tsx";
import { alarm, apart, Empty, Section, Seg, titles, useLab, type Page } from "./shared.tsx";

const UNITS: Partial<Record<Incident["kind"], string>> = {
  weak: " / min",
  gain: " dB",
  messages: " msg/s",
  rssi: " dBFS",
  overload: "%",
  continuity: "%",
};
/** Where each kind is best looked into. */
const NEXT: Partial<Record<Incident["kind"], Page>> = {
  direction: "direction",
  range: "direction",
  gain: "gain",
  overload: "gain",
  rssi: "signal",
  messages: "signal",
  weak: "timeline",
  continuity: "signal",
  disk: "storage",
  save: "storage",
  tracks: "storage",
  feed: "stations",
  remote: "stations",
  paused: "stations",
  stale: "diagnostics",
  gap: "timeline",
};

export function Alerts() {
  const { t, dirs, n, time, dist, list, overview, notify, setNotify, go, selectStation } = useLab();
  const quiet = useQuiet(),
    { save, busy, info } = useWrite();
  const [who, only] = useState(""),
    [days, within] = useState(1),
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
  const all = (overview?.sites ?? []).filter((s) => !who || s.id === who).flatMap((s) => s.events.map((e) => ({ station: s.id, e })));
  const open = all.filter(({ e }) => e.end === null),
    need = open.filter(({ station, e }) => !quiet.hidden(station, e)),
    aside = open.filter(({ station, e }) => quiet.hidden(station, e));
  const from = days ? Date.now() / 1000 - days * 86400 : 0;
  const closed = grouped(all.filter(({ e }) => e.end !== null && e.end >= from));
  const name = (id: string) => apart(list.stations.find((s) => s.id === id)?.name ?? "—");
  const value = (e: Incident, v: number | undefined) => (v === undefined ? "—" : apart(e.kind === "direction" || e.kind === "range" ? dist(v) : n(v, e.kind === "weak" ? 0 : 1) + (UNITS[e.kind] ?? "")));
  const change = (e: Incident) => (e.baseline === undefined ? "" : t(`${value(e, e.baseline)} to ${value(e, e.current)}`, `من ${value(e, e.baseline)} إلى ${value(e, e.current)}`, `${value(e, e.baseline)} à ${value(e, e.current)}`));
  const lasted = (e: Incident) => {
    const s = Math.max(0, (e.end ?? 0) - e.start);
    return s < 90 ? t(`${n(s)} s`, `${n(s)} ث`, `${n(s)} s`) : s < 5400 ? t(`${n(s / 60)} min`, `${n(s / 60)} د`, `${n(s / 60)} min`) : t(`${n(s / 3600, 1)} h`, `${n(s / 3600, 1)} س`, `${n(s / 3600, 1)} h`);
  };
  const meaning = (k: Incident["kind"]): string =>
    ({
      gain: t("Usual for automatic gain when strong signals are near by. It matters only if range falls too.", "معتاد مع الكسب التلقائي عند وجود إشارات قوية قريبة. يهم فقط إذا انخفض المدى أيضًا.", "Habituel en gain automatique près de signaux forts. Important seulement si la portée baisse."),
      overload: t("Strong near-by signals may be drowning weak ones. A lower gain can help.", "قد تطغى إشارات قريبة قوية على الضعيفة. قد يفيد خفض الكسب.", "Des signaux proches peuvent masquer les faibles. Un gain plus bas peut aider."),
      weak: t("Far fewer positions than shortly before. Traffic can also thin out quickly.", "مواضع أقل بكثير مما قبلها بقليل. قد تقل الحركة الجوية بسرعة أيضًا.", "Bien moins de positions qu’avant. Le trafic peut aussi baisser vite."),
      direction: t("One direction lost range while the rest carried on. A new obstacle or fewer flights there.", "فقد اتجاه واحد مداه بينما استمر الباقي. قد يكون عائقًا جديدًا أو قلة رحلات هناك.", "Une direction a perdu de la portée. Nouvel obstacle ou moins de vols."),
      range: t("The farthest aircraft are nearer than before with similar traffic.", "أبعد الطائرات أقرب من السابق مع حركة متقاربة.", "Les avions les plus lointains sont plus proches, à trafic similaire."),
      messages: t("Fewer messages from similar traffic. Check the antenna and cable.", "رسائل أقل من حركة متقاربة. افحص الهوائي والكابل.", "Moins de messages pour un trafic similaire. Vérifiez antenne et câble."),
      rssi: t("Signal strength moved for similar traffic. Something in the signal path may have changed.", "تغيّرت قوة الإشارة مع حركة متقاربة. ربما تغيّر شيء في مسار الإشارة.", "Le niveau a changé à trafic similaire. La chaîne de réception a peut-être changé."),
      continuity: t("Aircraft drop out and return more often than before.", "تختفي الطائرات وتعود أكثر من السابق.", "Les avions disparaissent et reviennent plus souvent."),
      feed: t("The receiver did not answer. Check its power and network.", "لم يستجب المستقبِل. افحص الكهرباء والشبكة.", "Le récepteur n’a pas répondu. Vérifiez alimentation et réseau."),
      remote: t("The remote receiver did not answer. Check the connection on both sides.", "لم يستجب المستقبِل البعيد. افحص الاتصال من الطرفين.", "Le récepteur distant n’a pas répondu. Vérifiez la liaison."),
      paused: t("Recording was paused by hand.", "أُوقف التسجيل يدويًا.", "L’enregistrement a été mis en pause."),
      stale: t("No finished ten-minute block was saved.", "لم تُحفظ كتلة مكتملة من عشر دقائق.", "Aucun bloc de dix minutes n’a été enregistré."),
      save: t("Readings could not be written. Check free space and permissions.", "تعذّرت كتابة القراءات. افحص المساحة والصلاحيات.", "Écriture impossible. Vérifiez l’espace et les droits."),
      tracks: t("Flight tracks could not be written. Check free space and permissions.", "تعذّرت كتابة المسارات. افحص المساحة والصلاحيات.", "Écriture des trajectoires impossible. Vérifiez l’espace et les droits."),
      disk: t("The drive is nearly full.", "القرص شبه ممتلئ.", "Le disque est presque plein."),
      gap: t("The recorder or the computer was off.", "كان المسجّل أو الجهاز متوقفًا.", "L’enregistreur ou l’ordinateur était arrêté."),
    })[k];
  const into = (station: string, e: Incident) => {
    if (e.dir !== undefined) pointAt({ bearing: e.dir * 45, km: e.current || 100 });
    selectStation(station);
    go(NEXT[e.kind] ?? "diagnostics");
  };
  const mute = (g: Group) => {
    const site = overview?.sites.find((s) => s.id === g.station);
    if (site) void save("policy", { ...site.policy, enabled: site.policy.enabled.filter((k) => k !== g.kind) }, undefined, g.station);
  };
  return (
    <>
      <section className="panel sectionLine">
        <h2>
          {t("Needs your attention", "يحتاج إلى انتباهك", "À vérifier")} <em className={need.length ? "" : "none"}>({n(need.length)})</em>
        </h2>
        <div className="inline wrap">
          {list.stations.length > 1 && (
            <select aria-label={titles(t).stations} value={who} onChange={(e) => only(e.target.value)}>
              <option value="">{t("All stations", "كل المحطات", "Toutes les stations")}</option>
              {list.stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <button className={enabled ? "primary" : "secondary"} onClick={ask}>
            {enabled ? <BellRing /> : <Bell />}
            {enabled ? t("Notifications: on", "الإشعارات: مفعّلة", "Notifications : oui") : t("Notifications: off", "الإشعارات: متوقفة", "Notifications : non")}
          </button>
        </div>
      </section>
      {denied && (
        <p role="alert" className="notice">
          {t("Allow notifications for this page in your browser first.", "اسمح أولًا بالإشعارات لهذه الصفحة في متصفحك.", "Autorisez d’abord les notifications dans votre navigateur.")}
        </p>
      )}
      {!overview ? (
        <Empty />
      ) : (
        !need.length && (
          <section className="panel edge ok">
            <h3>{t("Nothing needs you right now", "لا شيء يحتاج إليك الآن", "Rien à faire pour l’instant")}</h3>
          </section>
        )
      )}
      {need.map(({ station, e }) => (
        <section className="panel edge warn alertCard" key={station + e.kind + e.dir + e.start}>
          <div>
            <h3>{alarm(e, t, dirs)}</h3>
            <p>
              {name(station)} · {t("since", "منذ", "depuis")} {time(e.start, "both")} {change(e) && "· " + change(e)}
            </p>
            <p>{meaning(e.kind)}</p>
          </div>
          {Bars({ list: [e] })}
          <div className="inline wrap actions">
            <button className="primary" onClick={() => into(station, e)}>
              {t("Look into it", "تفاصيل أكثر", "Examiner")}
            </button>
            <button className="chip" onClick={() => quiet.later(station, e)}>
              {t("Mute until tomorrow", "كتم حتى الغد", "Ignorer jusqu’à demain")}
            </button>
            <button className="chip" onClick={() => quiet.dismiss(station, e)}>
              {t("Not a problem", "ليست مشكلة", "Pas un problème")}
            </button>
          </div>
        </section>
      ))}
      {aside.length > 0 && (
        <section className="panel">
          <h3>{t("Put aside by you", "وضعتها جانبًا", "Mis de côté")}</h3>
          <ul className="plain">
            {aside.map(({ station, e }) => (
              <li key={station + e.kind + e.dir + e.start}>
                <span>
                  {alarm(e, t, dirs)} · {name(station)}
                </span>
                <button className="link" onClick={() => quiet.restore(station, e)}>
                  {t("Show again", "إظهار مجددًا", "Afficher")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel sectionLine">
        <h2>{t("Closed", "انتهت", "Terminées")}</h2>
        <Seg
          label={t("Period", "الفترة", "Période")}
          value={days}
          onChange={within}
          items={[
            [1, t("24 hours", "24 ساعة", "24 heures")],
            [7, t("7 days", "7 أيام", "7 jours")],
            [0, t("All", "الكل", "Toutes")],
          ]}
        />
      </section>
      {overview && !closed.length && (
        <section className="panel">
          <Empty>{t("No closed alerts in this period", "لا توجد تنبيهات منتهية في هذه الفترة", "Aucune alerte terminée")}</Empty>
        </section>
      )}
      {closed.map((g) => {
        const e = g.list[0]!,
          many = g.list.length,
          policy = overview!.sites.find((s) => s.id === g.station)?.policy;
        const canMute = g.kind !== "gap" && policy?.enabled.includes(g.kind);
        return (
          <section className="panel edge calm alertCard" key={g.key}>
            <div>
              <h3>
                {alarm(e, t, dirs)}
                {many > 1 && t(`, ${many} times`, `، ${many} مرات`, `, ${many} fois`)}
              </h3>
              <p>
                {name(g.station)} ·{" "}
                {many > 1
                  ? t(`${time(g.list.at(-1)!.start, "both")} to ${time(e.start, "both")}`, `من ${time(g.list.at(-1)!.start, "both")} إلى ${time(e.start, "both")}`, `${time(g.list.at(-1)!.start, "both")} à ${time(e.start, "both")}`)
                  : time(e.start, "both") + " · " + lasted(e)}
                {change(e) && " · " + (many > 1 ? t("latest ", "آخرها ", "dernier ") : "") + change(e)}
              </p>
              <p>{meaning(g.kind)}</p>
            </div>
            {Bars({ list: g.list })}
            <div className="inline wrap actions">
              {many > 1 && AllOf({ g })}
              {canMute && (
                <button className="chip" disabled={list.locked || busy} onClick={() => mute(g)}>
                  {t("Stop alerting me for this", "أوقف هذا النوع من التنبيه", "Ne plus m’alerter pour ceci")}
                </button>
              )}
              {policy && !canMute && g.kind !== "gap" && <small>{t("This kind is turned off", "هذا النوع متوقف", "Ce type est désactivé")}</small>}
              <button className="chip" onClick={() => into(g.station, e)}>
                {titles(t)[NEXT[g.kind] ?? "diagnostics"]}
              </button>
            </div>
          </section>
        );
      })}
      {info}
      <AlertSetup />
      <details className="panel">
        <summary>{t("How alerts work", "كيف تعمل التنبيهات", "Fonctionnement des alertes")}</summary>
        <ul className="explain">
          <li>
            {t(
              "Alerts are logged while the recorder runs. Browser notifications need permission and an open page. Gaps are logged at the next start.",
              "تُسجّل التنبيهات أثناء تشغيل المسجّل. تحتاج إشعارات المتصفح إلى إذن وصفحة مفتوحة. تُسجّل الفجوات عند التشغيل التالي.",
              "Les alertes sont enregistrées pendant le fonctionnement. Les notifications demandent une autorisation et une page ouverte. Les interruptions sont notées au redémarrage.",
            )}
          </li>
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
      </details>
      <ChannelCheck />
    </>
  );
  function Bars({ list: items }: { list: Incident[] }) {
    // One alert shows before and during. Repeats show each one's value, oldest first.
    const e = items[0]!;
    const vals =
      items.length > 1
        ? items.slice(0, 40).reverse().map((x) => x.current ?? Math.max(1, (x.end ?? Date.now() / 1000) - x.start))
        : e.baseline === undefined
          ? []
          : [e.baseline, e.current ?? 0];
    if (!vals.length) return <span />;
    const top = Math.max(...vals.map(Math.abs), 1);
    const label = items.length > 1 ? t("Each alert, oldest first", "كل تنبيه، الأقدم أولًا", "Chaque alerte, de la plus ancienne") : t("Before and during", "قبل وأثناء", "Avant et pendant");
    return (
      <div className="alertBars" role="img" aria-label={label} title={label}>
        {vals.map((v, i) => (
          <i key={i} style={{ height: Math.max(6, (100 * Math.abs(v)) / top) + "%" }} />
        ))}
      </div>
    );
  }
  function AllOf({ g }: { g: Group }) {
    return (
      <details className="chipDetails">
        <summary className="chip">
          {t(`Show all ${g.list.length}`, `عرض الكل (${g.list.length})`, `Tout afficher (${g.list.length})`)}
          <ChevronDown />
        </summary>
        <ul className="plain">
          {g.list.map((e) => (
            <li key={e.start}>
              <bdi dir="auto">
                {time(e.start, "both")} · {lasted(e)}
              </bdi>
              <bdi dir="auto">{change(e)}</bdi>
            </li>
          ))}
        </ul>
      </details>
    );
  }
}
