// Reception by direction and distance as a heatmap, with the weakest area named first.
import { useMemo, useState } from "react";
import { Map as MapIcon, Mountain } from "lucide-react";
import type { Site } from "./Figures.tsx";
import { heatAt, inkOn, usePaint } from "./palette.ts";
import { named, pointAt, sectorMiddle, sectorName } from "./bearing.ts";
import { median } from "../../../src/server/analysis.ts";
import { HeatKey } from "./Stage.tsx";
import { Section, useLab } from "./shared.tsx";

type Weak = { sector: number; ring: number; value: number; others: number; rate: boolean };
/** The cell that falls furthest behind other directions at the same distance, or the shortest sector without a reference. */
export function weakest(s: Site): Weak | null {
  if (s.total.ref.total > 0) {
    let worst: Weak | null = null;
    for (let ring = 0; ring < 12; ring++) {
      const row = s.sectors.flatMap((_, sector) => {
        const rate = s.cells[sector * 12 + ring]?.ref.rate;
        return rate == null ? [] : [{ sector, rate }];
      });
      if (row.length < 4) continue;
      const low = row.reduce((a, b) => (b.rate < a.rate ? b : a)),
        others = median(row.filter((v) => v !== low).map((v) => v.rate))!;
      if (others - low.rate >= 10 && (!worst || others - low.rate > worst.others - worst.value))
        worst = { sector: low.sector, ring, value: low.rate, others, rate: true };
    }
    return worst;
  }
  const row = s.sectors.flatMap((m, sector) => (m.p95 !== null && m.sampleSize >= 20 ? [{ sector, km: m.p95 }] : []));
  if (row.length < 4) return null;
  const low = row.reduce((a, b) => (b.km < a.km ? b : a)),
    others = median(row.filter((v) => v !== low).map((v) => v.km))!;
  return low.km <= others * 0.85 ? { sector: low.sector, ring: Math.min(11, Math.floor(low.km / 50)), value: low.km, others, rate: false } : null;
}

