// Terrain & antenna: what the ground hides now, and what a taller mast would change.
import { useEffect, useMemo, useState } from "react";
import { Box, Mountain } from "lucide-react";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import { elevation, hgt, type Dem } from "./relief.ts";
import { onlineDem } from "./reliefDem.ts";
import { sample } from "./ground.ts";
import { answer, limit, profile, reach, STEP, type Ground } from "./antenna.ts";
import { Figure, Legend, polar } from "./Figures.tsx";
import { useRings } from "./Stage.tsx";
import { usePaint } from "./palette.ts";
import { named, takeAim } from "./bearing.ts";
import { Empty, get, More, Section, Seg, useLab, useResource } from "./shared.tsx";
import { compass } from "./Charts.tsx";

const RAISES = [0, 2, 5, 10];
export function Terrain() {
  const { station, mask, t } = useLab();
  const info = useResource(mask ? "" : "terrain/" + station.id, (s) =>
    get<FieldInfo>("/api/fleet/field?id=" + encodeURIComponent(station.id) + "&hide", s),
  );
  if (mask)
    return (
      <Empty>
        {t("Privacy is on, so the station's position is not used.", "الخصوصية مفعّلة، لذلك لا يُستخدم موقع المحطة.", "Confidentialité active : la position n’est pas utilisée.")}
      </Empty>
    );
  return info.data ? <Model info={info.data} /> : <Empty error={info.error} />;
}

