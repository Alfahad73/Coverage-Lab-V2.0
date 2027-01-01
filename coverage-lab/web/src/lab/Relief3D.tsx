import { useEffect, useRef, useState } from "react";
import { Mountain, Power, Play } from "lucide-react";
import { More, Section, Seg, get, useLab, useResource, useSaved } from "./shared.tsx";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import type { Camera, Scene } from "./reliefScene.ts";
import type { BuildingInfo, Hour, Imagery, Level, ViewName } from "./reliefModel.ts";
import "./relief3d.css";

/** A hidden tab gives its graphics memory back after this long. */
const HIDDEN_MS = 60_000;
const oneOf = (...a: string[]) => (v: unknown) => typeof v === "string" && a.includes(v);

export function Relief3D({ on, setOn }: { on: boolean; setOn: (on: boolean) => void }) {
  const { t, station, n } = useLab();
  const [level, setLevel] = useSaved<Level>("relief.level", "balanced", oneOf("light", "balanced", "high"));
  const [hour, setHour] = useSaved<Hour>("relief.hour", "day", oneOf("day", "sunset", "night"));
  const [photo, setPhoto] = useSaved<Imagery>("relief.photo", "open", oneOf("open", "detail"));
  const [scale, setScale] = useState(1),
    [buildings, setBuildings] = useState(true);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading"),
    [trouble, setTrouble] = useState<string[]>([]),
    [picked, pick] = useState<BuildingInfo | null>(null),
    [rested, rest] = useState(false);
  const el = useRef<HTMLDivElement>(null),
    scene = useRef<Scene | null>(null),
    camera = useRef<Camera | undefined>(undefined);
  const info = useResource("relief/" + station.id, (s) =>
    get<FieldInfo>("/api/fleet/field?id=" + encodeURIComponent(station.id) + "&hide", s),
  );
  const loc = info.data?.loc,
    height = info.data?.height ?? null;

  const begin = () => {
    rest(false);
    setState("loading");
    setOn(true);
  };
  useEffect(() => {
    if (!on || !el.current || !loc) return;
    const ctrl = new AbortController();
    setState("loading");
    setTrouble([]);
    pick(null);
    import("./reliefScene.ts")
      .then((m) =>
        ctrl.signal.aborted || !el.current
          ? null
          : m.createScene(
              el.current,
              {
                pins: [{ ...loc, name: station.name, height }],
                level,
                hour,
                photo,
                scale,
                buildings,
                camera: camera.current,
                onReady: () => setState("ready"),
                onTrouble: (s) => setTrouble((a) => [...a, s]),
                onPick: pick,
              },
              ctrl.signal,
            ),
      )
      .then((s) => {
        if (ctrl.signal.aborted) s?.dispose();
        else scene.current = s;
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState("failed");
      });
    return () => {
      ctrl.abort();
      if (scene.current) {
        camera.current = scene.current.camera();
        scene.current.dispose();
        scene.current = null;
      }
    };
    // Changing quality rebuilds the scene at the same view; the rest is applied to the running one.
  }, [on, level, loc?.lat, loc?.lon, height]);
  useEffect(() => {
    scene.current?.setHour(hour);
  }, [hour]);
  useEffect(() => {
    scene.current?.setPhoto(photo);
  }, [photo]);
  useEffect(() => {
    scene.current?.setScale(scale);
  }, [scale]);
  useEffect(() => {
    scene.current?.setBuildings(buildings);
  }, [buildings]);
  useEffect(() => {
    if (!on) return;
    let timer: number | undefined;
    const watch = () => {
      window.clearTimeout(timer);
      if (document.hidden)
        timer = window.setTimeout(() => {
          rest(true);
          setOn(false);
        }, HIDDEN_MS);
    };
    document.addEventListener("visibilitychange", watch);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
    };
  }, [on]);

  const names: Record<string, string> = {
    dem: t("terrain", "التضاريس", "relief"),
    slopes: t("terrain", "التضاريس", "relief"),
    photo: t("imagery", "الصور", "imagerie"),
    buildings: t("buildings", "المباني", "bâtiments"),
    ground: t("roads", "الطرق", "routes"),
  };
  const jump: [ViewName, string][] = [
    ["site", t("Antenna", "الهوائي", "Antenne")],
    ["area", t("Neighbourhood", "الحي", "Quartier")],
    ["horizon", t("Horizon", "الأفق", "Horizon")],
  ];
  return (
    <Section
      title={t("Realistic 3D map", "الخارطة ثلاثية الأبعاد الواقعية", "Carte 3D réaliste")}
      sub={t(
        "Real terrain, satellite imagery and mapped buildings around your station",
        "تضاريس حقيقية وصور فضائية ومبانٍ مرسومة حول محطتك",
        "Relief réel, imagerie satellite et bâtiments autour de votre station",
      )}
      action={
        on && (
          <button className="secondary" data-relief="stop" onClick={() => { rest(false); setOn(false); }}>
            <Power size={16} />
            {t("Turn off", "إيقاف الخارطة", "Éteindre")}
          </button>
        )
      }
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
      ) : info.data?.online === false ? (
        <p className="notice">
          {t(
            "Online maps are turned off on this recorder (CL_ONLINE_MAPS=off).",
            "الخرائط عبر الإنترنت معطّلة في هذا المسجّل (CL_ONLINE_MAPS=off).",
            "Cartes en ligne désactivées sur cet enregistreur (CL_ONLINE_MAPS=off).",
          )}
        </p>
      ) : !on ? (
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
          <button className="primary" data-relief="start" disabled={!loc} onClick={begin}>
            <Play size={17} />
            {t("Start 3D map", "تشغيل الخارطة ثلاثية الأبعاد", "Lancer la carte 3D")}
          </button>
          <small>
            {t(
              "Needs internet. Your browser asks public map services for the area you view, which shows them roughly where the station is.",
              "تحتاج إلى الإنترنت. يطلب متصفحك المنطقة المعروضة من خدمات خرائط عامة، فتعرف هذه الخدمات موقع المحطة التقريبي.",
              "Nécessite Internet. Votre navigateur demande la zone affichée à des services publics, qui voient donc la position approximative.",
            )}
          </small>
        </div>
      ) : (
        <>
          <div className="reliefTools">
            <div className="seg" role="group" aria-label={t("View", "المشهد", "Vue")}>
              {jump.map(([v, label]) => (
                <button key={v} data-view={v} onClick={() => scene.current?.go(v)}>
                  {label}
                </button>
              ))}
            </div>
            <Seg<Hour>
              value={hour}
              onChange={setHour}
              label={t("Light", "الإضاءة", "Lumière")}
              items={[
                ["day", t("Day", "نهار", "Jour")],
                ["sunset", t("Sunset", "غروب", "Couchant")],
                ["night", t("Night", "ليل", "Nuit")],
              ]}
            />
            <Seg<Imagery>
              value={photo}
              onChange={setPhoto}
              label={t("Imagery", "الصور", "Imagerie")}
              items={[
                ["open", t("Open imagery", "صور مفتوحة", "Imagerie libre")],
                ["detail", t("High detail (Esri)", "دقة عالية (Esri)", "Haute définition (Esri)")],
              ]}
            />
            <label>
              {t("Quality", "الجودة", "Qualité")}
              <select value={level} data-relief="level" onChange={(e) => setLevel(e.target.value as Level)}>
                <option value="light">{t("Light", "خفيفة", "Légère")}</option>
                <option value="balanced">{t("Balanced", "متوازنة", "Équilibrée")}</option>
                <option value="high">{t("High", "عالية", "Haute")}</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={buildings} onChange={(e) => setBuildings(e.target.checked)} />
              {t("Buildings", "المباني", "Bâtiments")}
            </label>
            <label>
              {t("Terrain height", "مقياس الارتفاع", "Échelle du relief")}
              <input dir="ltr" type="range" min={1} max={3} step={0.25} value={scale} onChange={(e) => setScale(+e.target.value)} />
              <bdi>{n(scale, 2)}×</bdi>
            </label>
          </div>
          <div className="fieldScene reliefView" data-state={state}>
            <div className="sceneMap" ref={el} />
            {state === "loading" && (
              <div className="reliefNote" role="status">{t("Loading the map…", "جارٍ تحميل الخارطة…", "Chargement de la carte…")}</div>
            )}
            {state === "failed" && (
              <div className="reliefNote" role="alert">
                {t(
                  "The map could not start. Check the internet connection and that the browser has WebGL2.",
                  "تعذّر تشغيل الخارطة. تحقق من الإنترنت ومن دعم المتصفح لـ WebGL2.",
                  "Échec du démarrage. Vérifiez Internet et la prise en charge de WebGL2.",
                )}
              </div>
            )}
            {picked && (
              <div className="reliefNote pick" dir="auto" role="status">
                <b>{picked.name ?? t("Building", "مبنى", "Bâtiment")}</b>
                <span>
                  {n(picked.m, 1)} m ·{" "}
                  {picked.basis === "recorded"
                    ? t("recorded height", "ارتفاع مسجّل", "hauteur enregistrée")
                    : picked.basis === "floors"
                      ? t("from the number of floors", "محسوب من عدد الطوابق", "d’après le nombre d’étages")
                      : t("assumed, height not recorded", "ارتفاع مفترض لعدم وجود قياس", "supposée, non enregistrée")}
                </span>
              </div>
            )}
          </div>
          {trouble.length > 0 && (
            <p className="notice">
              {t("Some map data did not load:", "تعذّر تحميل بعض بيانات الخارطة:", "Données non chargées :")}{" "}
              {[...new Set(trouble.map((s) => names[s] ?? s))].join("، ")}
            </p>
          )}
          <p className="hint">
            {t(
              "Right-drag or Ctrl-drag to turn and tilt. Click a building for its height. Many buildings have no recorded height and are drawn at a typical one, so use the analysis tools, not this view, to judge obstructions.",
              "اسحب بالزر الأيمن أو مع Ctrl للدوران والميل. انقر على مبنى لمعرفة ارتفاعه. مبانٍ كثيرة بلا ارتفاع مسجّل وتُرسم بارتفاع نموذجي، فاعتمد على أدوات التحليل لا على هذا المشهد لتقدير العوائق.",
              "Glissez avec le bouton droit ou Ctrl pour tourner et incliner. Cliquez un bâtiment pour sa hauteur. Beaucoup n’ont pas de hauteur connue : utilisez les outils d’analyse pour juger les obstacles.",
            )}
          </p>
        </>
      )}
    </Section>
  );
}
