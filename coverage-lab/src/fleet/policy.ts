import type { Feed } from "../stations/feed.ts";
import type { Finding, Incident } from "../server/monitor.ts";
import { setting } from "./tracks.ts";
import { median } from "../server/analysis.ts";
import { execFile } from "node:child_process";
import { createTransport } from "nodemailer";
export const kinds = [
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
export const policyDefaults = {
  enabled: [...kinds] as string[],
  sensitivity: 1,
  hold: 0,
  quietFrom: "",
  quietTo: "",
  channels: [] as string[],
  schedule: "off",
  hour: 7,
};
export type Policy = typeof policyDefaults;
function configured(channel: string) {
  try {
    notificationPayload(channel, "", process.env);
    return true;
  } catch {
    return false;
  }
}
export const channelState = () => ({
  windows: process.platform === "win32",
  discord: configured("discord"),
  telegram: configured("telegram"),
  email: configured("email"),
});
export const policy = (feed: Feed) => setting(feed.store.db, "policy", policyDefaults);
export function night(min: string, p: Policy) {
  const a = p.quietFrom,
    b = p.quietTo;
  return !!a && !!b && (a < b ? min >= a && min < b : min >= a || min < b) && a !== b;
}
export function validatePolicy(v: unknown): Policy {
  const p = v as Policy;
  if (
    !p ||
    !Array.isArray(p.enabled) ||
    !Array.isArray(p.channels) ||
    !p.enabled.every((x) => kinds.includes(x as (typeof kinds)[number])) ||
    !p.channels.every((x) => Object.hasOwn(channelState(), x)) ||
    ![0, 20, 60, 120, 300, 600].includes(p.hold) ||
    ![0.8, 1, 1.2].includes(p.sensitivity) ||
    ![p.quietFrom, p.quietTo].every((x) => typeof x === "string" && (!x || /^([01]\d|2[0-3]):[0-5]\d$/.test(x))) ||
    !["off", "daily", "weekly", "monthly"].includes(p.schedule) ||
    !Number.isInteger(p.hour) ||
    p.hour < 0 ||
    p.hour > 23
  )
    throw Error("policy");
  const { enabled, sensitivity, hold, quietFrom, quietTo, channels, schedule, hour } = p;
  return { enabled, sensitivity, hold, quietFrom, quietTo, channels, schedule, hour };
}
export function evidence(feed: Feed, t: number, sensitivity: number): Finding[] {
  const rows = feed.history.receiverMinutes(t - 3900, t + 1).filter((r) => (r.aircraftWithPos ?? 0) >= 5);
  const recent = rows.slice(-3),
    prior = rows.slice(0, -3),
    out: Finding[] = [];
  if (prior.length < 12 || t - recent[2]!.time > 100 || recent[2]!.time - recent[0]!.time > 150) return out;
  type Row = (typeof rows)[number];
  function compare(kind: Finding["kind"], value: (r: Row) => number | null, bad: (v: number, b: number) => boolean) {
    const vals = prior.map(value).filter((v) => v !== null);
    if (vals.length < 12) return;
    const a = median(vals)!;
    const b = recent.map(value);
    if (b.every((v) => v !== null && bad(v, a))) out.push({ kind, baseline: a, current: median(b)! });
  }
  const traffic = median(prior.map((r) => r.aircraftWithPos))!;
  if (recent.every((r) => r.aircraftWithPos! >= traffic * 0.65 && r.aircraftWithPos! <= traffic * 1.6)) {
    compare(
      "messages",
      (r) => (r.messagesValid === null ? null : r.messagesValid / 60),
      (v, b) => b >= 10 && v < b * 0.5 * sensitivity,
    );
    compare(
      "range",
      (r) => (r.maxDistanceM === null ? null : r.maxDistanceM / 1000),
      (v, b) => b >= 80 && v < b * 0.6 * sensitivity,
    );
  }
  compare(
    "gain",
    (r) => r.gainDb,
    (v, b) => Math.abs(v - b) >= 8 / sensitivity,
  );
  compare(
    "overload",
    (r) =>
      r.messagesValid && r.messagesValid >= 500 && r.strongSignals !== null
        ? (100 * r.strongSignals) / r.messagesValid
        : null,
    (v, b) => v >= 10 / sensitivity && v > b + 4,
  );
  return out;
}
export class Gate {
  starts = new Map<string, number>();
  apply(list: Finding[], p: Policy, t: number) {
    const filtered = list.filter((f) => p.enabled.includes(f.kind)),
      keep = new Set<string>();
    const active = filtered.filter((f) => {
      const k = f.kind + String(f.dir ?? "");
      keep.add(k);
      if (!this.starts.has(k)) this.starts.set(k, t);
      return t - this.starts.get(k)! >= p.hold;
    });
    for (const k of this.starts.keys()) if (!keep.has(k)) this.starts.delete(k);
    return active;
  }
}
type DeliveryEnvironment = Partial<
  Record<
    "CL_SMTP_URL" | "CL_EMAIL_FROM" | "CL_EMAIL_TO" | "CL_DISCORD_URL" | "CL_TELEGRAM_TOKEN" | "CL_TELEGRAM_CHAT",
    string
  >
>;
export function notificationPayload(channel: string, message: string, env: DeliveryEnvironment) {
  if (channel === "windows") {
    const xml =
      '<toast><visual><binding template="ToastGeneric"><text>Coverage Lab</text><text>' +
      message.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") +
      "</text></binding></visual></toast>";
    return { kind: "windows", xml } as const;
  }
  if (
    channel === "email" &&
    env.CL_SMTP_URL &&
    /^smtps?:\/\//i.test(env.CL_SMTP_URL) &&
    env.CL_EMAIL_FROM &&
    env.CL_EMAIL_TO
  ) {
    return {
      kind: "email",
      smtp: env.CL_SMTP_URL,
      mail: { from: env.CL_EMAIL_FROM, to: env.CL_EMAIL_TO, subject: "Coverage Lab", text: message },
    } as const;
  }
  if (
    channel === "discord" &&
    env.CL_DISCORD_URL &&
    /^https:\/\/(?:canary\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9._-]+(?:\?[^#]*)?$/.test(
      env.CL_DISCORD_URL,
    )
  ) {
    return {
      kind: "discord",
      url: env.CL_DISCORD_URL,
      json: JSON.stringify({ content: message, allowed_mentions: { parse: [] } }),
    } as const;
  }
  if (
    channel === "telegram" &&
    env.CL_TELEGRAM_TOKEN &&
    /^\d+:[A-Za-z0-9_-]+$/.test(env.CL_TELEGRAM_TOKEN) &&
    env.CL_TELEGRAM_CHAT
  ) {
    return {
      kind: "telegram",
      url: "https://api.telegram.org/bot" + env.CL_TELEGRAM_TOKEN + "/sendMessage",
      json: JSON.stringify({ chat_id: env.CL_TELEGRAM_CHAT, text: message }),
    } as const;
  }
  throw Error("Unconfigured notification channel");
}

type WebPayload = Extract<ReturnType<typeof notificationPayload>, { kind: "discord" | "telegram" }>;
export async function deliverWeb(payload: WebPayload, send: typeof fetch) {
  const res = await send(payload.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: payload.json,
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!res.ok) throw Error("Delivery failed");
  if (payload.kind === "telegram" && ((await res.json()) as { ok?: unknown })?.ok !== true)
    throw Error("Delivery was not acknowledged");
  if (payload.kind === "discord") await res.body?.cancel();
}

// This path cannot read credentials or perform an outbound delivery. It exercises
// the same encoding as real channels with an in-memory webhook and MIME stream.
export async function localChannelCheck(channel: string) {
  const message = "Coverage Lab · Test <QA> & @everyone";
  const p = notificationPayload(channel, message, {
    CL_SMTP_URL: "smtp://example.invalid",
    CL_EMAIL_FROM: "sender@example.invalid",
    CL_EMAIL_TO: "recipient@example.invalid",
    CL_DISCORD_URL: "https://discord.com/api/webhooks/1/unused",
    CL_TELEGRAM_TOKEN: "1:unused",
    CL_TELEGRAM_CHAT: "test-only",
  });
  if (p.kind === "windows")
    return p.xml.startsWith("<toast>") && p.xml.endsWith("</toast>") && p.xml.includes("&lt;QA&gt; &amp;");
  if (p.kind === "email") {
    const mail = createTransport({ streamTransport: true, buffer: true, newline: "unix" });
    const built = await mail.sendMail({ ...p.mail, disableFileAccess: true, disableUrlAccess: true });
    const mime = built.message.toString("utf8");
    return (
      mime.includes("Subject: Coverage Lab") && mime.includes("recipient@example.invalid") && mime.includes("text/plain")
    );
  }
  let received = false;
  await deliverWeb(p, async (url, options) => {
    const b = JSON.parse(String(options?.body));
    received =
      url === p.url &&
      options?.method === "POST" &&
      options.redirect === "error" &&
      (p.kind === "discord"
        ? b.content === message && b.allowed_mentions?.parse?.length === 0
        : b.text === message && b.chat_id === "test-only");
    return p.kind === "discord" ? new Response(null, { status: 204 }) : Response.json({ ok: true });
  });
  return received;
}

export async function dispatch(channel: string, message: string) {
  const p = notificationPayload(channel, message, process.env);
  if (p.kind === "windows") {
    if (process.platform !== "win32" || !process.env.SystemRoot) throw Error("Desktop notifications unavailable");
    const code =
      "$ErrorActionPreference='Stop';[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]>$null;[Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]>$null;$xml=New-Object Windows.Data.Xml.Dom.XmlDocument;$xml.LoadXml($env:CL_LOCAL_MESSAGE);[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Coverage Lab').Show([Windows.UI.Notifications.ToastNotification]::new($xml))";
    const root = process.env.SystemRoot;
    await new Promise<void>((ok, fail) =>
      execFile(
        root + "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", code],
        {
          windowsHide: true,
          timeout: 12000,
          env: {
            SystemRoot: root,
            WINDIR: root,
            USERPROFILE: process.env.USERPROFILE,
            LOCALAPPDATA: process.env.LOCALAPPDATA,
            APPDATA: process.env.APPDATA,
            TEMP: process.env.TEMP,
            CL_LOCAL_MESSAGE: p.xml,
          },
        },
        (err) => (err ? fail(err) : ok()),
      ),
    );
  } else if (p.kind === "email") {
    const mail = createTransport(p.smtp);
    try {
      await mail.sendMail({ ...p.mail, disableFileAccess: true, disableUrlAccess: true });
    } finally {
      mail.close();
    }
  } else await deliverWeb(p, fetch);
}
export function broadcast(
  p: Policy,
  events: Incident[],
  t: number,
  zone: string,
  label: string,
  onFailure: (c: string) => void,
  onSuccess?: (c: string) => void,
) {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(t * 1000);
  if (night(time, p)) return;
  const lines = events
    .filter((e) => e.start === t || e.end === t)
    .map(
      (e) =>
        (e.end ? "Recovered" : "Alert") +
        " · " +
        e.kind +
        (e.dir !== undefined ? " " + ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][e.dir] : ""),
    );
  if (!lines.length) return;
  for (const ch of new Set(p.channels))
    void dispatch(ch, "Coverage Lab · " + label + " · " + lines.join(", ")).then(
      () => onSuccess?.(ch),
      () => onFailure(ch),
    );
}
