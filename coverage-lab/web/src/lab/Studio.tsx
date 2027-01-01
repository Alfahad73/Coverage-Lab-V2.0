import { setSharePreference } from "./privacy.ts";
import { useEffect, useState, useRef } from "react";
import {
  Radar,
  Activity,
  Box,
  SlidersHorizontal,
  GitCompareArrows,
  Flag,
  Bell,
  FileChartColumn,
  RadioTower,
  Settings2,
  Menu,
  X,
  Moon,
  Sun,
  Languages,
  ShieldCheck,
  ChevronDown,
  CloudOff,
  TriangleAlert,
  Clock3,
  Database,
  CheckCheck,
} from "lucide-react";
import * as api from "../api.ts";
import {
  alarm,
  Context,
  format,
  get,
  titles,
  translator,
  useResource,
  useSaved,
  type Page,
  type Language,
  type Go,
  type Data,
} from "./shared.tsx";
import type { Insights } from "../../../src/server/monitor.ts";
import type { Unit } from "../units.ts";
import { Overview, Timeline, Altitude } from "./Coverage.tsx";
import { Gain, Compare, Reports } from "./Insights.tsx";
import { Home } from "./Home.tsx";
import { Alerts } from "./Alerts.tsx";
import { Markers, Stations, Settings } from "./Manage.tsx";
import "./studio.css";
import "./layout.css";

import {
  LayoutDashboard,
  Compass,
  Grid3x3,
  Radio,
  FlaskConical,
  Network,
  Map as MapIcon,
  History,
  Mountain,
  Stethoscope,
  FileDown,
  Wrench,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  Equipment,
  Diagnostics,
  Experiments,
} from "./Fleet.tsx";
import { Lab } from "./Lab.tsx";
import { Terrain } from "./Terrain.tsx";
import "./fleet.css";
import { HardDrive, Globe2 } from "lucide-react";
import { Storage } from "./Storage.tsx";
import "./field.css";
import "./kit.css";
import { GeoPage } from "./GeoPage.tsx";
import { PageGuard } from "./PageGuard.tsx";
const nav = {
  fleet: LayoutDashboard,
  live: Radar,
  timeline: Activity,
  altitude: Box,
  map: MapIcon,
  atlas: Globe2,
  replay: History,
  direction: Compass,
  matrix: Grid3x3,
  signal: Radio,
  gain: SlidersHorizontal,
  compare: GitCompareArrows,
  overlap: Network,
  experiments: FlaskConical,
  terrain: Mountain,
  markers: Flag,
  alerts: Bell,
  diagnostics: Stethoscope,
  reports: FileChartColumn,
  exports: FileDown,
  equipment: Wrench,
  stations: RadioTower,
  storage: HardDrive,
  settings: Settings2,
};
const views = {
  fleet: Home,
  map: Lab,
  atlas: GeoPage,
  storage: Storage,
  replay: Lab,
  direction: Lab,
  matrix: Lab,
  signal: Lab,
  overlap: Lab,
  experiments: Experiments,
  terrain: Terrain,
  diagnostics: Diagnostics,
  exports: Lab,
  equipment: Equipment,
  live: Overview,
  timeline: Timeline,
  altitude: Altitude,
  gain: Gain,
  compare: Compare,
  markers: Markers,
  alerts: Alerts,
  reports: Reports,
  stations: Stations,
  settings: Settings,
};
function locationState() {
  const path = location.pathname.split("/")[1] || "fleet";
  return {
    page: Object.hasOwn(nav, path) ? (path as Page) : "live",
    markerId:
      Number(new URLSearchParams(location.search).get("marker")) || undefined,
  };
}
const isBool = (x: unknown) => typeof x === "boolean";
const langOk = (v: unknown) => v === "ar" || v === "en" || v === "fr";
const none: api.StationRow = {
  id: "",
  feeds: [],
  pinned: false,
  name: "",
  demo: false,
};
const blank: api.StationList = {
  locked: true,
  showAircraft: false,
  stations: [],
  saving: null,
  demo: null,
  timeZone: { zone: "UTC", source: "machine" },
};
const offlineText = (t: ReturnType<typeof translator>) =>
  t(
    "Recorder unavailable. Check that Coverage Lab is running. Last readings may be stale.",
    "المسجّل غير متاح. تحقّق من تشغيل البرنامج. قد تكون القراءات قديمة.",
    "Enregistreur indisponible. Vérifiez que Coverage Lab fonctionne. Les dernières mesures peuvent être anciennes.",
  );

