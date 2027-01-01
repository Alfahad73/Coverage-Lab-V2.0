import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { Section, translator, useLab, useSaved, type Language, type Translate } from "./shared.tsx";
import "./owner.css";

interface Status {
  enabled: boolean;
  signedIn: boolean;
  remote: boolean;
  canDisable: boolean;
  canConfigure: boolean;
  sessions: number;
  expires?: number;
}
const Owner = createContext<Status | undefined>(undefined);
async function submit(action: string, input: Record<string, string>, t: Translate) {
  const r = await fetch("/api/access/" + action, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input),
  });
  if (!r.ok) {
    if (r.status === 429) return t("Please wait one minute.", "انتظر دقيقة ثم أعد المحاولة.", "Réessayez dans une minute.");
    return t("Request refused. Check your passphrase or sign in again.", "تعذّر التنفيذ. تحقّق من كلمة المرور أو سجّل الدخول مجددًا.", "Vérifiez la phrase secrète ou reconnectez-vous.");
  }
  return "";
}

function useOwnerAction(t: Translate) {
  const [error, fail] = useState(""), [busy, pending] = useState(false);
  async function act(action: string, input: Record<string, string> = {}) {
    pending(true);
    fail("");
    try {
      const error = await submit(action, input, t);
      if (error) fail(error);
      else {
        try { localStorage.setItem("cl.owner.changed", String(Date.now())); } catch {}
        location.reload();
      }
    } catch {
      fail(t("Recorder unavailable", "تعذّر الاتصال بالمسجّل", "Enregistreur indisponible"));
    } finally {
      pending(false);
    }
  }
  return { error, fail, busy, act };
}

function SignIn() {
  const [lang, language] = useSaved<Language>("language", "en", v => v === "en" || v === "ar" || v === "fr");
  const t = translator(lang);
  const { act, error, busy } = useOwnerAction(t);
  const pass = t("Owner passphrase", "كلمة مرور المالك", "Phrase secrète du propriétaire");
  return <main className="ownerGate" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
    <form onSubmit={e => {
      e.preventDefault();
      void act("login", { password: String(new FormData(e.currentTarget).get("password")) });
    }}>
      <div><span><LockKeyhole size={19} /> Coverage Lab</span>
        <select aria-label={t("Language", "اللغة", "Langue")} value={lang} onChange={e => language(e.target.value as Language)}>
          <option value="en">English</option><option value="ar">العربية</option><option value="fr">Français</option>
        </select>
      </div>
      <h1>{t("Sign in", "تسجيل الدخول", "Connexion")}</h1>
      <label>{pass}<input required name="password" autoComplete="current-password" type="password" /></label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{t("Continue", "متابعة", "Continuer")}</button>
    </form>
  </main>;
}

