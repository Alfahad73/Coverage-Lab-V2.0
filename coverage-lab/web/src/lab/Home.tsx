// The first page: whether each station is well, in words, before any chart.
import { useState } from "react";
import { ArrowDown, ArrowUp, CircleCheck, CircleMinus, TriangleAlert } from "lucide-react";
import type { Overview } from "../../../src/fleet/api.ts";
import { pointAt } from "./bearing.ts";
import { against, grouped, health, type Health } from "./health.ts";
import { lastVisit, useQuiet } from "./quiet.ts";
import { FleetDetails, status } from "./Fleet.tsx";
import { alarm, apart, More, Section, titles, useLab } from "./shared.tsx";

export function Home() {
  const { t, n, dist, dirs, time, overview, list, selectStation, go } = useLab();
  const quiet = useQuiet(),
    [since] = useState(lastVisit);
  const rows = list.stations.map((a) => {
    const s = overview?.sites.find((f) => f.id === a.id);
    return { a, s, h: health(s, !!list.saving?.stopped, (e) => quiet.hidden(a.id, e)) };
  });
  const need = rows.filter((r) => r.h.level === "warn" || r.h.level === "bad"),
    total = rows.length,
    fine = total - need.length;
  const checked = overview ? Math.max(0, Math.round(Date.now() / 1000 - overview.time)) : null;
  const news = grouped(
    rows.flatMap(({ a, s }) => (s?.events ?? []).filter((e) => e.start >= since || (e.end ?? 0) >= since).map((e) => ({ station: a.id, e }))),
  );
  const stationName = (id: string) => apart(list.stations.find((s) => s.id === id)?.name ?? "—");
  const everyone = total === 2 ? "Both" : "All " + total;
  const sole = total === 1 ? apart(rows[0]!.a.name) : "";
  return (
    <>
      <section className="hero" role="status">
        <h2>
          {!overview
            ? t("Checking your stations…", "جارٍ فحص محطاتك…", "Vérification de vos stations…")
            : !need.length
              ? sole
                ? t(`${sole} is working normally`, `${sole} تعمل بشكل طبيعي`, `${sole} fonctionne normalement`)
                : t(`${everyone} stations are working normally`, `كل المحطات (${total}) تعمل بشكل طبيعي`, `Les ${total} stations fonctionnent normalement`)
              : sole
                ? t(`${sole} needs your attention`, `${sole} تحتاج إلى انتباهك`, `${sole} demande votre attention`)
                : fine === 0
                  ? t(`${everyone} stations need your attention`, `كل المحطات (${total}) تحتاج إلى انتباهك`, `Les ${total} stations demandent votre attention`)
                  : t(
                      `${n(need.length)} of ${total} stations ${need.length === 1 ? "needs" : "need"} your attention`,
                      `${n(need.length)} من ${total} محطات تحتاج إلى انتباهك`,
                      `${n(need.length)} station(s) sur ${total} à vérifier`,
                    )}
        </h2>
        <p>
          {checked !== null && t(`Checked ${n(checked)} s ago`, `آخر فحص قبل ${n(checked)} ث`, `Vérifié il y a ${n(checked)} s`)}
          {" · "}
          {list.saving?.stopped
            ? t("Recording to disk has stopped", "توقف الحفظ على القرص", "L’enregistrement est arrêté")
            : list.saving
              ? t(
                  `Recording, ${n(list.saving.freeBytes / 1073741824)} GB free`,
                  `التسجيل مستمر والمساحة المتاحة ${n(list.saving.freeBytes / 1073741824)} GB`,
                  `Enregistrement en cours, ${n(list.saving.freeBytes / 1073741824)} Go libres`,
                )
              : t("Recording", "التسجيل مستمر", "Enregistrement en cours")}
        </p>
      </section>
      {overview && rows.map(({ a, s, h }) => <div key={a.id}>{Card({ id: a.id, name: a.name, s, h })}</div>)}
      <Section
        title={t("Since your last visit", "منذ زيارتك الأخيرة", "Depuis votre dernière visite")}
        sub={<bdi dir="auto">{time(since, "both")}</bdi>}
        action={<More page="alerts" />}
      >
        <ul className="plain">
          {news.slice(0, 6).map((g) => (
            <li key={g.key}>
              <span>
                {alarm(g.list[0]!, t, dirs)}
                {total > 1 && " · " + stationName(g.station)}
                {g.list.length > 1 && " · " + t(`${g.list.length} times`, `${g.list.length} مرات`, `${g.list.length} fois`)}
              </span>
              <bdi dir="auto">
                {time(g.list[0]!.start, "both")}
                {g.list[0]!.end === null && " · " + t("still open", "ما زال مستمرًا", "en cours")}
              </bdi>
            </li>
          ))}
          {!news.length && <li>{t("No new alerts.", "لا توجد تنبيهات جديدة.", "Aucune nouvelle alerte.")}</li>}
          {rows.map(
            ({ a, s }) =>
              s?.best && (
                <li key={a.id}>
                  <span>
                    {t("Farthest aircraft today", "أبعد طائرة اليوم", "Avion le plus lointain aujourd’hui")}
                    {total > 1 && " · " + apart(a.name)}
                  </span>
                  <bdi dir="auto">
                    {dist(s.best.km)} · {dirs[s.best.dir]}
                  </bdi>
                </li>
              ),
          )}
        </ul>
      </Section>
      <FleetDetails />
    </>
  );

  function Card({ id, name, s, h }: { id: string; name: string; s?: Overview; h: Health }) {
    const open = (page: Parameters<typeof go>[0]) => {
      selectStation(id);
      go(page);
    };
    const look = (versus?: "day") => {
      if (h.dir !== undefined) pointAt({ bearing: h.dir * 45, km: h.now ?? 100, versus });
      else if (versus) pointAt({ bearing: 0, km: 0, versus });
      open("direction");
    };
    const u = s?.usual,
      weakDir = h.kind === "direction" && h.dir !== undefined ? h.dir : null;
    const drop = h.usual ? Math.round(100 - (100 * (h.now ?? 0)) / h.usual) : 0;
    const label = {
      missing: t("No readings", "لا توجد قراءات", "Aucune lecture"),
      paused: t("Paused", "متوقفة مؤقتًا", "En pause"),
      offline: status(t, s),
      save: t("Not saving", "لا يتم الحفظ", "Non enregistré"),
      direction: t("Weaker in one direction", "أضعف في اتجاه واحد", "Plus faible dans une direction"),
      alert: h.incident ? alarm(h.incident, t, dirs) : "",
      rate: t("Fewer positions than usual", "مواضع أقل من المعتاد", "Moins de positions que d’habitude"),
      quiet: t("Quieter than usual", "أهدأ من المعتاد", "Plus calme que d’habitude"),
      learning: t("Receiving", "تستقبل", "Réception en cours"),
      normal: t("All normal", "كل شيء طبيعي", "Tout est normal"),
    }[h.kind];
    const words = {
      missing: t("The recorder has no readings from this station yet.", "لا توجد لدى المسجّل قراءات من هذه المحطة بعد.", "L’enregistreur n’a encore rien reçu de cette station."),
      paused: t("Recording is paused, so this time will show as a gap.", "التسجيل متوقف مؤقتًا، وستظهر هذه المدة كفجوة.", "L’enregistrement est en pause : cette période sera une interruption."),
      offline: t("No fresh data is arriving from the receiver. Check its power and network first.", "لا تصل بيانات حديثة من المستقبِل. افحص الكهرباء والشبكة أولًا.", "Aucune donnée récente du récepteur. Vérifiez d’abord l’alimentation et le réseau."),
      save: t("Readings arrive but cannot be saved. Check the free space on the drive.", "تصل القراءات لكن يتعذّر حفظها. افحص المساحة المتاحة في القرص.", "Les lectures arrivent sans pouvoir être enregistrées. Vérifiez l’espace disque."),
      direction: t(
        `Range to the ${dirs[h.dir ?? 0]!.toLowerCase()} is down ${n(drop)}%${h.incident ? " since " + time(h.incident.start, "short") : " against the usual for this hour"}. It may be a new obstacle, or fewer flights there.`,
        `انخفض المدى باتجاه ${dirs[h.dir ?? 0]} بنسبة ${n(drop)}٪${h.incident ? " منذ " + time(h.incident.start, "short") : " عن المعتاد في هذه الساعة"}. قد يكون السبب عائقًا جديدًا أو قلة الرحلات هناك.`,
        `La portée vers : ${dirs[h.dir ?? 0]!.toLowerCase()} baisse de ${n(drop)} %${h.incident ? " depuis " + time(h.incident.start, "short") : " par rapport à cette heure"}. Peut-être un nouvel obstacle, ou moins de vols.`,
      ),
      alert: h.incident
        ? t(`Open since ${time(h.incident.start, "both")}. See Alerts for what it means.`, `مستمر منذ ${time(h.incident.start, "both")}. راجع التنبيهات لمعرفة معناه.`, `En cours depuis ${time(h.incident.start, "both")}. Voir Alertes.`)
        : "",
      rate: t("The usual number of aircraft is in view, but each sends fewer readable positions. Check the antenna, cable and gain.", "عدد الطائرات معتاد، لكن المواضع المقروءة من كل طائرة أقل. افحص الهوائي والكابل والكسب.", "Autant d’avions que d’habitude, mais moins de positions lisibles. Vérifiez antenne, câble et gain."),
      quiet: t("Fewer aircraft are flying than is usual for this hour. Nothing points to a fault.", "عدد الطائرات أقل من المعتاد في هذه الساعة. لا شيء يدل على عطل.", "Moins d’avions que d’habitude à cette heure. Rien n’indique une panne."),
      learning: t("Comparison with the usual for this hour starts after three days of recording.", "تبدأ المقارنة بالمعتاد لهذه الساعة بعد ثلاثة أيام من التسجيل.", "La comparaison avec l’habitude commence après trois jours d’enregistrement."),
      normal: t("Reception is close to normal for this hour in every direction.", "الاستقبال قريب من المعتاد لهذه الساعة في كل الاتجاهات.", "Réception proche de la normale pour cette heure dans toutes les directions."),
    }[h.kind];
    const Icon = h.level === "ok" ? CircleCheck : h.level === "calm" ? CircleMinus : TriangleAlert;
    return (
      <section className={"panel edge " + h.level} data-station={h.kind}>
        <div className="panelHead">
          <h2>{name}</h2>
          <span className="verdict">
            <Icon size={17} />
            {label}
          </span>
        </div>
        <p>{words}</p>
        {s?.state === "fresh" && (
          <div className="tiles">
            {Tile({ title: t("Aircraft now", "الطائرات الآن", "Avions maintenant"), value: n(s.aircraft), diff: against(s.aircraft, u?.usual.aircraft), usual: u?.usual.aircraft == null ? null : n(u.usual.aircraft) })}
            {Tile({ title: t("Positions / min", "المواضع في الدقيقة", "Positions / min"), value: n(s.positions), diff: against(s.positions, u?.usual.positions), usual: u?.usual.positions == null ? null : n(u.usual.positions) })}
            {weakDir !== null ? (
              Tile({ title: t(`Range, ${dirs[weakDir]!.toLowerCase()}`, `المدى، ${dirs[weakDir]}`, `Portée, ${dirs[weakDir]!.toLowerCase()}`), value: dist(h.now), diff: -drop, usual: dist(h.usual) })
            ) : (
              Tile({ title: t("P95 range", "مدى P95", "Portée P95"), value: dist(s.metric?.p95), diff: against(s.metric?.p95, u?.usual.p95), usual: u?.usual.p95 == null ? null : dist(u.usual.p95) })
            )}
          </div>
        )}
        <div className="inline wrap actions">
          {h.kind === "direction" && (
            <>
              <button className="primary" onClick={() => look()}>
                {t("Check this direction", "فحص هذا الاتجاه", "Vérifier cette direction")}
              </button>
              <button className="chip" onClick={() => look("day")}>
                {t("Compare with yesterday", "مقارنة بالأمس", "Comparer à hier")}
              </button>
            </>
          )}
          {h.kind === "rate" && (
            <button className="primary" onClick={() => open("signal")}>
              {titles(t).signal}
            </button>
          )}
          {(h.kind === "offline" || h.kind === "missing" || h.kind === "paused") && (
            <button className="primary" onClick={() => open("stations")}>
              {t("Check the connection", "فحص الاتصال", "Vérifier la connexion")}
            </button>
          )}
          {h.kind === "save" && (
            <button className="primary" onClick={() => open("storage")}>
              {titles(t).storage}
            </button>
          )}
          {h.kind === "alert" && (
            <button className="primary" onClick={() => open("alerts")}>
              {t("Look into it", "تفاصيل التنبيه", "Examiner")}
            </button>
          )}
          {(h.kind === "direction" || h.kind === "alert") && (
            <button className="chip" onClick={() => quiet.later(id, h.incident ?? { kind: "direction", dir: h.dir })}>
              {t("Ignore until tomorrow", "تجاهل حتى الغد", "Ignorer jusqu’à demain")}
            </button>
          )}
          <button className="chip" onClick={() => open("live")}>
            {titles(t).live}
          </button>
          <button className="chip" onClick={() => open("reports")}>
            {t("Today's report", "تقرير اليوم", "Rapport du jour")}
          </button>
        </div>
      </section>
    );
  }
  function Tile({ title, value, diff, usual }: { title: string; value: string; diff: number | null; usual: string | null }) {
    const same = diff !== null && Math.abs(diff) <= 10;
    return (
      <div className="tile">
        {title}
        <b>
          <bdi>{value}</bdi>
        </b>
        {diff === null ? (
          <small className="none">{t("No usual value yet", "لا توجد قيمة معتادة بعد", "Pas encore d’habitude")}</small>
        ) : (
          <small className={same ? "same" : diff > 0 ? "up" : "down"} title={t("Usual for this hour", "المعتاد لهذه الساعة", "Habituel à cette heure") + ": " + usual}>
            {same ? (
              t("As usual", "كالمعتاد", "Comme d’habitude")
            ) : (
              <span className="inline">
                {diff > 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                {t(`${n(Math.abs(diff))}% ${diff > 0 ? "above" : "below"} usual (${usual})`, `${apart(n(Math.abs(diff)) + "٪")} ${diff > 0 ? "فوق" : "دون"} المعتاد (${apart(usual ?? "")})`, `${n(Math.abs(diff))} % ${diff > 0 ? "au-dessus" : "en dessous"} (${usual})`)}
              </span>
            )}
          </small>
        )}
      </div>
    );
  }
}
