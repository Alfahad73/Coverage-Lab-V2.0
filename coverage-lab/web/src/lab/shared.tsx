import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LoaderCircle, Info, ChevronRight } from "lucide-react";
import type {
  LiveSnapshot,
  StationList,
  StationRow,
  MarkerRecord,
  Series,
} from "../api.ts";
import type { Insights, Incident } from "../../../src/server/monitor.ts";
import { fromKm, UNIT_LABEL, type Unit } from "../units.ts";
import { numeric } from "../../../src/server/analysis.ts";

export type Language = "en" | "ar" | "fr";
export type Translate = (en: string, ar: string, fr: string) => string;
export function translator(lang: Language): Translate {
  return (en, ar, fr) => (lang === "ar" ? ar : lang === "fr" ? fr : en);
}
export function titles(t: Translate) {
  return {
    fleet: t("Fleet overview", "لوحة المحطات", "Vue du parc"),
    direction: t("Directional range", "التغطية الاتجاهية", "Portée par azimut"),
    matrix: t("Detection matrix", "مصفوفة الرصد", "Matrice de détection"),
    signal: t("Signal quality", "جودة الإشارة", "Qualité du signal"),
    experiments: t("Experiment lab", "مختبر التجارب", "Expériences"),
    overlap: t("Fleet comparison", "مقارنة المحطات", "Comparer le parc"),
    storage: t(
      "Storage & endurance",
      "التخزين والتحمّل",
      "Stockage et endurance",
    ),
    atlas: t(
      "Geographic map · 3D",
      "الخريطة الجغرافية · 3D",
      "Carte géographique · 3D",
    ),
    map: t("Coverage map", "خريطة التغطية", "Carte de couverture"),
    replay: t("Flight replay", "إعادة العرض", "Relecture"),
    terrain: t("Terrain & antenna", "التضاريس والهوائي", "Relief et antenne"),
    diagnostics: t("Diagnostics", "التشخيص", "Diagnostic"),
    exports: t("Report studio", "إعداد التقارير", "Créer un rapport"),
    equipment: t("Equipment", "المعدات والصيانة", "Équipement"),
    live: t("Live coverage", "التغطية المباشرة", "Couverture en direct"),
    timeline: t("Timeline", "السجل الزمني", "Historique"),
    altitude: t("Altitude & 3D", "الارتفاع و3D", "Altitude et 3D"),
    gain: t("Gain analysis", "تحليل الكسب", "Analyse du gain"),
    compare: t("Compare", "المقارنة", "Comparaison"),
    markers: t("Markers", "علامات التعديل", "Repères"),
    alerts: t("Alerts", "التنبيهات", "Alertes"),
    reports: t("Reports", "التقارير", "Rapports"),
    stations: t("Stations", "المحطات", "Stations"),
    settings: t("Settings", "الإعدادات", "Réglages"),
  };
}
export type Page = keyof ReturnType<typeof titles>;
export type Go = (page: Page, marker?: number) => void;
export function format(lang: Language, unit: Unit, zone: string) {
  const t = translator(lang);
  const locale =
    lang === "ar" ? "ar-EG-u-nu-latn" : lang === "fr" ? "fr-FR" : "en-GB";
  const time = (
    s: number,
    mode: "clock" | "date" | "short" | "both" = "clock",
  ) => {
    const text = new Date(s * 1000).toLocaleString(locale, {
      timeZone: zone,
      hourCycle: "h23",
      ...(mode !== "date" ? { hour: "2-digit", minute: "2-digit" } : {}),
      ...(mode === "clock" ? { second: "2-digit" } : {}),
      ...(mode === "date" || mode === "both"
        ? { day: "2-digit", month: "short", year: "numeric" }
        : {}),
    });
    // Keeps an Arabic date in its own order next to numbers and Latin names.
    return lang === "ar" && (mode === "date" || mode === "both") ? "\u2067" + text + "\u2069" : text;
  };
  const n = (x?: number | null, prec = 0) =>
    numeric(x)
      ? x.toLocaleString(locale, {
          maximumFractionDigits: prec,
          minimumFractionDigits: prec,
        })
      : "—";
  const km = (value?: number | null, d = 0) =>
    numeric(value) ? n(fromKm(value, unit), d) : "—";
  const u = UNIT_LABEL[unit];
  const dist = (v?: number | null, d = 0) =>
    numeric(v) ? km(v, d) + " " + u : "—";
  const dirs = t(
    "North,North-east,East,South-east,South,South-west,West,North-west",
    "الشمال,الشمال الشرقي,الشرق,الجنوب الشرقي,الجنوب,الجنوب الغربي,الغرب,الشمال الغربي",
    "Nord,Nord-est,Est,Sud-est,Sud,Sud-ouest,Ouest,Nord-ouest",
  ).split(",");
  const bands = [
    t("All altitudes", "كل الارتفاعات", "Toutes altitudes"),
    t("Below 10,000 ft", "أقل من 10,000 قدم", "Sous 10 000 ft"),
    "10,000 – 30,000 ft",
    "≥ 30,000 ft",
  ];
  return { t, unit, n, lang, u, km, dist, dirs, time, zone, bands };
}
export interface Data extends ReturnType<typeof format> {
  mask: boolean;
  toggleMask: () => void;
  overview: {
    sites: import("../../../src/fleet/api.ts").Overview[];
    time: number;
    channels: Record<string, boolean>;
    retention: number;
  } | null;
  go: Go;
  page: Page;
  list: StationList;
  station: StationRow;
  live: LiveSnapshot | null;
  offline: boolean;
  insights: Insights | null;
  stats: Series | null;
  markers: MarkerRecord[];
  refresh: () => void;
  minutes: number;
  setMinutes: (v: number) => void;
  band: number;
  setBand: (v: number) => void;
  setUnit: (u: Unit) => void;
  dark: boolean;
  toggleTheme: () => void;
  hidePlanes: boolean;
  togglePlanes: () => void;
  selectStation: (s: string) => void;
  language: (lang: Language) => void;
  markerId?: number;
  notify: boolean;
  setNotify: (active: boolean) => void;
}
export const Context = createContext<Data | null>(null);
export const useLab = () => useContext(Context)!;
export function useSaved<T>(
  key: string,
  initial: T,
  validate: (value: unknown) => boolean = () => true,
): [T, (v: T) => void] {
  const name = "cl.studio." + key;
  const [value, set] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(name);
      if (raw !== null) {
        const out: unknown = JSON.parse(raw);
        if (validate(out)) return out as T;
      }
    } catch {}
    return initial;
  });
  return [
    value,
    (v: T) => {
      set(v);
      try {
        localStorage.setItem(name, JSON.stringify(v));
      } catch {}
    },
  ];
}
// Keep the last good response only for the exact same station and query.
// Polling keeps working in a background tab for offline notifications.
export function useResource<T>(
  key: string,
  run: (signal: AbortSignal) => Promise<T>,
  interval = 0,
) {
  const [state, set] = useState<{ key: string; data?: T; error?: boolean }>({
    key: "",
  });
  const ref = useRef(run);
  ref.current = run;
  const [trigger, refresh] = useState(0);
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    let timer: number | undefined,
      busy = false;
    const get = async () => {
      if (ctrl.signal.aborted || busy) return;
      busy = true;
      window.clearTimeout(timer);
      try {
        const data = await ref.current(
          AbortSignal.any([ctrl.signal, AbortSignal.timeout(25000)]),
        );
        if (!ctrl.signal.aborted) set({ key, data });
      } catch {
        if (!ctrl.signal.aborted)
          set((prev) => ({
            key,
            data: prev.key === key ? prev.data : undefined,
            error: true,
          }));
      } finally {
        busy = false;
        if (!ctrl.signal.aborted && interval)
          timer = window.setTimeout(get, interval);
      }
    };
    void get();
    const visible = () => {
      if (!document.hidden) void get();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [key, interval, trigger]);
  return {
    data: state.key === key ? (state.data ?? null) : null,
    error: state.key === key && !!state.error,
    reload: () => refresh((v) => v + 1),
  };
}
export async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  let r = await fetch(url, { signal, cache: "no-store" });
  if (
    url.startsWith("/api/fleet/study?") ||
    url.startsWith("/api/fleet/report?")
  ) {
    for (const delay of [450, 900, 1700, 3000]) {
      if (r.status !== 429 || signal.aborted) break;
      await new Promise((resolve) => window.setTimeout(resolve, delay));
      signal.throwIfAborted();
      r = await fetch(url, { signal, cache: "no-store" });
    }
  }
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export function markerKind(kind: string, t: Translate) {
  return (
    (
      {
        gain: t("Gain", "الكسب", "Gain"),
        antenna: t("Antenna", "الهوائي", "Antenne"),
        filter: t("Filter / LNA", "المرشّح / المضخّم", "Filtre / LNA"),
        sdr: t("Receiver", "المستقبِل", "Récepteur"),
        location: t("Location", "الموقع", "Emplacement"),
        cable: t("Cable", "الكابل", "Câble"),
        other: t("Other", "أخرى", "Autre"),
        feed_down: t("Feed lost", "انقطع المصدر", "Flux perdu"),
        feed_up: t("Feed restored", "عاد الاتصال", "Flux rétabli"),
        restart: t(
          "Receiver restarted",
          "أُعيد تشغيل المستقبِل",
          "Récepteur redémarré",
        ),
        paused: t(
          "Recording paused",
          "توقف التسجيل مؤقتًا",
          "Enregistrement suspendu",
        ),
        resumed: t(
          "Recording resumed",
          "استؤنف التسجيل",
          "Enregistrement repris",
        ),
        history_stopped: t(
          "Saving stopped",
          "توقف الحفظ",
          "Stockage interrompu",
        ),
        history_saved: t("Saving restored", "استؤنف الحفظ", "Stockage rétabli"),
      } as Record<string, string>
    )[kind] ?? kind
  );
}
export function markerTitle(m: MarkerRecord, t: Translate) {
  if (m.source === "manual") return m.label;
  if (m.kind === "gain" && numeric(m.data?.fromDb) && numeric(m.data?.toDb))
    return (
      markerKind("gain", t) + "  " + m.data.fromDb + " → " + m.data.toDb + " dB"
    );
  return markerKind(m.kind, t);
}
export function alarm(item: Incident, t: Translate, dirs: string[]) {
  return {
    weak: t(
      "Sudden fall in positions",
      "انخفاض مفاجئ في المواضع",
      "Chute du nombre de positions",
    ),
    paused: t(
      "Recording paused",
      "التسجيل متوقف مؤقتًا",
      "Enregistrement suspendu",
    ),
    save: t("History cannot be saved", "تعذّر حفظ السجل", "Échec de sauvegarde"),
    stale: t(
      "No recent block saved",
      "لم تُحفظ كتلة حديثة",
      "Aucun bloc récent",
    ),
    feed: t(
      "Receiver unreachable",
      "تعذّر الاتصال بالمستقبِل",
      "Récepteur inaccessible",
    ),
    messages: t("Message rate drop", "تراجع معدل الرسائل", "Chute du débit"),
    range: t("Range drop", "تراجع المدى", "Baisse de portée"),
    rssi: t("RSSI shift", "تغيّر قوة الإشارة", "Variation RSSI"),
    gain: t(
      "Unexpected gain change",
      "تغيّر غير معتاد للكسب",
      "Variation inhabituelle du gain",
    ),
    overload: t(
      "Possible overload",
      "احتمال تشبّع المستقبِل",
      "Surcharge possible",
    ),
    continuity: t(
      "Tracking interruptions",
      "تراجع استمرارية التتبّع",
      "Discontinuité du suivi",
    ),
    disk: t("Low free space", "انخفاض مساحة التخزين", "Espace disque faible"),
    remote: t(
      "Remote feed unreachable",
      "تعذّر الوصول إلى المصدر البعيد",
      "Source distante inaccessible",
    ),
    tracks: t(
      "Track storage error",
      "تعذّر حفظ المسارات",
      "Échec de sauvegarde des pistes",
    ),
    gap: t(
      "Monitoring gap",
      "فجوة في المراقبة",
      "Interruption de surveillance",
    ),
    direction:
      t("Coverage drop", "تراجع التغطية", "Baisse de couverture") +
      " · " +
      dirs[item.dir ?? 0],
  }[item.kind];
}
/** Text of either direction that must not disturb the sentence around it. */
export const apart = (s: string) => "\u2068" + s + "\u2069";
export function Empty({
  children,
  error = false,
}: {
  children?: ReactNode;
  error?: boolean;
}) {
  const { t } = useLab();
  return (
    <div className="empty">
      {children || error ? (
        <Info size={20} />
      ) : (
        <LoaderCircle className="spin" size={23} />
      )}
      {children ??
        (error
          ? t(
              "Data unavailable. Retrying…",
              "البيانات غير متاحة. نحاول مجددًا…",
              "Données indisponibles. Nouvelle tentative…",
            )
          : t("Loading…", "جارٍ التحميل…", "Chargement…"))}
    </div>
  );
}
export function Section({
  title,
  sub,
  children,
  action,
  cls = "",
}: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  return (
    <section className={"panel " + cls}>
      <div className="panelHead">
        <div>
          <h2>{title}</h2>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function More({ page, text }: { page: Page; text?: string }) {
  const { go, t } = useLab();
  return (
    <button className="link" onClick={() => go(page)}>
      {text ?? titles(t)[page]}
      <ChevronRight className="forward" size={16} />
    </button>
  );
}
export function Seg<T extends string | number>({
  items,
  value,
  onChange,
  label,
}: {
  items: [T, string][];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map(([v, l]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}
export function Band() {
  const { bands, band, setBand, t } = useLab();
  return (
    <select
      aria-label={t("Altitude", "الارتفاع", "Altitude")}
      value={band}
      onChange={(e) => setBand(+e.target.value)}
    >
      {bands.map((b, i) => (
        <option key={i} value={i - 1}>
          {b}
        </option>
      ))}
    </select>
  );
}
export function csv(name: string, rows: (string | number | null)[][]) {
  const body = rows
    .map((r) =>
      r
        .map(
          (v) =>
            '"' +
            (v === null
              ? ""
              : (typeof v === "string" && /^\s*[=+@-]/.test(v)
                  ? "'" + v
                  : String(v)
                ).replaceAll('"', '""')) +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
