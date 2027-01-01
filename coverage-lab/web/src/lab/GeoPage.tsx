// The geographic page. Nothing that draws a map is loaded or run until the user asks for it,
// and only one of the two maps runs at a time.
import { lazy, Suspense, useState } from "react";
import { More, Section, useLab } from "./shared.tsx";
import { Relief3D } from "./Relief3D.tsx";
const Analysis = lazy(() => import("./Atlas.tsx"));

export function GeoPage() {
  const { t, mask } = useLab();
  const [running, run] = useState<"none" | "relief" | "analysis">("none");
  if (mask)
    return (
      <div className="panel">
        {t(
          "Privacy is on. Use the relative map to avoid exposing station locations.",
          "الخصوصية مفعّلة. استخدم الخريطة النسبية لحجب مواقع المحطات.",
          "Confidentialité active. Utilisez la carte relative pour masquer les sites.",
        )}{" "}
        <More page="map" />
      </div>
    );
  const open = running === "analysis";
  return (
    <>
      <Relief3D on={running === "relief"} setOn={(on) => run(on ? "relief" : "none")} />
      <Section
        title={t("Coverage and line-of-sight analysis", "تحليل التغطية وخط النظر", "Analyse de couverture et de visée")}
        sub={t(
          "Recorded positions, aircraft, obstacles and antenna height. Off until opened.",
          "المواضع المسجّلة والطائرات والعوائق وارتفاع الهوائي. متوقفة حتى تفتحها.",
          "Positions, avions, obstacles et hauteur d’antenne. Inactif tant qu’il n’est pas ouvert.",
        )}
        action={
          <button className="secondary" data-analysis aria-expanded={open} onClick={() => run(open ? "none" : "analysis")}>
            {open ? t("Close", "إغلاق", "Fermer") : t("Open analysis", "فتح أدوات التحليل", "Ouvrir l’analyse")}
          </button>
        }
      >
        {null}
      </Section>
      {open && (
        <Suspense fallback={<div className="panel">…</div>}>
          <Analysis />
        </Suspense>
      )}
    </>
  );
}
