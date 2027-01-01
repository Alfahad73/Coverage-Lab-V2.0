import { OwnerSettings } from "./Owner.tsx";
import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, Pencil, Plus, Trash2, Flag, RadioTower, Pause, Play, Download, GitCompareArrows, ArrowUpRight } from "lucide-react";
import { Empty, Section, Seg, markerKind, markerTitle, useLab, type Language } from "./shared.tsx";
import * as api from "../api.ts";

function useAction() {
  const { refresh, t } = useLab();
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  async function run(task: () => Promise<unknown>, done?: () => void) {
    set(true);
    fail("");
    try {
      await task();
      done?.();
    } catch (e) {
      fail(
        t(
          "Could not save. Check your input and connection.",
          "تعذّر التنفيذ. تحقّق من الإدخال والاتصال.",
          "Échec. Vérifiez les données et la connexion.",
        ) +
          " " +
          (e instanceof Error ? e.message : ""),
      );
    } finally {
      set(false);
      refresh();
    }
  }
  return {
    busy,
    run,
    warning: error ? (
      <p role="alert" className="notice">
        {error}
      </p>
    ) : null,
  };
}
function localInput(t: number) {
  const d = new Date(t * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
export function Markers() {
  const privacyMode = useLab().mask;
  const { t, markers, time, list, go } = useLab();
  const [editor, edit] = useState<api.MarkerRecord | "new" | null>(null),
    [filter, set] = useState(0);
  const { busy, run, warning } = useAction();
  const current = editor && editor !== "new" ? editor : null;
  const all = t("All", "الكل", "Tous"),
    manual = t("Manual", "يدوية", "Manuel"),
    auto = t("Automatic", "تلقائية", "Automatique");
  const add = t("Add marker", "إضافة علامة", "Ajouter un repère"),
    update = t("Edit", "تعديل", "Modifier"),
    del = t("Delete", "حذف", "Supprimer");
  const rows = markers.filter((m) => !filter || (filter === 1) === (m.source === "manual"));
  return (
    <>
      <div className="spread wrap">
        <Seg
          value={filter}
          label={all}
          onChange={set}
          items={[
            [0, all],
            [1, manual],
            [2, auto],
          ]}
        />
        <div className="inline wrap">
          {!privacyMode &&
            ["csv", "json"].map((ext) => (
              <a key={ext} className="secondary" download href={api.withStation("/api/markers/export." + ext)}>
                <Download />
                {ext.toUpperCase()}
              </a>
            ))}
          {!list.locked && (
            <button className="primary" onClick={() => edit("new")}>
              <Plus />
              {add}
            </button>
          )}
        </div>
      </div>
      {warning}
      {editor && (
        <Section title={current ? update : add}>
          <form
            className="form"
            key={current?.id ?? "new"}
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const payload = {
                time: new Date(String(fd.get("time"))).getTime() / 1000,
                kind: String(fd.get("kind")),
                label: String(fd.get("label")).trim(),
                notes: String(fd.get("notes")) || null,
              };
              void run(
                () => (current ? api.updateMarker(current.id, payload) : api.addMarker(payload)),
                () => edit(null),
              );
            }}
          >
            <label>
              {t("Time on this computer", "وقت الكمبيوتر", "Heure de cet ordinateur")}
              <input
                type="datetime-local"
                step="1"
                required
                name="time"
                defaultValue={localInput(current?.time ?? Date.now() / 1000)}
              />
            </label>
            <label>
              {t("Change type", "نوع التعديل", "Type de changement")}
              <select name="kind" defaultValue={current?.kind ?? "antenna"}>
                {["antenna", "gain", "cable", "location", "filter", "sdr", "other"].map((s) => (
                  <option key={s} value={s}>
                    {markerKind(s, t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="full">
              {t("What changed?", "ماذا تغيّر؟", "Qu’avez-vous modifié ?")}
              <input required maxLength={120} name="label" defaultValue={current?.label} />
            </label>
            <label className="full">
              {t("Notes", "ملاحظات", "Notes")}
              <textarea maxLength={2000} name="notes" defaultValue={current?.notes ?? ""} />
            </label>
            <div className="inline full">
              <button disabled={busy} className="primary">
                {t("Save", "حفظ", "Enregistrer")}
              </button>
              <button type="button" className="secondary" onClick={() => edit(null)}>
                {t("Cancel", "إلغاء", "Annuler")}
              </button>
            </div>
          </form>
        </Section>
      )}
      <Section
        title={t("Change log", "سجل التعديلات", "Journal des modifications")}
        sub={t(
          "Compare opens a matched analysis around each marker.",
          "يفتح زر المقارنة تحليلًا للفترات المحيطة بالعلامة.",
          "Comparez les périodes autour de chaque repère.",
        )}
      >
        {!rows.length && <Empty>{t("No markers yet", "لا توجد علامات بعد", "Aucun repère")}</Empty>}
        {rows.map((m) => (
          <div className="event" key={m.id}>
            <Flag className="green" />
            <div>
              <strong dir="auto">{markerTitle(m, t)}</strong>
              <small>
                {m.source === "auto" ? auto : markerKind(m.kind, t)} · <bdi>{time(m.time, "both")}</bdi>
              </small>
              {m.notes && <p dir="auto">{m.notes}</p>}
              {m.source === "auto" && Array.isArray(m.data?.steps) && (
                <details>
                  <summary>
                    {t("Gain steps", "خطوات الكسب", "Paliers du gain")} ({m.data.steps.length})
                  </summary>
                  {m.data.steps.map((r, i) => (
                    <div key={i}>
                      <bdi>
                        {time(r.time, "both")} · {r.db} dB
                      </bdi>
                    </div>
                  ))}
                </details>
              )}
            </div>
            <div className="inline wrap">
              <button className="secondary" onClick={() => go("compare", m.id)}>
                <GitCompareArrows />
                {t("Compare", "قارن", "Comparer")}
              </button>
              {!list.locked && m.source === "manual" && (
                <>
                  <button
                    className="icon"
                    aria-label={update}
                    onClick={() => {
                      edit(m);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <Pencil />
                  </button>
                  <button
                    disabled={busy}
                    className="icon red"
                    aria-label={del}
                    onClick={() => {
                      if (confirm(t("Delete marker?", "حذف العلامة؟", "Supprimer le repère ?") + " " + m.label))
                        void run(
                          () => api.deleteMarker(m.id),
                          () => edit(null),
                        );
                    }}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </Section>
    </>
  );
}
function FirstStation({ start }: { start: () => void }) {
  const { t, lang, language, unit, setUnit, refresh, list } = useLab();
  const { run, busy, warning } = useAction();
  // Making the demo's 8 days of history takes about a minute, so show how far it is.
  const [demo, setDemo] = useState<api.DemoStatus | null>(list.demo);
  const making = demo !== null;
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => void api.fetchDemo().then((d) => { setDemo(d); if (!d) refresh(); }).catch(() => {}), 2000);
    return () => clearInterval(timer);
  }, [making]);
  const languageName = t("Language", "اللغة", "Langue"), distance = t("Distance", "المسافة", "Distance");
  return <Section title={t("Add your first station", "أضف محطتك الأولى", "Ajoutez votre première station")}
    sub={t("The recorder only reads the receiver and never changes its settings.",
      "يقرأ المسجّل بيانات المستقبِل فقط ولا يغيّر إعداداته.", "L’enregistreur lit le récepteur sans modifier ses réglages.")}>
    <p>{t("You need the receiver’s address on your network. You can add as many stations as you like, one after another.",
      "تحتاج إلى عنوان المستقبِل على شبكتك. يمكنك إضافة أي عدد من المحطات واحدة بعد الأخرى.",
      "Il vous faut l’adresse du récepteur sur votre réseau. Vous pouvez ajouter autant de stations que vous voulez.")}</p>
    <div className="inline wrap firstAdd">
      <button className="primary" disabled={busy} onClick={start}><Plus />{t("Add station", "إضافة محطة", "Ajouter une station")}</button>
      <button className="secondary" disabled={busy || making} onClick={() => void run(async () => { setDemo(await api.addDemo()); })}>
        {busy || making ? t("Preparing…", "جارٍ التحضير…", "Préparation…") : t("Try it with demo stations", "التجربة بمحطات افتراضية", "Essayer avec des stations de démonstration")}
      </button>
    </div>
    {demo && <p className="hint" role="status">
      {t("Making 8 days of made-up history. This takes about a minute.", "يجري إنشاء سجل تجريبي لثمانية أيام، ويستغرق نحو دقيقة.", "Création de 8 jours de données fictives, environ une minute.")}{" "}
      <bdi>{Math.round(demo.progress * 100)}%</bdi> <progress value={demo.progress} max={1} />
    </p>}
    {warning}
    <div className="kv wrap">
      <strong>{languageName}</strong>
      <Seg<Language> value={lang} label={languageName} onChange={language}
        items={[["en","English"],["ar","العربية"],["fr","Français"]]} />
    </div>
    <div className="kv wrap">
      <strong>{distance}</strong>
      <Seg value={unit} label={distance} onChange={setUnit}
        items={[["km","km"],["nm","NM"],["mi","mi"]]} />
    </div>
    <details>
      <summary>{t("Change where data is stored", "تغيير مكان حفظ البيانات", "Changer le dossier de stockage")}</summary>
      <p className="hint">{t(
        "The default is coverage-lab/data. To select a different DATA_DIR, stop this empty recorder and run the setup tool from the installation folder before adding a station. Existing archives are not moved.",
        "المجلد الافتراضي coverage-lab/data. لاختيار DATA_DIR آخر، أوقف المسجّل الفارغ وشغّل أداة الإعداد من مجلد التثبيت قبل إضافة المحطة. تبقى الأرشيفات السابقة في مكانها.",
        "Le dossier initial est coverage-lab/data. Pour changer DATA_DIR, arrêtez cet enregistreur vide et exécutez l’outil dans le dossier d’installation avant l’ajout. Les archives existantes restent en place."
      )}</p>
      <code dir="ltr">node tools/setup.mjs</code>
    </details>
  </Section>;
}

/** What to type, by receiver type. 192.0.2.10 is a documentation-only address. */
function AddressHelp() {
  const { t } = useLab();
  return <details className="full">
    <summary>{t("What do I enter here?", "ماذا أكتب هنا؟", "Que faut-il saisir ?")}</summary>
    <ul>
      <li>{t("Most receivers (readsb, tar1090, dump1090-fa, PiAware): the IP address or name you open its map with.", "معظم المستقبِلات (readsb وtar1090 وdump1090-fa وPiAware): عنوان IP أو الاسم الذي تفتح به خريطته.", "La plupart des récepteurs (readsb, tar1090, dump1090-fa, PiAware) : l’adresse IP ou le nom qui ouvre sa carte.")} <code dir="ltr">192.0.2.10</code></li>
      <li>{t("WB200: its IP address, with Graphs Switch turned on in the device’s page.", "جهاز WB200: عنوان IP الخاص به بعد تفعيل Graphs Switch من صفحة الجهاز.", "WB200 : son adresse IP, avec Graphs Switch activé sur la page de l’appareil.")} <code dir="ltr">192.0.2.10</code></li>
      <li>{t("Custom port or path: the full address of the data folder.", "منفذ أو مسار مخصص: العنوان الكامل لمجلد البيانات.", "Port ou chemin particulier : l’adresse complète du dossier de données.")} <code dir="ltr">http://192.0.2.10:8080/data</code></li>
      <li>{t("Outside your home network: the receiver’s Tailscale IP or MagicDNS name.", "خارج شبكة المنزل: عنوان Tailscale أو اسم MagicDNS للمستقبِل.", "Hors du réseau domestique : l’adresse Tailscale ou le nom MagicDNS.")}</li>
    </ul>
    <p className="hint">{t("No password or device key is needed.", "لا حاجة إلى كلمة مرور أو مفتاح الجهاز.", "Aucun mot de passe ni clé n’est requis.")}</p>
  </details>;
}

/** The receiver answered, but it has no location set, which recording needs. */
const noPosition = (r: api.TestResult) => !r.ok && r.tried.some((v) => v.error?.includes("own position isn't set"));

export function Stations() {
  const { t, station, selectStation, go, n, list, mask, time } = useLab();
  const [archives, setArchives] = useState<{ id: string; name: string; time: number; bytes: number }[]>([]);
  const [archiveError, archiveFail] = useState(false);
  const [revision, bump] = useState(0);
  const key = list.stations.map(s => s.id).join();
  useEffect(() => {
    if (mask) return;
    const ctl = new AbortController();
    fetch("/api/stations/archives", { signal: ctl.signal, cache: "no-store" })
      .then(async r => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!ctl.signal.aborted) { setArchives(result); archiveFail(false); }
      }).catch(() => { if (!ctl.signal.aborted) archiveFail(true); });
    return () => ctl.abort();
  }, [mask, revision, key]);
  async function archiveAction(id: string, confirm?: string) {
    const r = await fetch("/api/stations/archives/" + id, {
      method: confirm === undefined ? "POST" : "DELETE",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm }),
    });
    if (!r.ok) throw Error(t("Check the archive and active stations.", "راجع الأرشيف والمحطات النشطة.", "Vérifiez les archives et les stations actives."));
    bump(x => x + 1);
    if (!confirm) selectStation(id);
  }
  const { run, busy, warning } = useAction();
  const [target, set] = useState<api.StationRow | "new" | null>(null);
  const [addr, address] = useState(""),
    [test, show] = useState<api.TestResult | null>(null);
  const [lat, setLat] = useState(""),
    [lon, setLon] = useState("");
  // Latitude and longitude only make sense together.
  const pair = !!(lat || lon);
  const current = target && target !== "new" ? target : null;
  const add = t("Add station", "إضافة محطة", "Ajouter une station"),
    edit = t("Edit", "تعديل", "Modifier"),
    archive = t("Archive", "أرشفة", "Archiver");
  const open = (st: api.StationRow | "new") => {
    set(st);
    address(st === "new" ? "" : st.feeds[0]!.address);
    show(null);
    setLat("");
    setLon("");
    window.scrollTo(0, 0);
  };
  return (
    <>
      {!list.stations.length && !list.locked && !target && !archives.length && <FirstStation start={() => open("new")} />}
      {(list.stations.length > 0 || archives.length > 0) && <div className="spread wrap">
        <p className="hint">
          {t("Receivers connected to this recorder", "المستقبِلات المتصلة بالمسجّل", "Récepteurs de cet enregistreur")}
        </p>
        {!list.locked && (
          <button className="primary" onClick={() => open("new")}>
            <Plus />
            {add}
          </button>
        )}
      </div>}
      {warning}
      {target && (
        <Section title={current ? edit : add}>
          <form
            key={current?.id ?? "new"}
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget),
                field = (k: string) => String(data.get(k) ?? "").trim();
              const name = field("name"),
                site = { lat: field("lat"), lon: field("lon"), height: field("height"), mode: "unknown" };
              let saved = false;
              void run(
                async () => {
                  if (!current) {
                    // One press tests and saves, stopping to show the result when the test fails.
                    const checked = test?.ok ? test : await api.testAddress(addr.trim());
                    show(checked);
                    if (!checked.ok || checked.duplicateOf) return;
                    // A rounded position would put the map about 1 km off, so offer the location fields once.
                    if (checked !== test && checked.check?.receiverPosition === "rounded") return;
                    const added = await api.addStation({ name, address: addr.trim() });
                    // Selecting redraws this page, so the location is saved first.
                    if (site.lat || site.height) {
                      const r = await fetch("/api/fleet/profile?id=" + added.id, {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify(site),
                      });
                      if (!r.ok) {
                        set(null);
                        throw Error(t("Station added, but its location was not saved. Enter it in Equipment.",
                          "أُضيفت المحطة ولم يُحفظ موقعها. أدخله في صفحة المعدات.",
                          "Station ajoutée, mais sa position n’est pas enregistrée. Saisissez-la dans Équipement."));
                      }
                    }
                    saved = true;
                    selectStation(added.id);
                  } else {
                    const f = current.feeds[0]!;
                    if (addr.trim() !== f.address) await api.readdressFeed(current.id, f.type, addr.trim());
                    if (name !== current.name) await api.renameStation(current.id, name);
                    saved = true;
                  }
                },
                () => { if (saved) set(null); },
              );
            }}
          >
            <label>
              {t("Station name", "اسم المحطة", "Nom de la station")}
              <input name="name" defaultValue={current?.name} maxLength={40} required />
            </label>
            <label>
              {t("Receiver address", "عنوان المستقبِل", "Adresse du récepteur")}
              <input
                dir="ltr"
                required
                value={addr}
                disabled={busy}
                placeholder="192.0.2.10"
                aria-describedby="address-result"
                onChange={(e) => {
                  address(e.target.value);
                  show(null);
                }}
              />
            </label>
            <AddressHelp />
            {test && (
              <p className="full" id="address-result" role="status">
                {test.ok
                  ? t("Feed available", "المصدر متاح", "Flux disponible")
                  : noPosition(test)
                    ? t("The receiver answered, but its location isn’t set. Set the latitude and longitude in the receiver’s own settings, then test again.", "المستقبِل يعمل لكن موقعه غير محدد. أدخل خط العرض وخط الطول في إعدادات المستقبِل نفسه ثم أعد الاختبار.", "Le récepteur répond, mais son emplacement n’est pas défini. Saisissez la latitude et la longitude dans ses réglages, puis réessayez.")
                    : t(
                      "No receiver answered with fresh data. Check that the address opens in this computer’s browser and that the receiver is on. On a WB200, turn on Graphs Switch.",
                      "لم يصل رد ببيانات حديثة. تأكد أن العنوان يفتح في متصفح هذا الجهاز وأن المستقبِل يعمل. في WB200 فعّل Graphs Switch.",
                      "Aucun récepteur n’a répondu avec des données récentes. Vérifiez que l’adresse s’ouvre dans le navigateur de cet ordinateur et que le récepteur est allumé. Sur un WB200, activez Graphs Switch.",
                    )}{" "}
                {test.check && (
                  <>
                    <br />
                    <bdi>
                      {test.check.location} · {test.check.format} ·{" "}
                      {test.check.sourceTime ? Math.round(Date.now() / 1000 - test.check.sourceTime) + " s" : "—"}
                    </bdi>
                    <br />
                    <bdi>
                      aircraft.json ✓ · receiver.json {test.check.receiverPosition === "missing" ? "—" : "✓"} · stats.json{" "}
                      {test.check.statsAvailable ? "✓" : "—"}
                    </bdi>
                  </>
                )}
                {test.tried.map((v, i) => (
                  <span className="endpoint" key={i} dir="ltr">
                    {v.ok ? "✓" : "—"} {v.location}
                  </span>
                ))}
                {test.duplicateOf && t("Already added", "مضاف مسبقًا", "Déjà ajouté")}
              </p>
            )}
            {!current && test?.ok && (
              <fieldset className="full siteFields">
                <legend>{t("Location for the 3D map", "الموقع للخارطة ثلاثية الأبعاد", "Position pour la carte 3D")}</legend>
                <p className="hint">
                  {test.check?.receiverPosition === "exact"
                    ? t("The receiver already reports its position. Leave latitude and longitude empty.",
                        "يرسل المستقبِل موقعه تلقائيًا. اترك خط العرض وخط الطول فارغين.",
                        "Le récepteur indique déjà sa position. Laissez latitude et longitude vides.")
                    : test.check?.receiverPosition === "rounded"
                      ? t("The receiver reports a position rounded to about 1 km. Enter the exact one for a correct map.",
                          "يرسل المستقبِل موقعًا مقرّبًا لنحو 1 كم. أدخل الموقع الدقيق لتظهر الخارطة صحيحة.",
                          "Le récepteur donne une position arrondie à 1 km. Saisissez la position exacte.")
                      : t("The receiver does not report a position. Enter it to use the maps.",
                          "لا يرسل المستقبِل موقعه. أدخله لاستخدام الخرائط.",
                          "Le récepteur n’indique pas sa position. Saisissez-la pour utiliser les cartes.")}{" "}
                  {t("Stored only on this computer.", "يُحفظ على هذا الجهاز فقط.", "Conservée uniquement sur cet ordinateur.")}
                </p>
                <div className="inline wrap">
                  <label>{t("Latitude", "خط العرض", "Latitude")}
                    <input name="lat" dir="ltr" type="number" step="any" min={-90} max={90} placeholder="51.4769" required={pair}
                      onChange={(e) => setLat(e.target.value)} /></label>
                  <label>{t("Longitude", "خط الطول", "Longitude")}
                    <input name="lon" dir="ltr" type="number" step="any" min={-180} max={180} placeholder="-0.0005" required={pair}
                      onChange={(e) => setLon(e.target.value)} /></label>
                  <label>{t("Antenna height above ground · m", "ارتفاع الهوائي عن الأرض · م", "Hauteur d’antenne · m")}
                    <input name="height" dir="ltr" type="number" step="any" min={0} max={1000} placeholder="6" /></label>
                </div>
              </fieldset>
            )}
            <div className="inline wrap full">
              <button
                type="button"
                className="secondary"
                disabled={busy || !addr}
                onClick={() => void run(async () => show(await api.testAddress(addr.trim(), current?.id)))}
              >
                {t("Test connection", "اختبار الاتصال", "Tester la connexion")}
              </button>
              <button className="primary" disabled={busy || (!current && !!test?.duplicateOf)}>
                {busy ? t("Checking…", "جارٍ التحقق…", "Vérification…")
                  : current || test?.ok ? t("Save", "حفظ", "Enregistrer")
                  : t("Test and add", "اختبار وإضافة", "Tester et ajouter")}
              </button>
              <button type="button" className="secondary" onClick={() => set(null)}>
                {t("Cancel", "إلغاء", "Annuler")}
              </button>
            </div>
          </form>
        </Section>
      )}
      {list.stations.map((s) => {
        const f = s.feeds[0]!,
          paused = f.state === "paused";
        const status = paused
          ? t("Paused", "متوقفة", "En pause")
          : f.feed.ok
            ? t("Connected", "متصلة", "Connectée")
            : t("No feed", "انقطع الاتصال", "Sans flux");
        return (
          <Section
            key={s.id}
            title={
              <span className="inline">
                <RadioTower size={18} />
                {s.name}
              </span>
            }
            sub={s.demo ? t("Demo", "تجريبية", "Démonstration") : f.software}
            action={
              <span className={"state " + (f.feed.ok ? "ok" : "warn")}>
                <i />
                {status}
              </span>
            }
          >
            <div className="kv">
              {t("Source", "المصدر", "Source")}
              <bdi>{f.address}</bdi>
            </div>
            <div className="kv">
              {t("Format", "الصيغة", "Format")}
              <bdi>{f.format ?? "—"}</bdi>
            </div>
            <div className="kv">
              {t("Storage", "التخزين", "Stockage")}
              <bdi>{n(f.diskBytes / 1048576, 2)} MB</bdi>
            </div>
            <div className="kv">
              {t("Transfer", "معدل النقل", "Transfert")}
              <bdi>{f.bytesPerSecond === null ? "—" : n(f.bytesPerSecond / 1024, 1) + " KB/s"}</bdi>
            </div>
            <div className="inline wrap actions">
              <button
                className="primary"
                onClick={() => {
                  selectStation(s.id);
                  go("live");
                }}
              >
                {s.id === station.id
                  ? t("Open live coverage", "فتح التغطية", "Ouvrir le direct")
                  : t("Select", "اختيار", "Sélectionner")}
              </button>
              {!list.locked && (
                <>
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() => {
                      if (
                        paused ||
                        confirm(
                          t(
                            "Pause recording? This creates a gap.",
                            "إيقاف التسجيل مؤقتًا؟ سيظهر انقطاع في السجل.",
                            "Suspendre l’enregistrement ? Cela créera une lacune.",
                          ),
                        )
                      )
                        void run(() => (paused ? api.resumeFeed(s.id, f.type) : api.pauseFeed(s.id, f.type)));
                    }}
                  >
                    {paused ? <Play /> : <Pause />}
                    {paused ? t("Resume", "استئناف", "Reprendre") : t("Pause", "إيقاف مؤقت", "Suspendre")}
                  </button>
                  {s.demo && (
                    <button className="secondary" disabled={busy} onClick={() => void run(() => api.removeDemo())}>
                      {t("Remove demo stations", "إزالة المحطات الافتراضية", "Supprimer les stations de démonstration")}
                    </button>
                  )}
                  {!s.pinned && !s.demo && (
                    <>
                      <button className="secondary" onClick={() => open(s)}>
                        <Pencil />
                        {edit}
                      </button>
                      <button
                        disabled={busy}
                        className="secondary"
                        onClick={() => {
                          if (confirm(t(
                            "Archive and stop recording? All recorded data will be kept.",
                            "أرشفة المحطة وإيقاف تسجيلها؟ سيبقى سجلها محفوظًا.",
                            "Archiver et arrêter l’enregistrement ? Toutes les données seront conservées."
                          ) + " " + s.name))
                            void run(
                              () => api.removeStation(s.id),
                              () => set(null),
                            );
                        }}
                      >
                        <Archive />
                        {archive}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </Section>
        );
      })}
      {!mask && archiveError && <p className="notice">{t("Archive unavailable.", "الأرشيف غير متاح.", "Archives indisponibles.")}</p>}
      {!mask && archives.length > 0 && (
        <Section title={t("Archived stations", "المحطات المؤرشفة", "Stations archivées")}
          sub={t("Restoring resumes the former recording state. Deleting an archive permanently erases its data.",
            "تستعيد المحطة حالتها السابقة عند الاسترجاع. حذف الأرشيف يمحو بياناتها نهائيًا.",
            "La restauration rétablit l’état précédent. Supprimer une archive efface définitivement ses données.")}>
          {archives.map(a => (
            <div className="kv wrap" key={a.id}>
              <div><strong dir="auto">{a.name}</strong> <bdi>{time(a.time, "both")} · {n(a.bytes / 1048576, 2)} MiB</bdi></div>
              {!list.locked && <div className="inline wrap">
                <button disabled={busy} className="secondary" onClick={() => void run(() => archiveAction(a.id))}>
                  <ArchiveRestore />{t("Restore", "استعادة", "Restaurer")}
                </button>
                <button disabled={busy} className="secondary red" onClick={() => {
                  const phrase = "DELETE " + a.name;
                  const answer = prompt(t("Permanently erase the station’s history? This cannot be undone. Type",
                    "محو سجل المحطة نهائيًا؟ لا يمكن التراجع. اكتب",
                    "Effacer définitivement l’historique ? Action irréversible. Saisissez") + "\n" + phrase);
                  if (answer === phrase) void run(() => archiveAction(a.id, answer));
                }}>
                  <Trash2 />{t("Delete permanently", "حذف نهائي", "Supprimer définitivement")}
                </button>
              </div>}
            </div>
          ))}
        </Section>
      )}
      {list.saving && (
        <Section title={t("Recorder storage", "مساحة المسجّل", "Disque de l’enregistreur")}>
          <div className="kv">
            {t("Free space", "المساحة المتاحة", "Disponible")}
            <bdi>
              {n(list.saving.freeBytes / 1073741824, 1)} GB / {n(list.saving.totalBytes / 1073741824, 1)} GB
            </bdi>
          </div>
          <div className="kv">
            {t("Saving stops below", "حد توقف الحفظ", "Seuil d’arrêt")}
            <bdi>{n(list.saving.floorBytes / 1073741824, 1)} GB</bdi>
          </div>
        </Section>
      )}
    </>
  );
}
export function Settings() {
  const { t, lang, language, dark, toggleTheme, unit, setUnit, zone, hidePlanes, togglePlanes, list, go, mask } = useLab();
  const label = t("Language", "اللغة", "Langue"),
    distance = t("Distance", "المسافة", "Distance"),
    appearance = t("Appearance", "المظهر", "Apparence");
  return (
    <>
      <Section
        title={t("On this device", "على هذا الجهاز", "Sur cet appareil")}
        sub={t(
          "Preferences are saved in this browser.",
          "تُحفظ التفضيلات في هذا المتصفح.",
          "Préférences enregistrées dans ce navigateur.",
        )}
      >
        <div className="kv">
          {label}
          <Seg<Language>
            value={lang}
            label={label}
            onChange={language}
            items={[
              ["en", "English"],
              ["ar", "العربية"],
              ["fr", "Français"],
            ]}
          />
        </div>
        <div className="kv">
          {appearance}
          <button className="secondary" onClick={toggleTheme}>
            {dark ? t("Use light theme", "المظهر الفاتح", "Mode clair") : t("Use dark theme", "المظهر الداكن", "Mode sombre")}
          </button>
        </div>
        <div className="kv">
          {distance}
          <Seg
            value={unit}
            onChange={setUnit}
            label={distance}
            items={[
              ["km", "km"],
              ["nm", "NM"],
              ["mi", "mi"],
            ]}
          />
        </div>
        <label className="kv">
          {t("Hide individual aircraft", "إخفاء تفاصيل الطائرات", "Masquer les avions individuels")}
          <input
            type="checkbox"
            checked={!list.showAircraft || hidePlanes}
            disabled={!list.showAircraft}
            onChange={togglePlanes}
          />
        </label>
        <div className="kv">
          {t("Browser alerts", "تنبيهات المتصفح", "Notifications navigateur")}
          <button className="secondary" onClick={() => go("alerts")}>
            {t("Manage alerts", "إدارة التنبيهات", "Gérer les alertes")}
          </button>
        </div>
      </Section>
      <OwnerSettings />
      <Section title={t("About this edition", "عن هذه النسخة", "À propos de cette version")}>
        <div className="kv">
          {t("Recorder time zone", "توقيت المسجّل", "Fuseau de l’enregistreur")}
          <bdi>{zone}</bdi>
        </div>
        <p className="hint">
          {t(
            "Independent local edition based on Coverage Lab. Includes software developed by Wingbits, © 2026 Wingbits, Apache 2.0. Only the collector reads receiver data. Suggestions do not change gain.",
            "نسخة محلية مستقلة مبنية على Coverage Lab وتتضمن برمجيات طورتها Wingbits، حقوق 2026 وفق Apache 2.0. يقرأ المسجّل البيانات دون تطبيق توصيات الكسب.",
            "Édition locale indépendante de Coverage Lab. Inclut des logiciels développés par Wingbits, © 2026 Wingbits, Apache 2.0. Les suggestions ne modifient pas le gain.",
          )}
        </p>
        {!mask && <a className="link actions" href="/?classic=1" target="_blank" rel="noreferrer">
          {t(
            "Original advanced tools (English)",
            "الأدوات الأصلية المتقدمة (الإنجليزية)",
            "Outils avancés d’origine (anglais)",
          )}
          <ArrowUpRight size={16} />
        </a>}
      </Section>
    </>
  );
}
