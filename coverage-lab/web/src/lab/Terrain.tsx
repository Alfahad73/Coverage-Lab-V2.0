import { useMemo, useState } from "react";
import { Section, More, useLab } from "./shared.tsx";
import { Figure, Legend } from "./Figures.tsx";
import { hgt, horizon, profileDEM, sight, type Dem } from "./relief.ts";
import { useStation } from "./Fleet.tsx";
export function Terrain() {
  const s = useStation();
  return s ? <Model lat={s.prefs.lat} lon={s.prefs.lon} base={s.prefs.height} /> : null;
}
function Model({ lat, lon, base }: { lat: string; lon: string; base: string }) {
  const { t, n, dist, mask, live } = useLab();
  const [tiles, set] = useState<Dem[]>([]),
    [warning, warn] = useState(false),
    [x, move] = useState(lat),
    [y, shift] = useState(lon);
  const [m, height] = useState(base),
    [plus, raise] = useState(2),
    [ft, target] = useState(5000),
    [km, range] = useState(60),
    [az, turn] = useState(90);
  const ready = !!(x && y && tiles.length && Math.abs(+x) <= 90 && Math.abs(+y) <= 180 && m && +m >= 0 && km > 0);
  const profile = useMemo(() => (ready ? profileDEM(tiles, +x, +y, az, km) : []), [tiles, x, y, az, km, ready]);
  const cone = useMemo(
    () => (ready ? Array.from({ length: 36 }, (_, i) => profileDEM(tiles, +x, +y, i * 10, km)) : []),
    [tiles, x, y, km, ready],
  );
  const a = ready ? sight(profile, +m, ft) : null,
    b = ready ? sight(profile, +m + plus, ft) : null;
  const upper = Math.max(100, ft * 0.3048, ...profile.map((v) => (v.z ?? 0) + v.bulge), b?.line[0] ?? 0);
  const py = (h: number) => 287 - (258 * h) / upper;
  const rows = live?.window.reach.filter((v) => v.band === -1 && v.slice === Math.floor(az / 5)) ?? [];
  const input = (name: string, v: number, set: (v: number) => void, max: number, min = 0) => (
    <label>
      {name}
      <input type="number" value={v} min={min} max={max} onChange={(e) => set(Math.max(min, Math.min(max, +e.target.value)))} />
    </label>
  );
  return (
    <>
      <Section
        title={t("Antenna placement simulator", "محاكاة موضع الهوائي", "Simulation d’implantation")}
        sub={t(
          "Local model · no station changes · effective Earth radius 4/3",
          "نموذج محلي لا يغيّر المحطة · نصف قطر الأرض الفعال 4/3",
          "Modèle local · rayon terrestre effectif 4/3",
        )}
      >
        <div className="fleetForm">
          <label>
            {t("Current height · m AGL", "الارتفاع الحالي عن الأرض · م", "Hauteur actuelle · m")}
            <input type="number" min={0} value={m} onChange={(e) => height(e.target.value)} />
          </label>
          {input(t("Add height · m", "ارتفاع إضافي · م", "Ajouter · m"), plus, raise, 300)}
          {input(t("Aircraft · ft MSL", "الطائرة · قدم عن سطح البحر", "Avion · ft MSL"), ft, target, 60000)}
          {input(t("Bearing · °", "الاتجاه · °", "Azimut · °"), az, turn, 359)}
          {input(t("Profile · km", "طول المقطع · كم", "Profil · km"), km, range, 500, 1)}
          {!mask && (
            <>
              <label>
                {t("Candidate latitude", "خط عرض الموقع المقترح", "Latitude proposée")}
                <input type="number" step="any" value={x} onChange={(e) => move(e.target.value)} />
              </label>
              <label>
                {t("Candidate longitude", "خط طول الموقع المقترح", "Longitude proposée")}
                <input type="number" step="any" value={y} onChange={(e) => shift(e.target.value)} />
              </label>
              <label>
                SRTM · HGT
                <input
                  type="file"
                  multiple
                  accept=".hgt"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []);
                    warn(false);
                    try {
                      if (files.length > 9) throw Error();
                      set(
                        await Promise.all(
                          files.map(async (f) => {
                            if (f.size > 27000000) throw Error();
                            return hgt(f.name, await f.arrayBuffer());
                          }),
                        ),
                      );
                    } catch {
                      set([]);
                      warn(true);
                    }
                  }}
                />
              </label>
            </>
          )}
        </div>
        <div className="inline wrap actions">
          {[0, 2, 5, 10].map((v) => (
            <button className="secondary" key={v} onClick={() => raise(v)}>
              +{v} m
            </button>
          ))}
          <More page="equipment" />
        </div>
        {warning && <p className="notice">HGT · N00E000.hgt · 1201² / 3601² · ≤ 9</p>}
        <div className="specs compact">
          <div>
            {t("Ground horizon", "الأفق الأرضي", "Horizon au sol")}
            <bdi>{m ? dist(horizon(+m), 2) : "—"}</bdi>
          </div>
          <div>
            +{plus} m<bdi>{m ? dist(horizon(+m + plus), 2) : "—"}</bdi>
          </div>
          <div>
            {t("Measured · 10 min · all altitudes", "مرصود · 10 د · كل الارتفاعات", "Observé · 10 min · toutes altitudes")}
            <bdi>{dist(rows[0]?.maxKm)}</bdi>
          </div>
        </div>
        <p className="hint">
          {t(
            "Smooth ground to horizon only. Enter coordinates and add uncompressed HGT tiles for the actual profile. Buildings, trees and local obstructions may be missing. No guaranteed reception distance.",
            "الأفق فوق سطح أملس فقط. أدخل الإحداثيات وحمّل ملفات HGT غير المضغوطة لعرض مقطع التضاريس. قد تغيب الأشجار والمباني والعوائق القريبة. لا يضمن النموذج مدى استقبال محددًا.",
            "Horizon sur sol lisse. Coordonnées et dalles HGT non compressées requises pour le relief. Arbres et bâtiments peuvent manquer. Aucune portée garantie.",
          )}
        </p>
      </Section>
      {a && b ? (
        <>
          <Figure
            title={t("Line of sight", "خط النظر", "Ligne de visée")}
            sub={az + "° · " + dist(km) + " · " + n(upper) + " m"}
          >
            <svg className="dataSvg" viewBox="0 0 600 320" fill="#accadc">
              {profile.map((v, i) =>
                v.z !== null ? (
                  <path key={i} d={"M" + (25 + i * 1.83) + " 287 V" + py(v.z + v.bulge)} stroke="#46827e" strokeWidth="2" />
                ) : null,
              )}
              {[a, b].map((v, i) => (
                <path
                  key={i}
                  d={"M25 " + py(v.line[0]!) + "L574 " + py(v.line.at(-1)!)}
                  stroke={i ? "#ffba52" : "#18d8af"}
                  strokeWidth="2"
                />
              ))}
              <text x="25" y="308">
                0
              </text>
              <text x="516" y="308">
                {dist(km)}
              </text>
            </svg>
            <Legend names={[t("Current", "الحالي", "Actuel"), "+" + plus + " m"]} />
          </Figure>
          <Section title={t("First potential obstruction", "أول عائق محتمل", "Premier obstacle potentiel")}>
            {[a, b].map((v, i) => (
              <div key={i} className="kv">
                +{i ? plus : 0} m
                <bdi>
                  {v.hit !== null
                    ? dist(v.hit, 2)
                    : !v.complete
                      ? t("Incomplete terrain", "تضاريس ناقصة", "Relief incomplet")
                      : t("Clear in sample", "لا عائق في العينات", "Dégagé sur les points")}
                </bdi>
              </div>
            ))}
          </Section>
          <Figure
            title={t("Terrain · oblique view", "التضاريس · منظور مائل", "Relief · vue oblique")}
            sub={t(
              "10° rays · amber indicates obstruction at selected height",
              "أشعة كل 10° · الكهرماني يشير لعائق عند الارتفاع المحدد",
              "Rayons de 10° · ambre pour obstacle",
            )}
          >
            <svg className="dataSvg" viewBox="-270 -210 540 390">
              {cone.map((p, i) => {
                const hit = sight(p, +m + plus, ft)?.hit;
                return (
                  <g key={i} onClick={() => turn(i * 10)}>
                    {p
                      .filter((v, j) => j % 4 === 0 && v.z !== null)
                      .map((v, j) => {
                        const alpha = (i * Math.PI) / 18;
                        return (
                          <circle
                            key={j}
                            cx={(v.d / km) * 235 * Math.sin(alpha)}
                            cy={(-v.d / km) * 124 * Math.cos(alpha) - Math.min(77, v.z! * 0.045)}
                            r={2}
                            fill={hit && v.d >= hit ? "#ffb752" : "#22cbbb"}
                          />
                        );
                      })}
                  </g>
                );
              })}
            </svg>
          </Figure>
        </>
      ) : (
        <div className="notice">
          {t(
            "Terrain unavailable for this point. Load tiles locally to run line-of-sight tests.",
            "لا تتوفر تضاريس لهذه النقطة. أضف ملفات الارتفاع محليًا لاختبار خط النظر.",
            "Relief indisponible à cet endroit. Ajoutez des dalles locales.",
          )}
        </div>
      )}
    </>
  );
}
