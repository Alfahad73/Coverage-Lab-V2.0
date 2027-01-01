// The geographic page. Nothing that draws a map is loaded, polled or run until the user starts it.
import { lazy, Suspense, useEffect, useState } from "react";
import { Mountain, Play, Power } from "lucide-react";
import { More, Section, get, useLab, useResource } from "./shared.tsx";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import "./relief3d.css";
const Atlas = lazy(() => import("./Atlas.tsx"));

/** A hidden tab gives its graphics memory back after this long. */
const HIDDEN_MS = 60_000;

export function GeoPage() {
  const { t, mask, station } = useLab();
  const [on, turn] = useState(false),
    [rested, rest] = useState(false);
  const info = useResource(mask ? "" : "geo/" + station.id, (s) =>
    get<FieldInfo>("/api/fleet/field?id=" + encodeURIComponent(station.id) + "&hide", s),
  );
  const loc = info.data?.loc;
  useEffect(() => {
    if (!on) return;
    let timer: number | undefined;
    const watch = () => {
      window.clearTimeout(timer);
      if (document.hidden)
        timer = window.setTimeout(() => {
          rest(true);
          turn(false);
        }, HIDDEN_MS);
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
    };
  }, [on]);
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
  if (on)
    return (
      <>
        <div className="reliefStop">
          <button className="secondary" data-relief="stop" onClick={() => turn(false)}>
            <Power size={16} />
            {t("Turn off map", "إيقاف الخارطة", "Éteindre la carte")}
          </button>
        </div>
        <Suspense fallback={<div className="panel">…</div>}>
          <Atlas />
        </Suspense>
      </>
    );
  return (
    <Section
      title={t("3D map and coverage", "الخارطة ثلاثية الأبعاد والتغطية", "Carte 3D et couverture")}
      sub={t(
        "Terrain, imagery, buildings, aircraft, reception and line of sight in one map",
        "التضاريس والصور والمباني والطائرات والرصد وخط النظر في خارطة واحدة",
        "Relief, imagerie, bâtiments, avions, réception et visée sur une seule carte",
      )}
      cls="relief3d"
    >
      {info.data && !loc ? (
        <p className="notice">
          {t(
            "This station has no location yet. Enter its latitude and longitude in Equipment.",
            "لا يوجد موقع لهذه المحطة بعد. أدخل خط العرض وخط الطول في صفحة المعدات.",
            "Cette station n’a pas de position. Saisissez latitude et longitude dans Équipement.",
          )}{" "}
          <More page="equipment" />
        </p>
      ) : (
        <div className="reliefStart">
          <Mountain size={44} />
          {rested && (
            <b>
              {t(
                "Turned off while the tab was hidden, to free memory.",
                "أُوقفت الخارطة أثناء إخفاء الصفحة لتحرير الذاكرة.",
                "Éteinte pendant que l’onglet était masqué, pour libérer la mémoire.",
              )}
            </b>
          )}
          <p>
            {t(
              "The map is off and uses no processor or memory until you start it.",
              "الخارطة متوقفة ولا تستهلك المعالج أو الذاكرة حتى تشغّلها.",
              "La carte est éteinte et ne consomme rien tant que vous ne la lancez pas.",
            )}
          </p>
          <button
            className="primary"
            data-relief="start"
            disabled={!loc}
            onClick={() => {
              rest(false);
              turn(true);
            }}
          >
            <Play size={17} />
            {t("Start 3D map", "تشغيل الخارطة ثلاثية الأبعاد", "Lancer la carte 3D")}
          </button>
          <small>
            {info.data?.online === false
              ? t(
                  "Online maps are turned off on this recorder, so only local map files are used.",
                  "الخرائط عبر الإنترنت معطّلة في هذا المسجّل، فتُستخدم الملفات المحلية فقط.",
                  "Cartes en ligne désactivées : seuls les fichiers locaux sont utilisés.",
                )
              : t(
                  "Needs internet. Your browser asks public map services for the area you view, which shows them roughly where the station is.",
                  "تحتاج إلى الإنترنت. يطلب متصفحك المنطقة المعروضة من خدمات خرائط عامة، فتعرف هذه الخدمات موقع المحطة التقريبي.",
                  "Nécessite Internet. Votre navigateur demande la zone affichée à des services publics, qui voient donc la position approximative.",
                )}
          </small>
        </div>
      )}
    </Section>
  );
}