export function Matrix({ s, step, prior, past }: { s: Site; step: number; prior?: Site; past: string }) {
  const { t, n, dist, km, u, dirs, go } = useLab(),
    paint = usePaint();
  const [chosen, set] = useState<number | null>(null);
  const weak = useMemo(() => weakest(s), [s]);
  const ref = s.total.ref.total > 0;
  const columns = Math.max(6, 1 + Math.max(0, ...Object.entries(s.cells).filter(([, v]) => v.n).map(([k]) => +k % 12)));
  const key = chosen ?? (weak ? weak.sector * 12 + weak.ring : Number(Object.entries(s.cells).sort((a, b) => b[1].n - a[1].n)[0]?.[0] ?? 0)),
    m = s.cells[key],
    old = prior?.cells[key];
  const [sector, ring] = [Math.floor(key / 12), key % 12];
  const most = Math.max(1, ...Object.values(s.cells).map((v) => v.passes ?? 0));
  const band = (i: number) => (i === 11 ? "≥ " + dist(550) : km(i * 50) + "–" + km(i * 50 + 50) + " " + u);
  const name = (i: number) => sectorName(i, step, dirs),
    place = (i: number) => (step === 45 ? name(i) : name(i) + " (" + named(sectorMiddle(i, step), dirs) + ")");
  const few = t("Not enough passes", "عبورات غير كافية", "Trop peu de passages");
  const send = (page: "map" | "terrain") => {
    pointAt({ bearing: sectorMiddle(sector, step), km: ring * 50 + 25 });
    go(page);
  };
  return (
    <>
      <section className={"panel edge " + (weak ? "warn" : "ok")}>
        <h2>
          {weak
            ? weak.rate
              ? t(`Weakest area: ${place(weak.sector)}, ${band(weak.ring)}`, `أضعف منطقة: ${place(weak.sector)}، ${band(weak.ring)}`, `Zone la plus faible : ${place(weak.sector)}, ${band(weak.ring)}`)
              : t(`Shortest range: ${place(weak.sector)}`, `أقصر مدى: ${place(weak.sector)}`, `Portée la plus courte : ${place(weak.sector)}`)
            : t("No direction stands out as weak", "لا يوجد اتجاه ضعيف بشكل واضح", "Aucune direction nettement faible")}
        </h2>
        <p>
          {!weak
            ? t("At the same distance, all directions are close to each other.", "عند المسافة نفسها تتقارب كل الاتجاهات.", "À distance égale, toutes les directions sont proches.")
            : weak.rate
              ? t(
                  `The station catches about ${n(weak.value)}% of what the reference station does here, against about ${n(weak.others)}% in the other directions.`,
                  `تلتقط المحطة نحو ${n(weak.value)}٪ مما يلتقطه المرجع هنا، مقابل نحو ${n(weak.others)}٪ في الاتجاهات الأخرى.`,
                  `La station capte environ ${n(weak.value)} % de ce que reçoit la référence, contre environ ${n(weak.others)} % ailleurs.`,
                )
              : t(
                  `95% of positions here are within ${dist(weak.value)}, against about ${dist(weak.others)} in the other directions.`,
                  `95٪ من المواضع هنا ضمن ${dist(weak.value)}، مقابل نحو ${dist(weak.others)} في الاتجاهات الأخرى.`,
                  `95 % des positions sont à moins de ${dist(weak.value)}, contre environ ${dist(weak.others)} ailleurs.`,
                )}{" "}
          {!ref && weak &&
            t(
              "Fewer flights can look the same. Choose a reference station in More options to measure a detection rate.",
              "قد يكون السبب قلة الرحلات. اختر محطة مرجعية من خيارات إضافية لقياس نسبة الرصد.",
              "Un trafic plus faible donne le même effet. Choisissez une référence dans Plus d’options pour mesurer un taux.",
            )}
        </p>
      </section>
      <Section
        title={
          ref
            ? t("Detection rate by direction and distance", "نسبة الرصد حسب الاتجاه والمسافة", "Taux de détection par direction et distance")
            : t("Aircraft passes by direction and distance", "عبورات الطائرات حسب الاتجاه والمسافة", "Passages par direction et distance")
        }
        sub={t("Choose a cell for its details", "اختر خلية لعرض تفاصيلها", "Choisissez une case pour ses détails")}
      >
        <div className="heatScroll">
          <div
            className={"heatGrid" + (step < 45 ? " dense" : "")}
            style={{ gridTemplateColumns: "minmax(88px, auto) repeat(" + columns + ", minmax(52px, 1fr))" }}
          >
            <b />
            {Array.from({ length: columns }, (_, i) => (
              <b className="col" key={i}>
                <bdi>{band(i)}</bdi>
              </b>
            ))}
            {s.sectors.flatMap((_, i) => [
              <b key={"d" + i}>{name(i)}</b>,
              ...Array.from({ length: columns }, (_, col) => {
                const k = i * 12 + col,
                  v = s.cells[k],
                  r = v?.ref.rate;
                const share = ref ? (r == null ? null : r / 100) : v?.passes ? Math.sqrt(v.passes / most) : null;
                const fill = share === null ? null : heatAt(paint, share);
                return (
                  <button
                    key={k}
                    className={fill ? "" : "none"}
                    aria-pressed={k === key}
                    aria-label={name(i) + ", " + band(col)}
                    title={name(i) + " · " + band(col) + " · " + t("passes", "عبورات", "passages") + " " + n(v?.passes)}
                    style={fill ? { background: fill, color: inkOn(fill) } : undefined}
                    onClick={() => set(k)}
                  >
                    {ref ? (r == null ? "—" : n(r) + "%") : v?.passes ? n(v.passes) : "—"}
                  </button>
                );
              }),
            ])}
          </div>
        </div>
        <div className="scaleBar">
          <HeatKey
            label={ref ? t("Share of the reference", "النسبة من المرجع", "Part de la référence") : t("Passes", "عبورات", "Passages")}
            from={ref ? "0%" : "1"}
            to={ref ? "100%" : n(most)}
          />
          <span>
            {ref
              ? t("— fewer than 20 passes", "— أقل من 20 عبورًا", "— moins de 20 passages")
              : t("— none received", "— لم يُرصد شيء", "— rien reçu")}
          </span>
        </div>
      </Section>
      <Section
        title={place(sector) + ", " + band(ring)}
        sub={
          m?.ref.rate == null
            ? ref
              ? few
              : t(`${n(m?.passes)} passes received`, `${n(m?.passes)} عبورًا مرصودًا`, `${n(m?.passes)} passages reçus`)
            : t(`${n(m.ref.total)} reference passes, ${n(m.ref.matched)} also received here`, `${n(m.ref.total)} عبورًا في المرجع، رُصد منها هنا ${n(m.ref.matched)}`, `${n(m.ref.total)} passages de référence, dont ${n(m.ref.matched)} reçus ici`)
        }
        action={
          <div className="inline wrap noPrint">
            <button className="primary" onClick={() => send("map")}>
              <MapIcon />
              {t("Show on the map", "عرض على الخريطة", "Afficher sur la carte")}
            </button>
            <button className="secondary" onClick={() => send("terrain")}>
              <Mountain />
              {t("Check the terrain here", "فحص التضاريس هنا", "Vérifier le relief")}
            </button>
          </div>
        }
      >
        <div className="specs compact">
          {(
            [
              [t("Passes", "عبورات", "Passages"), n(m?.passes)],
              [past, n(old?.passes)],
              [t("Positions", "المواضع", "Positions"), n(m?.n)],
              [t("Average signal", "متوسط الإشارة", "Signal moyen"), n(m?.rssi, 1) + " dBFS"],
              ...(ref
                ? [
                    [t("Likely range, 95%", "النطاق المرجّح 95٪", "Intervalle à 95 %"), m?.ref.ci ? m.ref.ci.map((v) => n(v, 1) + "%").join(" – ") : few],
                    [t("Aircraft / effective n", "الطائرات / الحجم الفعّال", "Avions / n effectif"), m?.ref.total ? n(m.ref.aircraft) + " / " + n(m.ref.effective, 1) : "—"],
                    [
                      t("Confidence", "الثقة", "Confiance"),
                      m?.ref.rate == null
                        ? few
                        : m.ref.confidence === "high"
                          ? t("High", "مرتفعة", "Élevée")
                          : m.ref.confidence === "low"
                            ? t("Low", "منخفضة", "Faible")
                            : t("Moderate", "متوسطة", "Moyenne"),
                    ],
                  ]
                : []),
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k}>
              {k}
              <bdi>{v}</bdi>
            </div>
          ))}
        </div>
        {ref && (
          <details>
            <summary>{t("How the rate is measured", "كيف تُقاس النسبة؟", "Calcul du taux")}</summary>
            <p className="hint">
              {t(
                "Direct ADS-B only for matching · same ICAO within 3 s, 2.5 km and 1,500 ft if known. Two fixes per reference visit. A reference is a sample, not all air traffic.",
                "المطابقة للرصد المباشر فقط · معرّف ICAO نفسه خلال 3 ث و2.5 كم و1500 قدم عند توفرها. يتطلب العبور المرجعي موضعين. المرجع عيّنة من حركة الطيران.",
                "ADS-B direct · même ICAO à 3 s, 2,5 km et 1 500 ft si connu. Deux positions par passage de référence. La référence est un échantillon.",
              )}
            </p>
            <p className="hint">
              {t(
                "Repeated visits by one aircraft reduce the effective sample. Approximate Wilson bounds use (Σ visits)² / Σ visits² grouped by address. At least 20 visits and 5 effective observations are required. Confidence also considers timing, continuity, overlap and reference quality.",
                "يقل حجم العينة الفعّال عند تكرار الطائرة. تستخدم حدود ويلسون التقريبية مربع مجموع العبورات مقسومًا على مجموع مربعاتها لكل عنوان. يلزم 20 عبورًا و5 مشاهدات فعّالة. تراعي الثقة أيضًا التوقيت والاستمرارية والتزامن وجودة المرجع.",
                "Les passages répétés réduisent l’effectif. Wilson approximatif avec (Σ visites)² / Σ visites² par adresse. Minimum 20 passages et 5 observations effectives. La confiance tient compte des horloges, de la continuité, du chevauchement et de la référence.",
              )}
            </p>
          </details>
        )}
      </Section>
    </>
  );
}