export function AccessGate({ children }: { children: ReactNode }) {
  const [status, set] = useState<Status>(), [error, fail] = useState(false);
  useEffect(() => {
    let active = true, busy = false, lastTouch = 0, expiry = 0;
    async function check(touch = false) {
      if (!active || busy) return;
      busy = true;
      try {
        const r = await fetch("/api/access/status", { cache: "no-store", signal: AbortSignal.timeout(5000),
          headers: touch ? { "x-cl-active": "1" } : {} });
        if (!r.ok) throw Error();
        const value = await r.json() as Status;
        if (active) {
          expiry = value.expires ?? 0;
          set(value);
          fail(false);
        }
      } catch {
        if (active) {
          fail(true);
          if (expiry && expiry <= Date.now()) set(undefined);
        }
      } finally {
        busy = false;
      }
    }
    const onActivity = () => {
      if (expiry && Date.now() - lastTouch > 60000) { lastTouch = Date.now(); void check(true); }
    };
    const resume = () => { if (document.visibilityState === "visible") void check(); };
    const storage = (e: StorageEvent) => {
      if (e.key === "cl.owner.changed" || e.key === "cl.studio.share") location.reload();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(() => void check(), 15000);
    void check();
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("storage", storage);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  if (!status) return error ? <main className="ownerGate"><p>Coverage Lab · Offline / غير متصل / Hors ligne</p></main> : null;
  if (!status.signedIn) return <SignIn />;
  return <Owner.Provider value={status}>{children}</Owner.Provider>;
}

export function OwnerSettings() {
  const status = useContext(Owner);
  const { t, mask } = useLab();
  const [open, change] = useState<"" | "password" | "disable">("");
  const { act, error, busy, fail } = useOwnerAction(t);
  if (!status) return null;
  const action = status.enabled ? t("Change passphrase", "تغيير كلمة المرور", "Changer la phrase secrète") :
    t("Require sign-in", "تفعيل تسجيل الدخول", "Activer la connexion");
  const disable = t("Disable local sign-in", "إلغاء تسجيل الدخول المحلي", "Désactiver la connexion locale");
  function submitForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const password = String(d.get("password") ?? "");
    if (open === "password" && password !== d.get("repeat")) {
      fail(t("Passphrases do not match.", "كلمتا المرور غير متطابقتين.", "Les phrases secrètes sont différentes."));
      return;
    }
    void act(open, { current: String(d.get("current") ?? ""), password });
  }
  return <Section title={<span className="inline"><ShieldCheck size={18} />
    {t("Access & sessions", "الوصول والجلسات", "Accès et sessions")}</span>}
    sub={status.remote ? t("Protected listener · authentication required", "اتصال محمي يتطلب تسجيل الدخول", "Accès protégé · connexion requise") :
      t("Local only · changing sign-in does not enable network access", "محلي فقط. تغيير تسجيل الدخول لا يفعّل الوصول الشبكي.", "Local uniquement · le réglage ne partage pas le service")}>
    <div className="kv">
      {t("Owner sign-in", "تسجيل دخول المالك", "Accès du propriétaire")}
      <strong>{status.enabled ? t("Enabled", "مفعّل", "Actif") : t("Off", "معطّل", "Inactif")}</strong>
    </div>
    {status.enabled && <>
      <div className="kv">{t("Sessions including this one", "عدد الجلسات بما فيها الحالية", "Sessions, celle-ci comprise")}<bdi>{status.sessions}</bdi></div>
      <p className="hint">{t("Expires after 30 minutes of inactivity or 12 hours. Changing the passphrase signs other sessions out.",
        "تنتهي الجلسة بعد 30 دقيقة بلا تفاعل أو 12 ساعة إجمالًا. يخرج تغيير كلمة المرور الجلسات الأخرى.",
        "Expiration après 30 min d’inactivité ou 12 h. Un changement de phrase ferme les autres sessions.")}</p>
    </>}
    <div className="inline wrap actions">
      {status.canConfigure && !mask && <button className="secondary" onClick={() => change("password")}>{action}</button>}
      {status.enabled && <>
        <button disabled={busy} className="secondary" onClick={() => void act("logout")}><LogOut />{t("Sign out", "خروج", "Se déconnecter")}</button>
        <button disabled={busy} className="secondary" onClick={() => void act("revoke")}>{t("Sign out everywhere", "خروج من كل الأجهزة", "Fermer toutes les sessions")}</button>
        {status.canDisable && !mask && <button className="secondary red" onClick={() => change("disable")}>{disable}</button>}
      </>}
    </div>
    {open && <form className="form" onSubmit={submitForm}>
      {status.enabled && <label className="full">{t("Current passphrase", "كلمة المرور الحالية", "Phrase actuelle")}
        <input required type="password" name="current" autoComplete="current-password" /></label>}
      {open === "password" && <>
        <label>{t("New passphrase · 15–128 characters", "كلمة مرور جديدة · 15 إلى 128 حرفًا", "Nouvelle phrase · 15 à 128 caractères")}
          <input required minLength={15} type="password" name="password" autoComplete="new-password" /></label>
        <label>{t("Repeat passphrase", "كرّر كلمة المرور", "Confirmer la phrase")}
          <input required type="password" name="repeat" autoComplete="new-password" /></label>
      </>}
      <div className="inline wrap full">
        <button disabled={busy} className="primary">{open === "password" ? action : disable}</button>
        <button type="button" className="secondary" onClick={() => change("")}>{t("Cancel", "إلغاء", "Annuler")}</button>
      </div>
    </form>}
    {error && <p role="alert" className="notice">{error}</p>}
  </Section>;
}