function Model({ info }: { info: FieldInfo }) {
  const { t, n, dist, dirs, station, live, go } = useLab(),
    paint = usePaint();
  const [base, setBase] = useState(info.height ?? 6),
    [plus, raise] = useState(5),
    [ft, target] = useState(5000),
    [aim] = useState(takeAim),
    [turned, turn] = useState<number | null>(aim && Math.round(aim.bearing / STEP) * STEP),
    [place, move] = useState(info.loc),
    [files, setFiles] = useState<Dem[]>([]),
    [bad, warn] = useState(false),
    [job, start] = useState(0),
    [ground, land] = useState<{ read: Ground; own: boolean } | null>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    if (!job || !place) return;
    const stop = new AbortController();
    land(null);
    fail(false);
    onlineDem(place, stop.signal)
      .then((d) => {
        // The service has no tiles for open sea.
        if (!stop.signal.aborted) land({ read: (lon, lat) => sample(d, lon, lat) ?? 0, own: false });
      })
      .catch(() => {
        if (!stop.signal.aborted) fail(true);
      });
    return () => {
      stop.abort();
    };
  }, [job, place]);
  useEffect(() => {
    if (files.length) land({ read: (lon, lat) => elevation(files, lat, lon), own: true });
  }, [files]);
  const foot = ground && place ? ground.read(place.lon, place.lat) : null;
  const lines = useMemo(
    () => (ground && place && foot !== null ? Array.from({ length: 360 / STEP }, (_, i) => profile(ground.read, place, i * STEP)) : null),
    [ground, place, foot],
  );
  const view = useMemo(() => {
    if (!lines || foot === null) return null;
    const at = (h: number) => {
      const top = foot + h,
        limits = lines.map((p) => limit(p, top));
      return { top, limits, reach: limits.map((l) => reach(l, top, ft)) };
    };
    const now = at(base),
      raised = at(base + plus);
    return { now, raised, gain: raised.reach.map((v, i) => v - now.reach[i]!) };
  }, [lines, foot, base, plus, ft]);
  const verdict = view && plus > 0 ? answer(view.gain) : null;
  const worst = view ? view.now.reach.indexOf(Math.min(...view.now.reach)) * STEP : 0;
  const az = turned ?? (verdict?.kind === "one" ? view!.gain.indexOf(Math.max(...view!.gain)) * STEP : worst);
  const many = t(`${n(plus)} m`, `${n(plus)} م`, `${n(plus)} m`),
    side = (d: number) => dirs[d]!.toLowerCase();
  return (
    <>
      <section className="panel">
        <div className="sectionLine">
          <div>
            <h2>{station.name}</h2>
            <div className="sub">
              {info.height === null
                ? t("Position comes from the station. Enter the antenna height below.", "الموقع من بيانات المحطة. أدخل ارتفاع الهوائي أدناه.", "Position issue de la station. Saisissez la hauteur ci-dessous.")
                : t("Position and height come from the station", "الموقع والارتفاع من بيانات المحطة", "Position et hauteur issues de la station")}
            </div>
          </div>
          <div className="inline wrap">
            {t("Raise antenna", "رفع الهوائي", "Élever l’antenne")}
            <Seg
              label={t("Raise antenna", "رفع الهوائي", "Élever l’antenne")}
              value={plus}
              onChange={raise}
              items={RAISES.map((v) => [v, "+" + v + " " + t("m", "م", "m")])}
            />
          </div>
        </div>
        <div className="moreOptions actions">
          <label>
            {t("Antenna height above ground · m", "ارتفاع الهوائي عن الأرض · م", "Hauteur au-dessus du sol · m")}
            <input type="number" min={0} max={300} step={0.5} value={base} onChange={(e) => setBase(Math.max(0, Math.min(300, +e.target.value)))} />
          </label>
          <label>
            {t("Aircraft altitude", "ارتفاع الطائرة", "Altitude de l’avion")}
            <select value={ft} onChange={(e) => target(+e.target.value)}>
              {[2000, 5000, 10000, 20000, 35000].map((v) => (
                <option key={v} value={v}>
                  {n(v)} ft
                </option>
              ))}
            </select>
          </label>
          <div className="inline wrap">
            <More page="equipment" text={t("Edit station details", "تعديل بيانات المحطة", "Modifier la station")} />
          </div>
        </div>
        <details>
          <summary>{t("Try another place or your own terrain files", "تجربة موقع آخر أو ملفات تضاريس خاصة", "Essayer un autre lieu ou vos fichiers de relief")}</summary>
          <form
            className="moreOptions"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              move({ lat: +f.get("lat")!, lon: +f.get("lon")! });
              turn(null);
            }}
          >
            <label>
              {t("Latitude", "خط العرض", "Latitude")}
              <input name="lat" type="number" step="any" min={-85} max={85} required defaultValue={place?.lat} />
            </label>
            <label>
              {t("Longitude", "خط الطول", "Longitude")}
              <input name="lon" type="number" step="any" min={-180} max={180} required defaultValue={place?.lon} />
            </label>
            <button className="secondary">{t("Use this place", "استخدام هذا الموقع", "Utiliser ce lieu")}</button>
            <label>
              SRTM · HGT
              <input
                type="file"
                multiple
                accept=".hgt"
                onChange={async (e) => {
                  const chosen = Array.from(e.target.files ?? []);
                  warn(false);
                  try {
                    if (chosen.length > 9) throw Error();
                    setFiles(
                      await Promise.all(
                        chosen.map(async (f) => {
                          if (f.size > 27000000) throw Error();
                          return hgt(f.name, await f.arrayBuffer());
                        }),
                      ),
                    );
                  } catch {
                    warn(true);
                  }
                }}
              />
            </label>
          </form>
          {bad && (
            <p className="notice">
              {t("Use up to 9 uncompressed files named like N51W001.hgt.", "استخدم حتى 9 ملفات غير مضغوطة بأسماء مثل N51W001.hgt.", "Jusqu’à 9 fichiers non compressés nommés comme N51W001.hgt.")}
            </p>
          )}
        </details>
      </section>
      {!place ? (
        <p className="notice">
          {t("This station has no position yet.", "لا يوجد موقع لهذه المحطة بعد.", "Cette station n’a pas encore de position.")} <More page="equipment" />
        </p>
      ) : !view ? (
        <section className="panel">
          <div className="reliefStart">
            <Mountain size={42} />
            <b>
              {job && !failed && !ground
                ? t("Reading the terrain…", "جارٍ قراءة التضاريس…", "Lecture du relief…")
                : failed
                  ? t("The terrain could not be read.", "تعذّرت قراءة التضاريس.", "Le relief n’a pas pu être lu.")
                  : foot === null && ground
                    ? t("The files do not cover this place.", "لا تغطي الملفات هذا الموقع.", "Les fichiers ne couvrent pas ce lieu.")
                    : t("How far could this antenna see?", "إلى أي مدى يستطيع هذا الهوائي الرؤية؟", "Jusqu’où cette antenne peut-elle voir ?")}
            </b>
            <button className="primary" data-terrain="read" disabled={info.online === false || (!!job && !failed && !ground)} onClick={() => start(job + 1)}>
              <Mountain />
              {failed ? t("Try again", "إعادة المحاولة", "Réessayer") : t("Read the terrain", "قراءة التضاريس", "Lire le relief")}
            </button>
            <small>
              {info.online === false
                ? t("Online maps are turned off on this recorder. Add terrain files above.", "الخرائط عبر الإنترنت معطّلة في هذا المسجّل. أضف ملفات التضاريس أعلاه.", "Cartes en ligne désactivées. Ajoutez des fichiers ci-dessus.")
                : t(
                    "Needs internet. Ground heights around the station come from a public service, which sees roughly where it is.",
                    "تحتاج إلى الإنترنت. تأتي ارتفاعات الأرض حول المحطة من خدمة عامة تعرف موقعها التقريبي.",
                    "Nécessite Internet. Les altitudes viennent d’un service public, qui voit la position approximative.",
                  )}
            </small>
          </div>
        </section>
      ) : (
        <>
          <section className={"panel edge " + (verdict && verdict.kind !== "none" ? "ok" : "calm")} role="status">
            <h2>
              {!verdict
                ? t(
                    `The ground limits this antenna most to the ${side(Math.round(worst / 45) % 8)}`,
                    `أكثر ما تحدّ التضاريس هذا الهوائي باتجاه ${dirs[Math.round(worst / 45) % 8]}`,
                    `Le relief limite surtout l’antenne vers : ${side(Math.round(worst / 45) % 8)}`,
                  )
                : verdict.kind === "none"
                  ? t(`Raising the antenna ${many} would change little`, `رفع الهوائي ${many} لن يغيّر الكثير`, `Élever l’antenne de ${many} changerait peu`)
                  : verdict.kind === "even"
                    ? t(
                        `Raising the antenna ${many} may add about ${dist(verdict.km)} in every direction`,
                        `رفع الهوائي ${many} قد يضيف نحو ${dist(verdict.km)} في كل الاتجاهات`,
                        `Élever l’antenne de ${many} peut ajouter environ ${dist(verdict.km)} partout`,
                      )
                    : t(
                        `Raising the antenna ${many} may add about ${dist(verdict.km)} to the ${side(verdict.dir)}`,
                        `رفع الهوائي ${many} قد يضيف نحو ${dist(verdict.km)} باتجاه ${dirs[verdict.dir]}`,
                        `Élever l’antenne de ${many} peut ajouter environ ${dist(verdict.km)} vers : ${side(verdict.dir)}`,
                      )}
            </h2>
            <p>
              {verdict?.kind === "one" &&
                t(
                  `Other directions gain ${dist(verdict.low)} to ${dist(verdict.high)}. `,
                  `تكسب الاتجاهات الأخرى من ${dist(verdict.low)} إلى ${dist(verdict.high)}. `,
                  `Les autres directions gagnent de ${dist(verdict.low)} à ${dist(verdict.high)}. `,
                )}
              {t(
                `For aircraft at ${n(ft)} ft. Estimated from the terrain only, without buildings or trees.`,
                `لطائرات على ارتفاع ${n(ft)} قدم. تقدير من التضاريس وحدها دون المباني والأشجار.`,
                `Pour des avions à ${n(ft)} ft. Estimation d’après le relief seul, sans bâtiments ni arbres.`,
              )}
            </p>
          </section>
          <div className="split">
            <Horizon now={view.now.reach} raised={view.raised.reach} plus={plus} az={az} pick={turn} />
            <Side p={lines![az / STEP]!} now={{ ...view.now, l: view.now.limits[az / STEP]!, km: view.now.reach[az / STEP]! }} raised={{ ...view.raised, l: view.raised.limits[az / STEP]!, km: view.raised.reach[az / STEP]! }} foot={foot!} plus={plus} ft={ft} az={az} measured={live?.window.reach.find((v) => v.band === -1 && v.slice === az / 5)?.maxKm} show={() => go("atlas")} />
          </div>
          <p className="hint">
            {ground?.own && lines!.some((p) => p.some((v) => v.z === null))
              ? t("Your files do not cover every direction out to 130 km. Missing ground counts as flat. ", "ملفاتك لا تغطي كل الاتجاهات حتى 130 كم. يُحسب الناقص كأرض مستوية. ", "Vos fichiers ne couvrent pas tout jusqu’à 130 km. Le reste est considéré plat. ")
              : ""}
            {t(
              "Terrain is read out to 130 km, with the Earth's curve and normal radio bending included. This is a limit set by the ground, not a promised range: antenna, cable, gain and traffic also matter.",
              "تُقرأ التضاريس حتى 130 كم مع احتساب انحناء الأرض وانكسار الموجات المعتاد. هذا حد تفرضه الأرض وليس مدى مضمونًا، فالهوائي والكابل والكسب وحركة الطيران لها أثرها أيضًا.",
              "Relief lu jusqu’à 130 km, avec courbure terrestre et réfraction normale. C’est une limite due au sol, pas une portée promise : antenne, câble, gain et trafic comptent aussi.",
            )}
          </p>
        </>
      )}
    </>
  );

}

