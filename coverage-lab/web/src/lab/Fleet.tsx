import { useState, type FormEvent } from "react";
import { RadioTower, Plane, Bell, Activity, ArrowUpRight, Settings2, Check, Plus, FileDown } from "lucide-react";
import { alarm, Empty, get, More, Section, Seg, useLab, useResource, useSaved, titles, type Translate } from "./shared.tsx";
import { RadarPlot, Trend } from "./Charts.tsx";
import type { Overview, LabRecord } from "../../../src/fleet/api.ts";
import type { Profile } from "../../../src/fleet/tracks.ts";
import type { Policy } from "../../../src/fleet/policy.ts";
import type { Finding } from "../../../src/server/monitor.ts";
import { ExperimentResult } from "./Lab.tsx";
export function dateInput(t: number) {
  const d = new Date(t * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export const epoch = (v: string) => new Date(v).valueOf() / 1000;
export function useStation() {
  const { overview, station } = useLab();
  return overview?.sites.find((s) => s.id === station.id);
}
export function status(t: Translate, s?: Overview) {
  return !s
    ? t("Unavailable", "غير متاح", "Indisponible")
    : s.state === "fresh"
      ? s.empty
        ? t("Fresh · no aircraft", "حديث · لا طائرات", "À jour · aucun avion")
        : t("Fresh", "حديث", "À jour")
      : s.state === "paused"
        ? t("Paused", "متوقف", "En pause")
        : s.state === "stale"
          ? t("Stale", "بيانات قديمة", "Obsolète")
          : t("Offline", "غير متصل", "Hors ligne");
}
/** Every reading behind the verdict, for those who want the numbers. */
export function FleetDetails() {
  const { t, n, dist, overview, list, station, selectStation, go, live, offline, mask } = useLab();
  const sites = overview?.sites ?? [],
    here = useStation();
  const [order, reorder] = useSaved<string[]>(
    "cards",
    ["online", "air", "speed", "alarm"],
    (v) => Array.isArray(v) && v.every((k) => ["online", "air", "speed", "alarm"].includes(k)),
  );
  const [editing, edit] = useState(false);
  const good = sites.filter((s) => s.state === "fresh");
  const sum = (values: (number | null)[]) =>
    values.length && values.every((v) => v !== null) ? values.reduce<number>((a, x) => a + (x ?? 0), 0) : null;
  const cards = [
    {
      k: "online",
      title: t("Fresh feeds", "مصادر حديثة", "Flux à jour"),
      v: overview ? good.length + " / " + list.stations.length : "—",
      icon: RadioTower,
      hint: t("Latest source time within 20 s", "آخر وقت للمصدر خلال 20 ث", "Source de moins de 20 s"),
    },
    {
      k: "air",
      title: t("Aircraft in view", "الطائرات المرصودة", "Avions visibles"),
      v: n(sum(good.map((s) => s.aircraft))),
      icon: Plane,
      hint: t(
        "Sum across fresh feeds · may overlap",
        "مجموع المصادر الحديثة مع احتمال التكرار",
        "Somme des flux à jour · doublons possibles",
      ),
    },
    {
      k: "speed",
      title: t("Messages / s", "رسائل في الثانية", "Messages / s"),
      v: n(sum(good.map((s) => s.rate)), 1),
      icon: Activity,
      hint: t(
        "Valid messages in the last minute ÷ 60",
        "الرسائل الصالحة لآخر دقيقة ÷ 60",
        "Messages valides de la dernière minute ÷ 60",
      ),
    },
    {
      k: "alarm",
      title: t("Active alerts", "تنبيهات نشطة", "Alertes actives"),
      v: n(sum(sites.map((s) => s.active))),
      icon: Bell,
      hint: t("Open incidents across the fleet", "الحوادث المفتوحة لكل المحطات", "Incidents ouverts du parc"),
    },
  ];
  const duration = (s?: number | null) =>
    s == null ? "—" : Math.floor(s / 86400) + "d " + Math.floor((s % 86400) / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
  const detail = (s?: Overview) => [
    [t("Today", "اليوم", "Aujourd’hui"), n(s?.today)],
    [t("Source age", "عمر الملف", "Âge du fichier"), n(s?.sourceAge, 1) + " s"],
    [t("Last good read", "آخر قراءة سليمة", "Dernière lecture"), n(s?.age, 1) + " s"],
    [t("Receiver uptime", "مدة تشغيل المستقبِل", "Durée de marche"), duration(s?.uptime)],
    ["RSSI", n(s?.metric?.rssi, 1) + " dBFS"],
    ["P50 / P95", dist(s?.metric?.p50) + " / " + dist(s?.metric?.p95)],
    [t("Max range", "أبعد مدى", "Portée max."), dist(s?.metric?.max)],
    ["Gain", n(s?.gain, 1) + " dB"],
    [t("Transfer", "نقل البيانات", "Transfert"), s?.transfer != null ? n(s.transfer / 1024, 1) + " KiB/s" : "—"],
    [
      t("Storage", "التخزين", "Stockage"),
      s ? n(list.stations.find((a) => a.id === s.id)!.feeds[0]!.diskBytes / 1048576, 1) + " MiB" : "—",
    ],
    [t("Tracks · 24 h", "مسارات · 24 س", "Pistes · 24 h"), s?.disk.bytes ? n(s.disk.bytes / 1048576, 1) + " MiB" : "—"],
    [t("Track samples", "عينات المسارات", "Points"), n(s?.disk.points)],
  ];
  return (
    <details className="aboutNumbers">
      <summary>{t("All readings", "كل القراءات", "Toutes les mesures")}</summary>
      <div className="fleetView">
      <div className="fleetTools">
        <div className="inline">
          <i className="greenDot" />
          {t("Local recorder", "المسجّل المحلي", "Enregistreur local")} ·{" "}
          {list.saving?.stopped
            ? t("Storage stopped", "تعذّر الحفظ", "Stockage arrêté")
            : list.saving
              ? n(list.saving.freeBytes / 1073741824, 1) + " GB " + t("free", "متاح", "libres")
              : "—"}
        </div>
        <button className="link" onClick={() => edit(!editing)}>
          <Settings2 size={16} />
          {t("Customize", "تخصيص", "Personnaliser")}
        </button>
      </div>
      {editing && (
        <div className="inline wrap">
          {cards.map((c) => (
            <label className="pillFilter" key={c.k}>
              <input
                type="checkbox"
                checked={order.includes(c.k)}
                onChange={() => reorder(order.includes(c.k) ? order.filter((k) => k !== c.k) : [...order, c.k])}
              />
              {c.title}
            </label>
          ))}
          <small>
            {t(
              "Recheck a card to move it to the end.",
              "أعد اختيار البطاقة لنقلها للنهاية.",
              "Recochez une carte pour la placer à la fin.",
            )}
          </small>
        </div>
      )}
      <div className="fleetKpis">
        {order.map((k) => {
          const c = cards.find((x) => x.k === k)!;
          return (
            <article className="panel" key={k} title={c.hint}>
              <div>
                <c.icon size={18} />
                {c.title}
              </div>
              <strong dir="ltr">{c.v}</strong>
              <small>{c.hint}</small>
            </article>
          );
        })}
      </div>
      <Section
        title={t("Station activity", "نشاط المحطات", "Activité des stations")}
        sub={t(
          "Position updates per second · last 10 min",
          "تحديثات المواقع بالثانية · آخر 10 دقائق",
          "Mises à jour par seconde · 10 min",
        )}
        action={
          <button className="secondary" onClick={() => go("stations")}>
            <Plus />
            {t("Manage", "إدارة", "Gérer")}
          </button>
        }
      >
        <div className="tableWrap">
          <table className="stationTable">
            <thead>
              <tr>
                {[
                  t("Station", "المحطة", "Station"),
                  t("Source", "المصدر", "Source"),
                  t("Saving", "التسجيل", "Stockage"),
                  t("Aircraft", "الطائرات", "Avions"),
                  "Msg/s",
                  "P95",
                  t("Trend", "الاتجاه", "Tendance"),
                  t("Alerts", "التنبيهات", "Alertes"),
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.stations.map((a) => {
                const s = sites.find((f) => a.id === f.id);
                return (
                  <tr key={a.id} className={a.id === station.id ? "picked" : ""}>
                    <td>
                      <button className="link" onClick={() => selectStation(a.id)}>
                        {a.name}
                      </button>
                      <small>{a.demo ? "DEMO" : s?.prefs.connection || a.feeds[0]?.software}</small>
                    </td>
                    <td>
                      <span className={"state " + (s?.state === "fresh" ? "ok" : "warn")}>
                        <i />
                        {status(t, s)}
                      </span>
                    </td>
                    <td>{s?.saving && !list.saving?.stopped ? <Check size={18} color="var(--accent)" /> : "—"}</td>
                    <td>{n(s?.aircraft)}</td>
                    <td>{n(s?.rate, 1)}</td>
                    <td>{dist(s?.metric?.p95)}</td>
                    <td>
                      <div className="spark">{s && s.state === "fresh" ? <Trend values={s.spark} /> : "—"}</div>
                    </td>
                    <td>{n(s?.active)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {list.stations.length > 1 &&
          list.stations.map((a) => (
            <details key={a.id}>
              <summary>{a.name}</summary>
              <div className="specs">
                {detail(sites.find((f) => f.id === a.id)).map(([k, v]) => (
                  <div key={k}>
                    {k}
                    <bdi>{v}</bdi>
                  </div>
                ))}
              </div>
            </details>
          ))}
      </Section>
      <div className="fleetSplit">
        <Section
          title={station.name}
          cls="plotPanel"
          sub={t("Measured coverage · 10 min", "تغطية مرصودة · 10 د", "Couverture mesurée · 10 min")}
          action={
            <button className="link" onClick={() => go("live")}>
              {titles(t).live}
              <ArrowUpRight size={17} />
            </button>
          }
        >
          {here?.state === "fresh" && live && !offline ? (
            <RadarPlot data={live.window} planes={mask ? [] : live.aircraft} />
          ) : (
            <Empty>{status(t, here)}</Empty>
          )}
        </Section>
        <Section
          title={t("Receiver snapshot", "مؤشرات المستقبِل", "Aperçu du récepteur")}
          sub={t(
            "Range and RSSI · 10 min · P95 covers 95% of fixes",
            "المدى والإشارة · 10 د · 95٪ من المواضع ضمن P95",
            "Portée et RSSI · 10 min · P95 inclut 95 % des positions",
          )}
          action={<More page="equipment" />}
        >
          <div className="specs">
            {detail(here).map(([k, v]) => (
              <div key={k}>
                {k}
                <bdi>{v}</bdi>
              </div>
            ))}
          </div>
          <div className="actions inline wrap">
            <More page="signal" />
            <More page="diagnostics" />
            <More page="map" />
          </div>
        </Section>
      </div>
      </div>
    </details>
  );
}
export function useWrite() {
  const { station, t, refresh } = useLab();
  const [msg, set] = useState(""),
    [busy, toggle] = useState(false);
  async function save(path: string, body: unknown, done?: (data: { id: number }) => void, id = station.id) {
    toggle(true);
    set("");
    try {
      const r = await fetch("/api/fleet/" + path + "?id=" + id, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      done?.(await r.json());
      refresh();
      set(t("Saved locally", "حُفظ محليًا", "Enregistré localement"));
    } catch {
      set(
        t(
          "Could not save. Check dates, fields or permissions.",
          "تعذّر الحفظ. تحقق من التواريخ والحقول والصلاحيات.",
          "Échec. Vérifiez les dates, les champs et les droits.",
        ),
      );
    } finally {
      toggle(false);
    }
  }
  return { save, busy, info: <span role="status">{msg}</span> };
}
export function Equipment() {
  const s = useStation();
  const { list, mask, t } = useLab();
  return (
    <>
      {!s ? (
        <Empty />
      ) : mask ? (
        <Empty>{t("Equipment details are hidden.", "تفاصيل المحطة مخفية.", "Détails masqués.")}</Empty>
      ) : (
        <ProfileForm values={s.prefs} version={s.version ?? ""} />
      )}
      {!mask && !list.locked && <RecordForm experiment={false} />}
      <Records experiment={false} />
    </>
  );
}
function ProfileForm({ values, version }: { values: Profile; version: string }) {
  const { t, list, station } = useLab(),
    { save, busy, info } = useWrite();
  const fields: Record<keyof Profile, string> = {
    device: t("Device", "الجهاز", "Récepteur"),
    connection: t("Connection", "الاتصال", "Connexion"),
    antenna: t("Antenna", "الهوائي", "Antenne"),
    height: t("Height above ground · m", "الارتفاع عن الأرض · م", "Hauteur au sol · m"),
    cable: t("Cable type", "نوع الكابل", "Câble"),
    length: t("Cable length · m", "طول الكابل · م", "Longueur · m"),
    mode: t("Gain mode", "وضع الكسب", "Mode de gain"),
    gain: t("Gain setting", "إعداد الكسب", "Réglage du gain"),
    lat: t("Latitude", "خط العرض", "Latitude"),
    lon: t("Longitude", "خط الطول", "Longitude"),
    firmware: t("Firmware", "البرنامج الثابت", "Micrologiciel"),
    notes: t("Notes", "ملاحظات", "Notes"),
  };
  return (
    <Section
      title={station.name}
      sub={t(
        "Local equipment record · the gain mode is user-declared and applies to future samples.",
        "سجل محلي · وضع الكسب يدخله المستخدم ويطبّق على العينات اللاحقة.",
        "Fiche locale · le mode de gain déclaré ne concerne que les mesures futures.",
      )}
    >
      <form
        className="fleetForm"
        onSubmit={(e) => {
          e.preventDefault();
          void save("profile", Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {(Object.keys(fields) as (keyof Profile)[]).map((k) => (
          <label key={k}>
            {fields[k]}
            {k === "mode" ? (
              <select name={k} defaultValue={values.mode}>
                <option value="unknown">{t("Unknown", "غير معروف", "Inconnu")}</option>
                <option value="auto">Auto</option>
                <option value="fixed">Fixed</option>
              </select>
            ) : (
              <input
                maxLength={k === "notes" ? 2000 : 100}
                name={k}
                defaultValue={values[k]}
                placeholder={k === "device" ? "WB200 / BYOD" : k === "connection" ? "LAN / Tailscale IP / MagicDNS" : ""}
              />
            )}
          </label>
        ))}
        <div className="full inline wrap">
          <button className="primary" disabled={list.locked || busy}>
            {t("Save profile", "حفظ الملف", "Enregistrer")}
          </button>
          {info}
          <small>
            {t("Decoder", "برنامج الاستقبال", "Décodeur")} · {version || "—"}
          </small>
        </div>
      </form>
    </Section>
  );
}

function workTypes(t: Translate) {
  return {
    antenna: t("Antenna", "الهوائي", "Antenne"),
    height: t("Antenna height", "ارتفاع الهوائي", "Hauteur"),
    location: t("Location", "الموقع", "Emplacement"),
    cable: t("Cable", "الكابل", "Câble"),
    filter: t("Filter", "المرشّح", "Filtre"),
    lna: "LNA",
    gain: "Gain",
    sdr: t("Receiver", "المستقبِل", "Récepteur"),
    firmware: t("Firmware", "البرنامج الثابت", "Micrologiciel"),
    other: t("Other", "غير ذلك", "Autre"),
  };
}
async function picture(file: File) {
  if (!file.size) return "";
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12000000) throw Error();
  const b = await createImageBitmap(file);
  const c = document.createElement("canvas"),
    ratio = Math.min(1, 960 / Math.max(b.width, b.height));
  c.width = b.width * ratio;
  c.height = b.height * ratio;
  c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c.toDataURL("image/png");
}
function RecordForm({ experiment }: { experiment: boolean }) {
  const { station, list, t } = useLab(),
    { busy, save, info } = useWrite();
  const [error, fail] = useState(false);
  const now = Date.now() / 1000;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      body = new FormData(form);
    fail(false);
    try {
      const photo = await picture(body.get("photo") as File),
        start = epoch(String(body.get("t")));
      await save(
        "records",
        {
          ...Object.fromEntries(body),
          photo,
          t: start,
          stop: experiment ? epoch(String(body.get("stop"))) : start,
          category: experiment ? "experiment" : "maintenance",
        },
        () => {
          form.reset();
          window.dispatchEvent(new Event("labSaved"));
        },
      );
    } catch {
      fail(true);
    }
  }
  return (
    <Section
      title={
        experiment
          ? t("New A/B experiment", "تجربة جديدة", "Nouvel essai A/B")
          : t("Log maintenance", "تسجيل صيانة", "Noter une intervention")
      }
      sub={t(
        "Times on this device · a marker is added to the timeline.",
        "بتوقيت هذا الجهاز · تُضاف علامة للسجل الزمني.",
        "Heure de l’appareil · un repère sera ajouté.",
      )}
    >
      <form className="fleetForm" onSubmit={submit}>
        <label>
          {t("Title", "العنوان", "Titre")}
          <input required name="title" maxLength={110} />
        </label>
        <label>
          {t("Change", "التعديل", "Modification")}
          <select name="kind">
            {Object.entries(workTypes(t)).map(([key, v]) => (
              <option key={key} value={key}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Start / change time", "البداية ووقت التغيير", "Début / modification")}
          <input type="datetime-local" name="t" defaultValue={dateInput(now - (experiment ? 900 : 0))} required />
        </label>
        {experiment && (
          <>
            <label>
              {t("End", "النهاية", "Fin")}
              <input name="stop" type="datetime-local" defaultValue={dateInput(now)} required />
            </label>
            <label>
              {t("B · comparison", "B · المقارنة", "B · comparaison")}
              <select name="second">
                <option value="">
                  {t(
                    "Same station · previous equal period",
                    "المحطة نفسها · فترة سابقة مساوية",
                    "Même station · période précédente égale",
                  )}
                </option>
                {list.stations
                  .filter((a) => a.id !== station.id)
                  .map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {t("Independent reference", "مرجع مستقل", "Référence indépendante")}
              <select name="reference">
                <option value="">—</option>
                {list.stations
                  .filter((a) => a.id !== station.id)
                  .map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        {["before", "after"].map((k, i) => (
          <label key={k}>
            {i
              ? t("B · new setup", "B · الإعداد الجديد", "B · après")
              : t("A · original setup", "A · الإعداد السابق", "A · avant")}
            <input name={k} required={experiment} maxLength={1800} />
          </label>
        ))}
        <label>
          {t("Notes", "الملاحظات", "Notes")}
          <textarea name="notes" maxLength={2000} />
        </label>
        <label>
          {t("Photo · 12 MB max", "صورة · 12 ميجابايت كحد أقصى", "Photo · 12 Mo max")}
          <input type="file" name="photo" accept="image/png,image/jpeg,image/webp" />
        </label>
        <div className="full inline">
          <button className="primary" disabled={busy}>
            {t("Save", "حفظ", "Enregistrer")}
          </button>
          {info}
          {error && t("Check the image", "تحقق من الصورة", "Vérifiez l’image")}
        </div>
      </form>
    </Section>
  );
}
function Records({ experiment }: { experiment: boolean }) {
  const { station, t, mask, go, time, markers } = useLab();
  const path = "/api/fleet/records?id=" + station.id + (mask ? "&mask=1" : "");
  const rows = useResource(path, (s) => get<LabRecord[]>(path, s), 12000);
  useEffect(() => {
    window.addEventListener("labSaved", rows.reload);
    return () => window.removeEventListener("labSaved", rows.reload);
  });
  const [chosen, choose] = useState(0);
  const items = rows.data?.filter((r) => !experiment || r.category === "experiment") ?? [];
  const row = items.find((r) => r.id === chosen) ?? items[0];
  return (
    <>
      <Section
        title={
          experiment
            ? t("Saved experiments", "التجارب المحفوظة", "Essais enregistrés")
            : t("Service history", "سجلّ الصيانة", "Historique d’entretien")
        }
        action={<More page="markers" />}
      >
        {!items.length && (
          <p className="hint">
            {t(
              "No entries yet. Automatic receiver events are in Markers.",
              "لا توجد إدخالات. توجد أحداث المستقبِل التلقائية في علامات التعديل.",
              "Aucune entrée. Consultez les repères pour les événements automatiques.",
            )}
          </p>
        )}
        {items.map((x) => (
          <div key={x.id} className="recordLine">
            <button className="link" onClick={() => choose(x.id)}>
              {x.detail.title || "#" + x.id} · {time(x.t, "both")}
            </button>
            <button className="secondary" onClick={() => go("compare", x.marker)}>
              {t("Compare", "قارن", "Comparer")}
            </button>
          </div>
        ))}
        {row && !mask && (
          <div className="entryBody">
            <b>{row.detail.title}</b>
            <p dir="auto">
              {row.detail.before} → {row.detail.after}
            </p>
            <p dir="auto">{row.detail.notes}</p>
            {!!row.photo && (
              <img alt={t("Attachment", "المرفق", "Photo")} src={"/api/fleet/photo?id=" + station.id + "&event=" + row.id} />
            )}
          </div>
        )}
        {!experiment && (
          <details>
            <summary>{t("Receiver events", "أحداث المستقبِل", "Événements du récepteur")}</summary>
            {markers
              .filter((m) => m.source === "auto")
              .slice(0, 45)
              .map((m) => (
                <div key={m.id} className="kv">
                  {m.label}
                  <bdi>{time(m.time, "both")}</bdi>
                </div>
              ))}
          </details>
        )}
      </Section>
      {experiment && row && !mask && <ExperimentResult key={row.id} event={row} />}
    </>
  );
}
import { useEffect } from "react";
export function Experiments() {
  const { list } = useLab();
  return (
    <>
      {!list.locked && <RecordForm experiment />}
      <Records experiment />
    </>
  );
}
const options = [
  "paused",
  "feed",
  "stale",
  "save",
  "weak",
  "direction",
  "messages",
  "range",
  "rssi",
  "gain",
  "overload",
  "continuity",
  "disk",
  "remote",
  "tracks",
] as const;
export function AlertSetup() {
  const s = useStation(),
    { mask } = useLab();
  return s && !mask ? <PolicyForm site={s} /> : null;
}
/** Three levels for everyone. The exact numbers stay available below them. */
const levels = [
  { key: "quiet", sensitivity: 0.8, hold: 300 },
  { key: "balanced", sensitivity: 1, hold: 0 },
  { key: "sensitive", sensitivity: 1.2, hold: 0 },
];
function PolicyForm({ site }: { site: Overview }) {
  const { overview, t, dirs, list, station } = useLab(),
    [p, set] = useState(site.policy);
  const { save, busy, info } = useWrite();
  const toggle = (field: "enabled" | "channels", k: string) =>
    set({ ...p, [field]: p[field].includes(k) ? p[field].filter((x) => x !== k) : [...p[field], k] });
  const level = levels.find((l) => l.sensitivity === p.sensitivity && l.hold === p.hold)?.key ?? "";
  const pick = (key: string) => {
    const { sensitivity, hold } = levels.find((l) => l.key === key)!,
      next = { ...p, sensitivity, hold };
    set(next);
    void save("policy", next);
  };
  return (
    <Section
      title={t("Alert settings", "إعدادات التنبيه", "Réglages des alertes") + (list.stations.length > 1 ? " · " + station.name : "")}
      sub={t(
        "Quiet waits five minutes and ignores small changes. Sensitive reports smaller ones.",
        "الهادئ ينتظر خمس دقائق ويتجاهل التغيّرات الصغيرة. الحساس ينبّه على الأصغر.",
        "Calme attend cinq minutes et ignore les petits écarts. Sensible signale les plus petits.",
      )}
      action={
        <Seg
          label={t("Alert settings", "إعدادات التنبيه", "Réglages des alertes")}
          value={level}
          onChange={(k) => {
            if (!list.locked && !busy) pick(k);
          }}
          items={[
            ["quiet", t("Quiet", "هادئ", "Calme")],
            ["balanced", t("Balanced", "متوازن", "Équilibré")],
            ["sensitive", t("Sensitive", "حساس", "Sensible")],
          ]}
        />
      }
    >
      <details>
      <summary>{t("Choose kinds, quiet hours, channels and reports", "اختيار الأنواع وساعات الصمت والقنوات والتقارير", "Types, heures calmes, canaux et rapports")}</summary>
      <div className="checks">
        {options.map((kind) => (
          <label key={kind}>
            <input type="checkbox" checked={p.enabled.includes(kind)} onChange={() => toggle("enabled", kind)} />
            {kind === "direction"
              ? t("Sector loss", "تراجع قطاع", "Perte sectorielle")
              : alarm({ kind, start: 0, end: null }, t, dirs)}
          </label>
        ))}
      </div>
      <div className="fleetForm">
        <label>
          {t("Sensitivity", "الحساسية", "Sensibilité")}
          <select value={p.sensitivity} onChange={(e) => set({ ...p, sensitivity: +e.target.value })}>
            {[0.8, 1, 1.2].map((v) => (
              <option value={v} key={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Extra delay", "مهلة إضافية", "Délai ajouté")}
          <select value={p.hold} onChange={(e) => set({ ...p, hold: +e.target.value })}>
            {[0, 20, 60, 120, 300, 600].map((v) => (
              <option key={v} value={v}>
                {v} s
              </option>
            ))}
          </select>
        </label>
        {(["quietFrom", "quietTo"] as const).map((k, i) => (
          <label key={k}>
            {i ? t("Quiet until", "صامت حتى", "Silence jusqu’à") : t("Quiet from", "بداية الصمت", "Silence dès")}
            <input type="time" value={p[k]} onChange={(e) => set({ ...p, [k]: e.target.value })} />
          </label>
        ))}
        <label>
          {t("Automatic reports", "التقارير التلقائية", "Rapports automatiques")}
          <select value={p.schedule} onChange={(e) => set({ ...p, schedule: e.target.value })}>
            {["off", "daily", "weekly", "monthly"].map((v, i) => (
              <option key={v} value={v}>
                {
                  [
                    t("Off", "متوقف", "Arrêt"),
                    t("Daily", "يومي", "Quotidien"),
                    t("Weekly", "أسبوعي", "Hebdomadaire"),
                    t("Monthly", "شهري", "Mensuel"),
                  ][i]
                }
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Hour · 0 to 23", "الساعة · 0 إلى 23", "Heure · 0 à 23")}
          <input type="number" min={0} max={23} value={p.hour} onChange={(e) => set({ ...p, hour: +e.target.value })} />
        </label>
      </div>
      <div className="checks">
        {Object.entries(overview!.channels).map(([k, v]) => (
          <label key={k}>
            <input
              type="checkbox"
              disabled={!v && !p.channels.includes(k)}
              checked={p.channels.includes(k)}
              onChange={() => toggle("channels", k)}
            />
            {k}
            {!v ? " · " + t("Not configured", "غير مهيأ", "Non configuré") : ""}
          </label>
        ))}
      </div>
      {site.errors.length > 0 && (
        <p className="notice">
          {t("Delivery failed", "فشل الإرسال", "Échec d’envoi")} · {site.errors.join(", ")}
        </p>
      )}
      <div className="inline">
        <button className="primary" disabled={list.locked || busy} onClick={() => void save("policy", p)}>
          {t("Save rules", "حفظ القواعد", "Enregistrer")}
        </button>
      </div>
      </details>
      {info}
    </Section>
  );
}
export function Diagnostics() {
  const { station, t, n, time, dirs } = useLab(),
    s = useStation();
  if (!s) return <Empty />;
  function advice(k: Finding["kind"]) {
    if (["feed", "remote", "paused", "gap", "stale"].includes(k))
      return t(
        "Check file timestamps and both clocks. Test LAN or Tailscale from this computer. Local loss does not establish a Wingbits outage.",
        "افحص وقت الملف وساعة الجهازين ثم اختبر الشبكة من المسجّل. تعذّر الوصول محليًا لا يثبت انقطاع الإرسال إلى Wingbits.",
        "Vérifiez les horloges et le réseau depuis cet appareil. Une perte locale ne prouve pas une panne Wingbits.",
      );
    if (["save", "tracks", "disk"].includes(k))
      return t(
        "Check free space, permissions and backups. Confirm the next block was written.",
        "تحقق من مساحة القرص والصلاحيات والنسخ الاحتياطي ثم راقب حفظ الفترة التالية.",
        "Contrôlez l’espace, les droits, les sauvegardes et le prochain bloc.",
      );
    if (k === "gain" || k === "overload")
      return t(
        "Automatic gain or strong nearby signals may explain this. Compare a controlled gain trial for near and far tracks.",
        "قد يفسّر الكسب التلقائي أو الإرسال القريب هذا التغيّر. قارن تجربة مضبوطة للطائرات القريبة والبعيدة.",
        "Gain automatique ou signaux proches possibles. Comparez un essai près et loin.",
      );
    if (k === "direction" || k === "range")
      return t(
        "Routes or obstructions may have changed. Check the same altitude and time, then terrain and a reference receiver.",
        "قد تتغيّر المسارات أو العوائق. قارن الارتفاع والوقت نفسيهما ثم التضاريس ومرجعًا مستقلًا.",
        "Trafic ou obstacles possibles. Comparez heure, altitude, relief et référence.",
      );
    return t(
      "Traffic, interference, antenna or coax loss are possible. Compare noise and matched traffic before testing one component at a time.",
      "قد تتغير الحركة أو التداخل أو فواقد الهوائي والكابل. قارن الضجيج وحركة متقاربة ثم اختبر مكوّنًا واحدًا كل مرة.",
      "Trafic, brouillage, antenne ou câble possibles. Comparez bruit et trafic similaire, puis un seul élément à la fois.",
    );
  }
  return (
    <>
      <Section
        title={station.name}
        sub={t(
          "Local rules · observed symptoms with hypotheses to test",
          "قواعد محلية · مؤشرات مرصودة وأسباب محتملة للتحقق",
          "Règles locales · observations et hypothèses à vérifier",
        )}
        action={<More page="experiments" />}
      >
        <div className="specs">
          {[
            ["RSSI", n(s.metric?.rssi, 1) + " dBFS"],
            ["SNR ≈", n(s.snr, 1) + " dB"],
            [t("Strong", "إشارات قوية", "Forts"), n(s.strong, 2) + " %"],
            [t("Continuity", "الاستمرارية", "Continuité"), n(s.metric?.continuity, 1) + " %"],
          ].map(([k, v]) => (
            <div key={k}>
              {k}
              <bdi>{v}</bdi>
            </div>
          ))}
        </div>
      </Section>
      {!s.events.length && (
        <Section title={t("No incident recorded", "لم تُسجّل حوادث", "Aucun incident enregistré")}>
          <p>
            {t(
              "Collect more history before drawing conclusions about hardware.",
              "اجمع سجلًا أطول قبل الحكم على سلامة المعدات.",
              "Accumulez plus de données avant de conclure.",
            )}
          </p>
          <More page="signal" />
        </Section>
      )}
      {s.events.slice(0, 20).map((e, i) => (
        <Section
          key={i}
          title={alarm(e, t, dirs)}
          sub={time(e.start, "both") + " – " + (e.end ? time(e.end, "both") : t("Active", "نشط", "Actif"))}
          action={<More page="compare" />}
        >
          <strong>
            {e.baseline != null
              ? t(
                  "Statistical indication · moderate confidence",
                  "مؤشر إحصائي · ثقة متوسطة",
                  "Indice statistique · confiance modérée",
                )
              : t("Observed condition · cause unknown", "حالة مرصودة · السبب غير محسوم", "État observé · cause inconnue")}
          </strong>
          {e.baseline != null && (
            <bdi>
              {" "}
              · {n(e.baseline, 2)} → {n(e.current, 2)}
            </bdi>
          )}
          <p className="hint">{advice(e.kind)}</p>
        </Section>
      ))}
    </>
  );
}
