// Where positions were received, in cells of 10 km.
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { Result } from "../../../src/fleet/worker.ts";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import { distanceBearing } from "../../../src/collector/geo.ts";
import { AltitudeKey, CELL, HeatKey, NameKey, nothing, Stage, type Layers, type Spot } from "./Stage.tsx";
import { heatAt, usePaint } from "./palette.ts";
import { altitudeColor } from "./atlasModel.ts";
import { bearingOf, named, sectorMiddle, sectorStart, takeAim } from "./bearing.ts";
import { get, useLab, useResource, type Translate } from "./shared.tsx";

export const layerNames = (t: Translate) => [
  t("Density", "الكثافة", "Densité"),
  t("Altitude", "الارتفاع", "Altitude"),
  t("Signal", "الإشارة", "Signal"),
  t("Only this station", "خلايا منفردة", "Zones exclusives"),
  t("Shared cells", "خلايا مشتركة", "Zones communes"),
  t("Track handover", "انتقال التتبّع", "Relais"),
  t("Altitude, raised", "ارتفاع مجسّم", "Altitude en relief"),
  t("Against the reference", "مقارنة بالمرجع", "Face à la référence"),
  t("Range by direction", "المدى حسب الاتجاه", "Portée par direction"),
  t("Live aircraft", "الطائرات الحية", "Avions en direct"),
];