function Horizon({ now, raised, plus, az, pick }: { now: number[]; raised: number[]; plus: number; az: number; pick: (a: number) => void }) {
  const { t, n } = useLab(),
    paint = usePaint(),
    many = t(`${n(plus)} m`, `${n(plus)} م`, `${n(plus)} m`);
  const rings = useRings(Math.max(...raised, ...now)),
    k = 190 / rings.at(-1)!.km;
  const shape = (v: number[]) => "M" + v.map((km, i) => polar(km * k, i * STEP).map((x) => x.toFixed(1)).join(" ")).join("L") + "Z";
  return (
    <Figure title={t("Horizon in every direction", "الأفق في كل اتجاه", "Horizon dans chaque direction")} sub={t("Choose a direction to see what limits it", "اختر اتجاهًا لمعرفة ما يحدّه", "Choisissez une direction pour voir ce qui la limite")}>
      <svg
        viewBox="-240 -222 480 444"
        className="dataSvg"
        direction="ltr"
        fill={paint.sub}
        style={{ cursor: "pointer" }}
        onClick={(e) => {
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
          pick((Math.round(((Math.atan2(p.x, -p.y) * 180) / Math.PI + 360) / STEP) * STEP) % 360);
        }}
      >
        {rings.map((r) => (
          <circle key={r.label} r={r.km * k} fill="none" stroke={paint.grid} strokeDasharray="3 4" />
        ))}
        {plus > 0 && <path d={shape(raised)} fill={paint.accent} fillOpacity=".3" stroke={paint.accent} strokeWidth="1.6" strokeLinejoin="round" />}
        <path d={shape(now)} fill={paint.bg} fillOpacity={plus > 0 ? 0.55 : 0} stroke={paint.mark} strokeWidth="2.4" strokeLinejoin="round" />
        <path d={"M0 0L" + polar(194, az)} stroke={paint.ink} strokeWidth="1.5" strokeDasharray="5 4" />
        {compass.map((d, i) => {
          const [x, y] = polar(208, i * 45);
          return (
            <text key={d} x={x} y={y! + 4} textAnchor="middle" fill={i % 2 ? paint.sub : paint.ink} fontWeight="600">
              {d}
            </text>
          );
        })}
        {rings.map((r) => (
          <text key={r.label} x={polar(r.km * k, 22)[0]} y={polar(r.km * k, 22)[1]! + 4} textAnchor="middle" fontSize="10" stroke={paint.bg} strokeWidth="3" paintOrder="stroke">
            {r.label}
          </text>
        ))}
        <circle r="4.5" fill={paint.ink} />
      </svg>
      <Legend names={[t("Now", "الآن", "Actuel"), ...(plus ? [t(`Raised ${many}`, `بعد الرفع ${many}`, `Élevée de ${many}`)] : [])]} palette={[paint.mark, paint.accent]} />
    </Figure>
  );
}