export function Studio() {
  const [lang, language] = useSaved<Language>("language", "en", langOk);
  const [dark, setDark] = useSaved("dark", false, isBool);
  const [stationId, selectStation] = useSaved(
    "station",
    "",
    (v) => typeof v === "string",
  );
  const [route, setRoute] = useState(locationState);
  const [drawer, setDrawer] = useState(false);
  const [minutes, setMinutes] = useState(10);
  const [unit, setUnit] = useSaved<Unit>(
    "unit",
    "km",
    (v) => v === "km" || v === "mi" || v === "nm",
  );
  const [band, setBand] = useState(-1);
  const [hidePlanes, setHide] = useSaved("private", false, isBool);
  const [notify, setNotify] = useSaved("notify", false, isBool);
  const listPoll = useResource("stations", api.fetchStations, 8000);
  const [mask, saveMask] = useSaved("share", false, isBool);
  const setMask = (next: boolean) => {
    setSharePreference(next);
    saveMask(next);
    refresh();
  };
  const fleetKey = "/api/fleet/overview" + (mask ? "?mask=1" : "");
  const fleet = useResource(
    fleetKey,
    (s) => get<NonNullable<Data["overview"]>>(fleetKey, s),
    6000,
  );
  const source = listPoll.data ?? blank;
  const list: api.StationList = mask
    ? {
        ...source,
        locked: true,
        showAircraft: false,
        stations: source.stations.map((s, i) => ({
          ...s,
          name: "Station " + (i + 1),
          feeds: s.feeds.map((f) => ({
            ...f,
            address: "••••",
            location: undefined,
            version: undefined,
          })),
        })),
      }
    : source;
  const station =
    list.stations.find((s) => s.id === stationId) ??
    list.stations.find((s) => !s.demo) ??
    list.stations[0] ??
    none;
  const f = station.feeds[0],
    id = station.id;
  api.setStation(id || null, f?.type ?? null);
  const page = id || route.page === "settings" ? route.page : "stations";
  const show = !!list.showAircraft && !hidePlanes;
  const live = useResource(
    id ? id + "-" + minutes + "-" + show : "",
    (s) => api.fetchLive(minutes * 60, show, s),
    page === "live" ? 2500 : 7000,
  );
  const info = useResource(
    id,
    (s) => get<Insights>(api.withStation("/api/insights"), s),
    10000,
  );
  const stats = useResource(
    id,
    (s) => {
      const t = Date.now() / 1000;
      return api.fetchSeries(t - 6 * 3600, t, s);
    },
    30000,
  );
  const marks = useResource(id, (s) => api.listMarkers(s), 20000);
  const offline = listPoll.error || live.error;
  const insights = info.data;
  const data = format(lang, unit, list.timeZone.zone);
  const { t, time, dirs } = data;
  const labels = titles(t);
  const active = insights?.events.filter((e) => !e.end) ?? [];
  const monitoringError =
    info.error || !!(insights && Date.now() / 1000 - insights.updated > 45);
  const saving = !list.saving?.stopped && !f?.saveError;
  const healthy =
    !offline &&
    saving &&
    f?.state === "recording" &&
    f?.feed.ok &&
    live.data?.feed.ok &&
    live.data.time - (live.data.feed.lastOk ?? 0) <= 20 &&
    !active.some((i) => i.kind === "stale");
  const health = offline
    ? t("Offline", "غير متصل", "Hors ligne")
    : !saving
      ? t("Storage error", "تعذّر الحفظ", "Erreur de stockage")
      : f?.state === "paused"
        ? t("Paused", "متوقف مؤقتًا", "En pause")
        : healthy
          ? t("Recording", "جارٍ التسجيل", "Enregistrement")
          : !id
            ? t("No station", "لا توجد محطة", "Aucune station")
            : t("Check feed", "تحقّق من المصدر", "Vérifier le flux");
  const go: Go = (page, markerId) => {
    history.pushState(
      null,
      "",
      (page === "fleet" ? "/" : "/" + page) +
        (markerId ? "?marker=" + markerId : ""),
    );
    setRoute({ page, markerId });
    setDrawer(false);
    window.scrollTo(0, 0);
  };
  const refresh = () => {
    fleet.reload();
    listPoll.reload();
    marks.reload();
    info.reload();
    live.reload();
    stats.reload();
  };
  useEffect(() => {
    const update = () => {
      setRoute(locationState());
      setDrawer(false);
    };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.title = labels[page] + " · Coverage Lab";
  }, [lang, dark, page]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const last = useRef(new Map<string, string[]>());
  useEffect(() => {
    if (!id) return;
    const keys = offline
      ? ["offline"]
      : active.map((e) => e.kind + e.dir + ":" + e.start);
    const old = last.current.get(id) ?? [];
    if (
      notify &&
      !insights?.quiet &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      const changes = keys.filter((k) => !old.includes(k));
      if (
        changes.length ||
        (old.length && !keys.length && insights && !info.error)
      ) {
        const body = offline
          ? offlineText(t)
          : changes.length
            ? active
                .filter((e, i) => changes.includes(keys[i]!))
                .map((e) => alarm(e, t, dirs))
                .join(" · ")
            : t(
                "Monitoring restored. No active alerts.",
                "عادت المراقبة ولا توجد تنبيهات نشطة.",
                "Surveillance rétablie. Aucune alerte active.",
              );
        try {
          new Notification("Coverage Lab · " + station.name, {
            body,
            tag: "cl-" + id,
          });
        } catch {}
      }
    }
    if (offline || insights) last.current.set(id, keys);
  }, [id, offline, insights, notify]);
  useEffect(() => {
    for (const s of fleet.data?.sites ?? []) {
      if (s.id === id) continue;
      const opened = s.events.filter((e) => e.end === null),
        keys = opened.map((e) => e.kind + e.dir + ":" + e.start);
      const previous = last.current.get(s.id) ?? [];
      const delta = opened.filter((_, i) => !previous.includes(keys[i]!));
      if (
        notify &&
        !s.quiet &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        (delta.length || (previous.length && !keys.length))
      ) {
        try {
          new Notification("Coverage Lab · Station " + s.slot, {
            body: delta.length
              ? delta.map((e) => alarm(e, t, dirs)).join(" · ")
              : t(
                  "Monitoring restored.",
                  "عادت المراقبة.",
                  "Surveillance rétablie.",
                ),
            tag: "cl-" + s.id,
          });
        } catch {}
      }
      last.current.set(s.id, keys);
    }
  }, [id, fleet.data, notify]);
  const context: Data = {
    ...data,
    list,
    station,
    page,
    go,
    refresh,
    offline,
    live: live.data,
    insights,
    stats: stats.data,
    mask,
    toggleMask: () => setMask(!mask),
    overview: fleet.error ? null : fleet.data,
    markers: mask
      ? (marks.data ?? []).map((m) => ({
          ...m,
          label: "•",
          notes: null,
          data: null,
        }))
      : (marks.data ?? []),
    minutes,
    setMinutes,
    band,
    setBand,
    setUnit,
    dark,
    toggleTheme: () => setDark(!dark),
    hidePlanes: mask || hidePlanes,
    togglePlanes: () => setHide(!hidePlanes),
    selectStation,
    language,
    markerId: route.markerId,
    notify,
    setNotify,
  };
  const View = views[page];
  const menu = t("Menu", "القائمة", "Menu"),
    theme = t("Switch theme", "تبديل المظهر", "Changer de thème");
  const warning = offline
    ? offlineText(t)
    : !saving
      ? t(
          "Saving stopped. Check free space and the drive.",
          "توقف الحفظ. راجع مساحة القرص وحالته.",
          "Enregistrement interrompu. Vérifiez le disque.",
        )
      : f?.state === "paused"
        ? t(
            "Recording is paused.",
            "التسجيل متوقف مؤقتًا.",
            "Enregistrement en pause.",
          )
        : id && f && (!f.feed.ok || f.state !== "recording")
          ? t(
              "No current feed. Retrying automatically.",
              "انقطع المصدر. تجري إعادة المحاولة تلقائيًا.",
              "Flux indisponible. Nouvelle tentative automatique.",
            )
          : monitoringError || insights?.persistent === false
            ? t(
                "Check monitoring. The event log may be incomplete.",
                "تحتاج المراقبة إلى فحص. قد يكون سجل الأحداث ناقصًا.",
                "Vérifiez la surveillance. Le journal peut être incomplet.",
              )
            : active.length
              ? alarm(active[0]!, t, dirs)
              : "";
  const langLabel = t("Language", "اللغة", "Langue");
  return (
    <Context.Provider value={context}>
      <div className={"studio" + (drawer ? " open" : "")}>
        {drawer && (
          <button
            aria-label={menu}
            className="scrim"
            onClick={() => setDrawer(false)}
          />
        )}
        <aside>
          <div className="logo">
            <div className="brandIcon">
              <Radar size={25} />
            </div>
            <b dir="ltr">Coverage Lab</b>
            <button
              className="icon mobile"
              aria-label={menu}
              onClick={() => setDrawer(false)}
            >
              <X />
            </button>
          </div>
          <nav aria-label={menu}>
            {(Object.keys(nav) as Page[]).map((p, i) => {
              const Icon = nav[p];
              const group =
                i === 0
                  ? t("Monitor", "المراقبة", "Surveillance")
                  : p === "direction"
                    ? t("Analysis", "التحليل", "Analyse")
                    : p === "equipment"
                      ? t("System", "النظام", "Système")
                      : "";
              return (
                <div key={p}>
                  {group && <div className="navLabel">{group}</div>}
                  <a
                    aria-current={p === page ? "page" : undefined}
                    href={p === "fleet" ? "/" : "/" + p}
                    onClick={(e) => {
                      if (!e.ctrlKey && !e.metaKey) {
                        e.preventDefault();
                        go(p);
                      }
                    }}
                  >
                    <Icon size={18} />
                    {labels[p]}
                    {p === "alerts" && active.length > 0 && (
                      <b className="count">{active.length}</b>
                    )}
                  </a>
                </div>
              );
            })}
          </nav>
          <div className="sideEnd">
            <div>
              <ShieldCheck size={17} />
              {t("Local storage", "التخزين المحلي", "Stockage local")}
            </div>
            <small>
              {list.saving
                ? t("Free", "المتاح", "Libre") +
                  " · " +
                  data.n(list.saving.freeBytes / 1073741824, 1) +
                  " GB"
                : t("On this device", "على هذا الجهاز", "Sur cet appareil")}
            </small>
            {list.saving && (
              <progress
                aria-label={t(
                  "Drive used",
                  "المساحة المستخدمة",
                  "Espace utilisé",
                )}
                value={list.saving.totalBytes - list.saving.freeBytes}
                max={list.saving.totalBytes}
              />
            )}
          </div>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <button
              className="icon mobile"
              onClick={() => setDrawer(true)}
              aria-label={menu}
            >
              <Menu />
            </button>
            <div className="stationSwitch">
              <RadioTower size={18} />
              <select
                aria-label={labels.stations}
                value={id}
                onChange={(e) => {
                  selectStation(e.target.value);
                  if(page!=="atlas") go("live");
                }}
              >
                {list.stations.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
                {!id && <option value="">Coverage Lab</option>}
              </select>
              <ChevronDown size={15} />
            </div>
            <button
              className={"state " + (healthy ? "ok" : "warn")}
              title={health}
              aria-label={health}
              onClick={() => go("stations")}
            >
              <i />
              {health}
            </button>
            <div className="tools">
              <div className="language">
                <Languages size={17} />
                <select
                  aria-label={langLabel}
                  value={lang}
                  onChange={(e) => language(e.target.value as Language)}
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                  <option value="fr">Français</option>
                </select>
                <ChevronDown size={14} />
              </div>
              <button
                className="icon sharing"
                title={t("Privacy mode", "وضع الخصوصية", "Mode privé")}
                aria-label={t("Privacy mode", "وضع الخصوصية", "Mode privé")}
                aria-pressed={mask}
                onClick={() => setMask(!mask)}
              >
                {mask ? <EyeOff /> : <Eye />}
              </button>
              <button
                className="icon theme"
                aria-label={theme}
                title={theme}
                onClick={context.toggleTheme}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
              <button
                className="icon bell"
                aria-label={labels.alerts}
                onClick={() => go("alerts")}
              >
                <Bell />
                {(warning || active.length > 0) && <i />}
              </button>
            </div>
          </header>
          <main>
            {warning && (
              <button
                role="alert"
                className="banner"
                onClick={() =>
                  go(offline || !saving || !f?.feed.ok ? "stations" : "alerts")
                }
              >
                {offline ? <CloudOff /> : <TriangleAlert />}
                {warning}
              </button>
            )}
            {station.demo && (
              <div className="banner">
                <Database />
                {t(
                  "Simulated station. These readings are fictional.",
                  "محطة تجريبية ببيانات افتراضية.",
                  "Station de démonstration. Données simulées.",
                )}
              </div>
            )}
            <div className="pageTitle">
              <h1>{labels[page]}</h1>
              {live.data && (
                <div className="clock">
                  <Clock3 size={15} />
                  {t("Updated", "آخر تحديث", "Mise à jour")}{" "}
                  <bdi>{time(live.data.time)}</bdi>
                  <span>{data.zone}</span>
                </div>
              )}
            </div>
            {listPoll.data || page === "settings" ? (
              <div className="fleetView" key={id + "/" + page + mask}>
                <PageGuard
                  message={t("This page hit an error. Recording is not affected.", "حدث خطأ في هذه الصفحة. التسجيل لم يتأثر.", "Erreur sur cette page. L’enregistrement continue.")}
                  retry={t("Try again", "إعادة المحاولة", "Réessayer")}
                >
                {mask && (
                  <div className="privacy">
                    <ShieldCheck size={16} />
                    {t(
                      "Privacy mode · aliases and aggregate data",
                      "الخصوصية مفعّلة · أسماء مستعارة وبيانات مجمّعة",
                      "Mode privé · alias et agrégats",
                    )}{" "}
                    <button className="link" onClick={() => setMask(false)}>
                      {t("Exit", "إنهاء", "Quitter")}
                    </button>
                  </div>
                )}
                <View />
                {page === "gain" && <Lab />}
                {page === "stations" && (
                  <button className="secondary fit" onClick={() => go("equipment")}>
                    <Wrench />
                    {labels.equipment}
                  </button>
                )}
                {page === "reports" && (
                  <button
                    className="primary noPrint fit"
                    onClick={() => go("exports")}
                  >
                    <FileDown />
                    {labels.exports}
                  </button>
                )}
                </PageGuard>
              </div>
            ) : (
              <div className="empty">
                {offline
                  ? offlineText(t)
                  : t("Connecting…", "جارٍ الاتصال…", "Connexion…")}
              </div>
            )}
            <footer>
              <span>
                <CheckCheck size={15} />
                {t(
                  "Read-only receiver access",
                  "وصول للمستقبِل للقراءة فقط",
                  "Récepteur en lecture seule",
                )}
              </span>
              <bdi>Coverage Lab · {__APP_VERSION__}</bdi>
            </footer>
          </main>
        </div>
      </div>
    </Context.Provider>
  );
}