export function CoverageMap({
  data,
  names,
  layer,
  opacity,
  palette,
  hideFirst,
}: {
  data: Result;
  names: string[];
  layer: number;
  opacity: number;
  palette: string[];
  hideFirst: boolean;
}) {
  const { t, n, time, dist, mask, list, station, hidePlanes, dirs } = useLab(),
    paint = usePaint();
  const [cell, choose] = useState<{ x: number; y: number } | null>(null),
    [aim, setAim] = useState(takeAim),
    [flight, pickFlight] = useState("");
  const quiet = mask || hidePlanes || !list.showAircraft;
  const fieldKey = layer === 9 && !quiet ? "/api/fleet/field?id=" + encodeURIComponent(station.id) : "";
  const field = useResource(fieldKey, (s) => get<FieldInfo>(fieldKey, s), 5000);
  const shown = data.sites.map((s, i) => ({ s, i })).filter(({ i }) => i || !hideFirst);
  const extent = useMemo(
    () =>
      Math.max(
        60,
        ...data.sites.flatMap((s) => s.tiles.map((p) => Math.hypot(Math.max(Math.abs(p.x), Math.abs(p.x + CELL)), Math.max(Math.abs(p.y), Math.abs(p.y + CELL))))),
      ),
    [data],
  );
  // A weak cell sent here by the matrix: the busiest cell near it is opened.
  useEffect(() => {
    if (!aim) return;
    const rad = (aim.bearing * Math.PI) / 180,
      [x, y] = [aim.km * Math.sin(rad), aim.km * Math.cos(rad)];
    choose({ x: Math.floor(x / CELL) * CELL, y: Math.floor(y / CELL) * CELL });
    setAim(null);
  }, [aim]);
  const layers = useMemo((): Layers => {
    const single = shown.length === 1;
    const top = shown.map(({ s }) => Math.max(1, ...s.tiles.map((v) => v.n)));
    const out: Layers = { ...nothing, squares: [], areas: [], dots: [], cell };
    shown.forEach(({ s, i }, k) => {
      const color = palette[i]!;
      if (s.center) out.stations = [...out.stations, { at: s.center as Spot, color, name: names[i]! }];
      if (layer === 8 && s.center) {
        const ring: Spot[] = s.sectors.flatMap((m, j): Spot[] =>
          m.p95 === null
            ? [s.center as Spot]
            : Array.from({ length: 5 }, (_, q): Spot => {
                const a = ((sectorStart(j, data.step) + (q * data.step) / 4) * Math.PI) / 180;
                return [s.center![0]! + m.p95! * Math.sin(a), s.center![1]! + m.p95! * Math.cos(a)];
              }),
        );
        out.areas.push({ color, ring });
      }
      if (layer >= 7) return;
      for (const p of s.tiles) {
        if ((layer === 3 && p.shared) || (layer === 4 && !p.shared)) continue;
        const share = Math.log(1 + p.n) / Math.log(1 + top[k]!);
        let fill = color,
          alpha = 0.25 + 0.75 * share;
        if (layer === 0 && single) {
          fill = heatAt(paint, share);
          alpha = 1;
        } else if (layer === 1 || layer === 6) {
          if (p.alt === null) continue;
          fill = altitudeColor(p.alt);
          alpha = 0.9;
        } else if (layer === 2) {
          if (p.rssi === null) continue;
          fill = heatAt(paint, (p.rssi + 38) / 34);
          alpha = 1;
        } else if (layer === 5) alpha = 0.22;
        out.squares.push({
          x: p.x,
          y: p.y,
          color: fill,
          opacity: alpha * opacity,
          lift: layer === 6 ? Math.max(0, p.alt ?? 0) / 420 : 0,
          title: names[i] + " · " + n(p.n) + " · " + n(p.rssi, 1) + " dBFS · " + n(p.alt) + " ft",
        });
      }
    });
    if (layer === 7)
      for (const [k, v] of Object.entries(data.sites[0]!.cells)) {
        const rate = v.ref.rate;
        if (rate === null) continue;
        const a = (sectorMiddle(Math.floor(+k / 12), data.step) * Math.PI) / 180,
          d = 50 * (+k % 12) + 25;
        out.dots.push({ at: [d * Math.sin(a), d * Math.cos(a)], color: rate < 60 ? paint.poor : rate < 85 ? paint.fair : paint.good, title: n(rate, 1) + "%" });
      }
    if (layer === 5)
      out.dots = data.handovers.map((h) => ({
        at: [h.x, h.y] as Spot,
        color: paint.mark,
        title: time(h.t) + " · " + names[h.from] + " → " + names[h.to],
      }));
    return out;
  }, [data, layer, opacity, palette, hideFirst, cell, paint, names.join("|")]);
  const loc = field.data?.loc;
  const planes = useMemo(
    () =>
      layer !== 9 || !loc
        ? []
        : field.data!.live.map((p) => {
            const { km, bearing } = distanceBearing(loc, p),
              a = (bearing * Math.PI) / 180;
            return { key: p.key, at: [km * Math.sin(a), km * Math.cos(a)] as Spot, heading: p.heading, ft: p.ft, ground: p.type === "ground", label: p.ft === null ? "—" : n(p.ft) + " ft" };
          }),
    [field.data, layer],
  );
  const all = useMemo(() => ({ ...layers, planes, chosen: flight }), [layers, planes, flight]);
  const here = cell && shown.map(({ s, i }) => ({ i, tile: s.tiles.find((p) => p.x === cell.x && p.y === cell.y) })).filter((v) => v.tile);
  const title = layerNames(t)[layer]!;
  const close = (
    <button className="icon" aria-label={t("Close", "إغلاق", "Fermer")} onClick={() => choose(null)}>
      <X />
    </button>
  );
  return (
    <Stage
      title={title}
      sub={t("Recorded positions only · north up", "مواضع مسجّلة فقط · الشمال للأعلى", "Positions enregistrées · nord en haut")}
      layers={all}
      extent={extent}
      raised={layer === 6}
      onSpot={([x, y]) => {
        pickFlight("");
        const spot = { x: Math.floor(x / CELL) * CELL, y: Math.floor(y / CELL) * CELL };
        choose(shown.some(({ s }) => s.tiles.some((p) => p.x === spot.x && p.y === spot.y)) ? spot : null);
      }}
      onPlane={pickFlight}
      card={
        cell && (
          <div className="stageCard" role="status">
            {close}
            <strong>
              {named(bearingOf(cell.x + 5, cell.y + 5), dirs)}, {dist(Math.hypot(cell.x + 5, cell.y + 5))}
            </strong>
            {!here?.length && <span>{t("No positions in this cell.", "لا توجد مواضع في هذه الخلية.", "Aucune position dans cette maille.")}</span>}
            {here?.map(({ i, tile }) => (
              <div key={i} style={{ display: "grid", gap: 4 }}>
                {data.sites.length > 1 && <b style={{ color: palette[i] }}>{names[i]}</b>}
                {(
                  [
                    [t("Positions", "المواضع", "Positions"), n(tile!.n)],
                    [t("Lowest altitude", "أدنى ارتفاع", "Altitude minimale"), n(tile!.low) + " ft"],
                    [t("Average signal", "متوسط الإشارة", "Signal moyen"), n(tile!.rssi, 1) + " dBFS"],
                  ] as const
                ).map(([k, v]) => (
                  <span key={k} style={{ display: "flex", justifyContent: "space-between" }}>
                    {k}
                    <bdi>{v}</bdi>
                  </span>
                ))}
              </div>
            ))}
          </div>
        )
      }
      note={
        layer === 7 && !data.pairedSeconds
          ? t("Choose an independent reference in More options to see this layer.", "اختر مرجعًا مستقلًا من خيارات إضافية لعرض هذه الطبقة.", "Choisissez une référence dans Plus d’options.")
          : layer === 9 && quiet
            ? t("Aircraft are hidden by your settings.", "الطائرات مخفية حسب إعداداتك.", "Avions masqués par vos réglages.")
            : layer <= 6 && layers.squares.length > 0
              ? t("Click a cell for its details.", "انقر خلية لعرض تفاصيلها.", "Cliquez une maille pour ses détails.")
              : undefined
      }
      foot={
        <div className="scaleBar">
          {layer === 0 && shown.length === 1 && <HeatKey label={t("Positions per cell", "مواضع لكل خلية", "Positions par maille")} from="1" to={n(Math.max(1, ...shown[0]!.s.tiles.map((v) => v.n)))} />}
          {layer === 2 && <HeatKey from="−38" to="−4 dBFS" />}
          {(layer === 1 || layer === 6 || layer === 9) && <AltitudeKey />}
          {layer === 7 && <NameKey items={[{ name: "≥ 85%", color: paint.good }, { name: "60–85%", color: paint.fair }, { name: "< 60%", color: paint.poor }]} />}
          {layer !== 9 && (shown.length > 1 || layer > 2) && <NameKey items={shown.map(({ i }) => ({ name: names[i]!, color: palette[i]! }))} />}
        </div>
      }
    />
  );
}