type State = { top: number; l: ReturnType<typeof limit>; km: number };
function Side({ p, now, raised, foot, plus, ft, az, measured, show }: { p: ReturnType<typeof profile>; now: State; raised: State; foot: number; plus: number; ft: number; az: number; measured?: number; show: () => void }) {
  const { t, n, dist, dirs } = useLab(),
    paint = usePaint(),
    many = t(`${n(plus)} m`, `${n(plus)} م`, `${n(plus)} m`);
  const R = (6371.0088 * 4) / 3,
    drop = (d: number) => (d * d * 1000) / (2 * R);
  const far = Math.max(12, Math.min(130, (now.l.at?.km ?? 25) * 2)),
    pts = [{ d: 0, z: foot as number | null }, ...p.filter((v) => v.d <= far)];
  const sight = (s: State, d: number) => s.top + s.l.angle * d * 1000;
  const hs = [...pts.map((v) => (v.z ?? 0) - drop(v.d)), sight(now, far), sight(raised, far), raised.top],
    lo = Math.min(...hs),
    hi = Math.max(...hs),
    pad = Math.max(10, (hi - lo) * 0.12);
  const X = (d: number) => 20 + (560 * d) / far,
    Y = (m: number) => 262 - (236 * (m - lo)) / (hi - lo + pad);
  const name = named(az, dirs);
  return (
    <Figure title={t(`What limits the ${name.toLowerCase()}`, `ما يحدّ اتجاه ${name}`, `Ce qui limite : ${name.toLowerCase()}`)} sub={az + "°"}>
      <svg className="dataSvg" viewBox="0 0 600 300" fill={paint.sub} direction="ltr">
        <path d={"M20 272" + pts.map((v) => "L" + X(v.d).toFixed(1) + " " + Y((v.z ?? 0) - drop(v.d)).toFixed(1)).join("") + "L580 272Z"} fill={paint.land} />
        <path d={"M" + X(0) + " " + Y(now.top) + "L" + X(far) + " " + Y(sight(now, far))} stroke={paint.mark} strokeWidth="2.4" strokeDasharray={plus ? "7 5" : undefined} />
        {plus > 0 && <path d={"M" + X(0) + " " + Y(raised.top) + "L" + X(far) + " " + Y(sight(raised, far))} stroke={paint.accent} strokeWidth="2.4" />}
        <path d={"M" + X(0) + " " + Y(foot) + "V" + Y(raised.top)} stroke={paint.ink} strokeWidth="3" />
        {now.l.at && now.l.at.km <= far && <circle cx={X(now.l.at.km)} cy={Y(now.l.at.m - drop(now.l.at.km))} r="5" fill={paint.mark} stroke={paint.bg} strokeWidth="1.5" />}
        {[0, 0.5, 1].map((f) => (
          <text key={f} x={X(far * f)} y="291" textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}>
            {dist(far * f, far < 20 ? 1 : 0)}
          </text>
        ))}
      </svg>
      <div className="figureText">
        <p>
          {now.l.at
            ? t(
                `Ground at ${n(now.l.at.m)} m, ${dist(now.l.at.km, now.l.at.km < 10 ? 1 : 0)} away, sets the limit. Aircraft below the dashed line are hidden.`,
                `أرض بارتفاع ${n(now.l.at.m)} م على بعد ${dist(now.l.at.km, now.l.at.km < 10 ? 1 : 0)} هي التي تحدّ الرؤية. الطائرات تحت الخط المتقطع محجوبة.`,
                `Un sol à ${n(now.l.at.m)} m, à ${dist(now.l.at.km, now.l.at.km < 10 ? 1 : 0)}, fixe la limite. Les avions sous la ligne pointillée sont masqués.`,
              )
            : t("Nothing rises above the horizon here. Only the curve of the Earth sets the limit.", "لا شيء يرتفع فوق الأفق هنا. انحناء الأرض وحده يحدّ الرؤية.", "Rien ne dépasse l’horizon ici. Seule la courbure terrestre limite.")}
        </p>
        <div className="strip">
          <span>
            {t("Now", "الآن", "Actuel")} · {n(ft)} ft
            <bdi>{dist(now.km)}</bdi>
          </span>
          {plus > 0 && (
            <span>
              +{many}
              <bdi>{dist(raised.km)}</bdi>
            </span>
          )}
          <span>
            {t("Farthest in the last 10 min", "أبعد رصد في آخر 10 د", "Maximum sur 10 min")}
            <bdi>{dist(measured)}</bdi>
          </span>
        </div>
        <button className="secondary noPrint" onClick={show}>
          <Box />
          {t("Show on the 3D map", "عرض على الخارطة ثلاثية الأبعاد", "Afficher sur la carte 3D")}
        </button>
      </div>
    </Figure>
  );
}
