import { useState } from "react";
import { get, More, Section, useLab, useResource } from "./shared.tsx";
import type { ReportIndex } from "../../../src/fleet/documents.ts";

async function submit(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(70000),
  });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}

export function ReportFiles() {
  const { station } = useLab();
  return <Files key={station.id} />;
}
function Files() {
  const { station, list, mask, t, n, time } = useLab();
  const suffix = "?id=" + encodeURIComponent(station.id) + (mask ? "&mask=1" : "");
  const url = "/api/fleet/files" + suffix;
  const rows = useResource(url, (s) => get<ReportIndex>(url, s), 60000);
  const [kind, setKind] = useState("daily"),
    [archived, toggle] = useState(false);
  const [status, set] = useState<"idle" | "busy" | "ok" | "error">("idle");
  const [visible, more] = useState(10);
  const editable = !list.locked && !mask;
  const labels: Record<string, string> = {
    daily: t("Daily", "يومي", "Quotidien"),
    weekly: t("Weekly", "أسبوعي", "Hebdomadaire"),
    monthly: t("Monthly", "شهري", "Mensuel"),
    off: t("Off", "متوقف", "Arrêt"),
  };
  const reports = rows.data?.files.filter((f) => f.archived === archived) ?? [];
  async function change(body: object) {
    set("busy");
    try {
      await submit(url, body);
      rows.reload();
      set("ok");
    } catch {
      set("error");
    }
  }
  return (
    <Section
      title={t("Saved report files", "ملفات التقارير المحفوظة", "Rapports enregistrés")}
      action={<More page="alerts" text={t("Schedule", "الجدولة", "Planifier")} />}
      sub={t(
        "Private summaries · HTML and PDF · English · UTC",
        "ملخصات بلا معرّفات · HTML وPDF · بالإنجليزية وتوقيت UTC",
        "Synthèses anonymisées · HTML et PDF · anglais · UTC",
      )}
    >
      <p className="hint">
        {t(
          "Automatic reports follow recorder time and catch up missed periods after restart. Only saved measurements are included. Archiving keeps both files and the underlying history.",
          "تعتمد الجدولة توقيت المسجّل وتُستدرك الفترات الفائتة بعد إعادة التشغيل. تُعرض القياسات المحفوظة فقط. تحتفظ الأرشفة بالملفين وبالسجل الأصلي.",
          "Les rapports suivent l’heure du serveur et rattrapent les périodes manquées au redémarrage. L’archivage conserve les deux fichiers et l’historique.",
        )}
      </p>
      {rows.data && (
        <div className="inline wrap">
          <b>
            {t("Schedule", "الجدولة", "Planification")} · {labels[rows.data.cadence]}
            {rows.data.cadence !== "off" && <bdi> {String(rows.data.hour).padStart(2, "0")}:00</bdi>}
          </b>
          <label>
            <input type="checkbox" checked={archived} onChange={(e) => toggle(e.target.checked)} />{" "}
            {t("Archived", "المؤرشفة", "Archives")}
          </label>
        </div>
      )}
      {editable && (
        <div className="inline wrap">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            aria-label={t("Completed period", "الفترة المكتملة", "Période close")}
          >
            {["daily", "weekly", "monthly"].map((v) => (
              <option key={v} value={v}>
                {labels[v]}
              </option>
            ))}
          </select>
          <button className="primary" disabled={status === "busy"} onClick={() => void change({ action: "latest", kind })}>
            {t("Save last closed period", "حفظ آخر فترة مكتملة", "Enregistrer la dernière période close")}
          </button>
        </div>
      )}
      <div role="status" className="hint">
        {status === "busy"
          ? t("Saving…", "جارٍ الحفظ…", "Enregistrement…")
          : status === "error" || rows.error
            ? t(
                "Unavailable. Check free space and permissions, then retry.",
                "تعذّر التنفيذ. افحص المساحة والصلاحيات ثم أعد المحاولة.",
                "Vérifiez l’espace disponible et les droits puis réessayez.",
              )
            : status === "ok"
              ? t(
                  "Saved locally. Existing periods are kept once.",
                  "حُفظ محليًا دون تكرار الفترة.",
                  "Enregistré localement sans doublon.",
                )
              : null}
      </div>
      {rows.data && !reports.length && (
        <p className="hint">{t("No files in this view.", "لا توجد ملفات في هذا العرض.", "Aucun fichier dans cette vue.")}</p>
      )}
      {reports.slice(0, visible).map((f) => {
        const href = "/api/fleet/file" + suffix + "&key=" + encodeURIComponent(f.key);
        return (
          <div key={f.key} className="kv" style={{ flexWrap: "wrap", gap: 10 }}>
            <div>
              <b>{labels[f.kind]}</b> · {time(f.start, "date")} – {time(f.end - 1, "date")}
              <div className="hint">
                {t("Valid blocks", "الكتل الصالحة", "Blocs valides")}{" "}
                <bdi>
                  {n(f.valid)} / {n(f.expected)}
                </bdi>{" "}
                · {n(f.bytes / 1024, 1)} KiB
              </div>
            </div>
            <div className="inline wrap">
              {f.bytes > 0 && (
                <>
                  <a className="link" target="_blank" rel="noreferrer" href={href + "&format=html&preview=1"}>
                    {t("Preview", "معاينة", "Aperçu")}
                  </a>
                  <a className="link" href={href + "&format=html"} download>
                    HTML
                  </a>
                  <a className="link" href={href + "&format=pdf"} download>
                    PDF
                  </a>
                </>
              )}
              {editable && (
                <>
                  <button
                    className="link"
                    disabled={status === "busy"}
                    onClick={() => void change({ action: "rebuild", key: f.key })}
                  >
                    {t("Rebuild files", "إعادة إنشاء الملفات", "Recréer")}
                  </button>
                  <button
                    className="link"
                    disabled={status === "busy"}
                    onClick={() => void change({ action: "archive", key: f.key, archived: !archived })}
                  >
                    {archived ? t("Restore", "استعادة", "Restaurer") : t("Archive", "أرشفة", "Archiver")}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
      {reports.length > visible && (
        <button className="link" onClick={() => more(visible + 10)}>
          {t("Show more", "عرض المزيد", "Afficher plus")}
        </button>
      )}
    </Section>
  );
}

export function ChannelCheck() {
  const { station, t, mask, list } = useLab();
  const [busy, setBusy] = useState(""),
    [results, set] = useState<Record<string, boolean>>({});
  if (mask || list.locked) return null;
  const channels = {
    windows: t("Windows desktop", "سطح مكتب ويندوز", "Bureau Windows"),
    discord: "Discord",
    telegram: "Telegram",
    email: t("Email", "البريد الإلكتروني", "E-mail"),
  };
  async function check(channel: string) {
    setBusy(channel);
    try {
      const r = await submit("/api/fleet/channel-check?id=" + encodeURIComponent(station.id), { channel });
      set((v) => ({ ...v, [channel]: r?.ok === true }));
    } catch {
      set((v) => ({ ...v, [channel]: false }));
    } finally {
      setBusy("");
    }
  }
  return (
    <Section
      title={t("Local notification checks", "فحص قنوات التنبيه محليًا", "Tests locaux des notifications")}
      sub={t(
        "Simulate payloads with test credentials. No messages leave this device. These checks do not prove delivery.",
        "محاكاة محتوى التنبيه ببيانات اختبار. لن تُرسل أي رسالة ولن يظهر إشعار على سطح المكتب. نجاح الفحص لا يؤكد التوصيل.",
        "Simulation avec des identifiants fictifs. Aucun envoi réel ni notification système. La réception reste à vérifier.",
      )}
    >
      {Object.entries(channels).map(([key, title]) => (
        <div key={key} className="kv" style={{ flexWrap: "wrap" }}>
          <b>{title}</b>
          <div className="inline wrap">
            <span role="status">
              {results[key] === true
                ? t("Simulation passed", "نجحت المحاكاة", "Simulation réussie")
                : results[key] === false
                  ? t("Check failed", "تعذّر الفحص", "Échec")
                  : null}
            </span>
            <button className="link" disabled={!!busy} onClick={() => void check(key)}>
              {busy === key ? "…" : t("Test locally", "اختبار محلي", "Simuler")}
            </button>
          </div>
        </div>
      ))}
    </Section>
  );
}
