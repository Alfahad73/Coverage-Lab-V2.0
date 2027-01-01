import { useState } from "react";
import { useLab, useResource, get, Section } from "./shared.tsx";
import type { StorageInfo } from "../../../src/fleet/field.ts";
export function Storage() {
  const { t, list } = useLab();
  const [days, set] = useState(30);
  return (
    <>
      <div className="panel inline wrap">
        {t("Observation window", "نافذة القياس", "Fenêtre de mesure")}
        {[7, 30].map((d) => (
          <button
            key={d}
            className={d === days ? "primary" : ""}
            onClick={() => set(d)}
          >
            {d} {t("days", "يوم", "jours")}
          </button>
        ))}
        <span>
          {t(
            "Samples every minute while the recorder runs. System RAM & CPU cover the whole process.",
            "عينة كل دقيقة أثناء التشغيل. الذاكرة والمعالج يشملان عملية التسجيل كاملة.",
            "Mesure chaque minute. Mémoire et processeur du processus entier.",
          )}
        </span>
      </div>
      {list.stations
        .filter((s) => !s.demo)
        .map((s) => (
          <Card
            key={s.id}
            id={s.id}
            name={s.name}
            days={days}
            disk={s.feeds[0]?.diskBytes}
          />
        ))}
    </>
  );
}
function Card({
  id,
  name,
  days,
  disk,
}: {
  id: string;
  name: string;
  days: number;
  disk?: number | null;
}) {
  const { t, n, time, list, mask } = useLab();
  const url =
    "/api/fleet/storage?id=" + encodeURIComponent(id) + "&days=" + days;
  const {
    data: m,
    error,
    reload,
  } = useResource(url, (s) => get<StorageInfo>(url, s), 60000);
  const [failed, fail] = useState(false);
  if (!m)
    return (
      <div className="panel">
        {error ? t("Unavailable", "غير متاح", "Indisponible") : "…"}
      </div>
    );
  const size = (x?: number | null) =>
    x == null
      ? "—"
      : x < 1048576
        ? n(x / 1024, 1) + " KiB"
        : x < 1073741824
          ? n(x / 1048576, 2) + " MiB"
          : n(x / 1073741824, 2) + " GiB";
  const tiles = (labels: string[], values: string[]) => (
    <div className="fieldTiles">
      {labels.map((label, i) => (
        <div key={label}>
          {label}
          <bdi>{values[i]}</bdi>
        </div>
      ))}
    </div>
  );
  const running =
    m.plan && m.plan.start + 86400 * m.plan.days > Date.now() / 1000;
  async function begin(days: number) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ days }),
      });
      fail(!r.ok);
      if (r.ok) reload();
    } catch {
      fail(true);
    }
  }
  const labels = [
    t("CPU · single core", "المعالج · نواة", "CPU · un cœur"),
    "RAM",
    t("Transfer", "النقل", "Transfert"),
    t("Last save query", "استعلام آخر حفظ", "Requête de sauvegarde"),
    t("Map render", "رسم الخريطة", "Rendu carte"),
    t("Report", "التقرير", "Rapport"),
    t("Study", "التحليل", "Analyse"),
  ];
  const unit = (i: number, x: number | null) =>
    x == null
      ? "—"
      : i === 1
        ? size(x)
        : i === 2
          ? size(x) + "/s"
          : n(x, i === 3 ? 3 : 2) + (i === 0 ? " %" : " ms");
  const values = m.trend.map((x) => Number(x[1])),
    lo = Math.min(...values),
    hi = Math.max(...values);
  return (
    <Section
      title={name}
      sub={
        running
          ? t("Measuring", "جارٍ القياس", "Mesure active") +
            " · " +
            time(m.plan!.start, "both") +
            " → " +
            time(m.plan!.start + m.plan!.days * 86400, "both")
          : t("Inactive", "متوقف", "Inactif")
      }
    >
      {tiles(
        [
          t("Station files", "ملفات المحطة", "Fichiers"),
          "SQLite",
          t("Terrain + atlas", "التضاريس والأطلس", "Relief + atlas"),
          t("Healthy samples", "عيّنات سليمة", "Mesures saines"),
          t("Sample gaps", "فجوات القياس", "Lacunes"),
          t("Restarts / recoveries", "تشغيل / تعافٍ", "Redémarrages / retours"),
        ],
        [
          size(disk),
          size(m.bytes),
          size(m.terrain+(m.atlas??0)),
          m.successful + " / " + m.samples,
          n(m.gaps) + " s",
          m.restarts + " / " + m.recoveries,
        ],
      )}
      {!list.locked && !mask && (
        <div className="inline wrap">
          {(running ? [0] : [7, 30]).map((d) => (
            <button key={d} onClick={() => void begin(d)}>
              {d
                ? t("Start", "ابدأ", "Démarrer") + " · " + d + " d"
                : t("End campaign", "إنهاء القياس", "Arrêter la campagne")}
            </button>
          ))}
          {failed && "!"}
        </div>
      )}
      {values.length > 1 && (
        <svg
          className="trendField"
          viewBox="0 0 900 86"
          preserveAspectRatio="none"
          aria-label="SQLite"
        >
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3"
            points={values
              .map(
                (v, i) =>
                  (i * 900) / (values.length - 1) +
                  "," +
                  (78 - ((v - lo) * 68) / Math.max(1, hi - lo)),
              )
              .join(" ")}
          />
        </svg>
      )}
      <h3>
        {t(
          "Additional database space",
          "المساحة الإضافية المتوقعة للقاعدة",
          "Espace supplémentaire prévu",
        )}
      </h3>
      {tiles(
        [30, 180, 365].map((d) => d + " " + t("days", "يوم", "jours")),
        [30, 180, 365].map((d) =>
          m.daily == null
            ? "—"
            : size(d * m.daily) +
              (m.low != null && m.high != null
                ? " · " + size(d * m.low) + " – " + size(d * m.high)
                : ""),
        ),
      )}
      <p className="hint">
        {t(
          "Provisional extrapolation from database allocation. Average and P10–P90 of observed growth. Excludes backups and new DEM files. At least ten minutes are needed.",
          "تقدير مبدئي من نمو مساحة القاعدة، يعرض المتوسط والنطاق بين المئينين 10 و90 عند توفر ثلاث فترات. يستثني النسخ وملفات التضاريس الإضافية. يلزم عشر دقائق على الأقل.",
          "Projection provisoire des allocations SQLite, moyenne et P10–P90. Hors sauvegardes et nouveaux fichiers de relief. Dix minutes au minimum.",
        )}{" "}
        · {m.windows} × {m.unit / 60} min
      </p>
      <div className="scrollField">
        <table>
          <thead>
            <tr>
              <th>{t("Metric", "المؤشر", "Mesure")}</th>
              <th>n</th>
              <th>P50</th>
              <th>P95</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(m.metrics).map((q, i) => (
              <tr key={i}>
                <td>{labels[i]}</td>
                <td>{q.n}</td>
                <td>{unit(i, q.p50)}</td>
                <td>{unit(i, q.p95)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        {t(
          "Map and report times use the last completed operation per minute. Gaps are missed samples, not proof of lost reception.",
          "زمن الخريطة والتقارير لآخر عملية مكتملة بالدقيقة. انقطاع القياس وحده لا يثبت فقد الاستقبال.",
          "Dernière opération terminée par minute. Les lacunes de mesure ne prouvent pas une perte de réception.",
        )}
      </p>
    </Section>
  );
}
