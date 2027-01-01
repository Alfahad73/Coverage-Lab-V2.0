import { createHash, randomUUID } from "node:crypto";
import { mkdir, lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import type { ServerResponse } from "node:http";
import type { Feed } from "../stations/feed.ts";
import { calendar, DAY, type Report } from "../server/analysis.ts";
import { periodOf } from "../collector/periods.ts";
import { HttpError } from "../server/markers-api.ts";
import { isDemoAddress } from "../demo/source.ts";
import { policy, type Policy } from "./policy.ts";
import { put, setting } from "./tracks.ts";
import { measured } from "./field.ts";
import type { Job, Period, Rendered } from "./report-worker.ts";

type Kind = Period["kind"];
type Descriptor = { bytes: number; digest: string };
type RecordRow = Report & {
  kind?: Kind;
  files?: { html: Descriptor; pdf: Descriptor };
  archived?: boolean;
};
type Cursor = { zone: string; kind: Kind; end: number };
const cadence = (k: unknown): k is Kind => k === "daily" || k === "weekly" || k === "monthly";
const kindOf = (r: RecordRow) => r.kind ?? (r.weekly ? "weekly" : r.end - r.start > 2 * DAY ? "monthly" : "daily");
const key = (r: RecordRow) => kindOf(r) + "-" + r.start + "-" + r.end;
const archive = (feed: Feed) => setting<RecordRow[]>(feed.store.db, "scheduled", []);
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const missing = () => new HttpError(404, "report");
const inflight = new Set<string>();
const activeKey = (f: Feed) => f.store.db.name;

// Calendar boundaries follow the recorder, even over DST and fractional UTC offsets.
function containing(t: number, zone: string, kind: Kind) {
  if (kind !== "monthly") return calendar(t, zone, kind === "weekly");
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "2-digit" });
  let { start, end } = periodOf("day", t, zone);
  while (day.format(start * 1000) !== "01") start = periodOf("day", start - 1, zone).start;
  while (day.format(end * 1000) !== "01") end = periodOf("day", end + 1, zone).end;
  return { start, end };
}
export function previousWindow(t: number, zone: string, kind: Kind): Period {
  const end = containing(t, zone, kind).start;
  return { start: containing(end - 1, zone, kind).start, end, kind };
}
function initial(t: number, zone: string, kind: Kind): Cursor {
  const c = containing(t, zone, kind);
  const today = periodOf("day", t, zone).start;
  return { zone, kind, end: c.start === today ? today : c.end };
}
export function persistPolicy(feed: Feed, rule: Policy, t: number, zone: string) {
  const db = feed.store.db;
  db.transaction(() => {
    // Toggling a schedule off is intentional. Do not recreate periods during that gap.
    if (cadence(rule.schedule) && policy(feed).schedule !== rule.schedule)
      put(db, "reportsDue", initial(t, zone, rule.schedule));
    put(db, "policy", rule);
  })();
}

export function listDocuments(feed: Feed) {
  const p = policy(feed);
  return {
    cadence: p.schedule,
    hour: p.hour,
    files: archive(feed).map((r) => ({
      key: key(r),
      kind: kindOf(r),
      start: r.start,
      end: r.end,
      valid: r.valid,
      expected: r.expected,
      bytes: r.files ? r.files.pdf.bytes + r.files.html.bytes : 0,
      archived: !!r.archived,
    })),
  };
}
export type ReportIndex = ReturnType<typeof listDocuments>;

async function directory(feed: Feed, create: boolean) {
  const db = feed.store.db;
  if (!db.open || db.memory || !db.name) throw missing();
  const path = join(dirname(db.name), "reports");
  if (create)
    await mkdir(path, { mode: 0o700 }).catch((e) => {
      if (e.code !== "EEXIST") throw e;
    });
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) throw missing();
  return path;
}

async function saveFile(dir: string, name: string, bytes: Buffer): Promise<Descriptor> {
  const temp = join(dir, "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
    await rename(temp, join(dir, name));
  } finally {
    await unlink(temp).catch(() => {});
  }
  return { bytes: bytes.length, digest: digest(bytes) };
}

export async function readDocument(feed: Feed, id: string, format: "pdf" | "html") {
  const row = archive(feed).find((r) => key(r) === id);
  const meta = row?.files?.[format];
  if (!meta || !/^(?:daily|weekly|monthly)-\d+-\d+$/.test(id)) throw missing();
  const path = join(await directory(feed, false), id + "." + format);
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isFile() || stat.isSymbolicLink() || stat.size !== meta.bytes || stat.size > 5000000) throw missing();
  const bytes = await readFile(path);
  if (digest(bytes) !== meta.digest) throw missing();
  return bytes;
}
export async function sendDocument(feed: Feed, p: URLSearchParams, res: ServerResponse) {
  const format = p.get("format"),
    id = p.get("key") ?? "";
  if (format !== "pdf" && format !== "html") throw missing();
  const bytes = await readDocument(feed, id, format);
  const view = format === "html" && p.get("preview") === "1";
  res.writeHead(200, {
    "content-type": format === "pdf" ? "application/pdf" : "text/html; charset=utf-8",
    "content-disposition": (view ? "inline" : "attachment") + '; filename="coverage-' + id + "." + format + '"',
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy":
      "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  });
  res.end(bytes);
}

// Serialize heavyweight rendering across stations. The collector does not wait for this queue.
let renderQueue = Promise.resolve();
function render(job: Job): Promise<Rendered> {
  const result = renderQueue.then(
    () =>
      new Promise<Rendered>((done, fail) => {
        const worker = new Worker(
          new URL(import.meta.url.endsWith(".js") ? "./report-worker.js" : "./report-worker.ts", import.meta.url),
          {
            workerData: { receptionDocument: job },
            resourceLimits: { maxOldGenerationSizeMb: 384 },
          },
        );
        const timer = setTimeout(() => {
          void worker.terminate();
          fail(Error("Report rendering timeout"));
        }, 60000);
        worker.once("message", (v: Rendered | null) => (v ? done(v) : fail(Error("Report unavailable"))));
        worker.once("error", fail);
        worker.once("exit", () => {
          clearTimeout(timer);
          fail(Error("Report worker exited"));
        });
      }),
  );
  renderQueue = result.then(
    () => {},
    () => {},
  );
  return result;
}

async function materialize(feed: Feed, w: Period, rebuild = false) {
  const db = feed.store.db;
  const old = archive(feed).find((r) => r.start === w.start && r.end === w.end && kindOf(r) === w.kind);
  if (old?.files && !rebuild) return;
  const begin = performance.now();
  const data = await render({
    file: db.name,
    ...w,
    frozen: old,
    demo: typeof feed.status === "function" && isDemoAddress(feed.status().address),
  });
  const dir = await directory(feed, true);
  const fresh: RecordRow = { ...data.row, kind: w.kind };
  const name = key(fresh);
  if (!/^(daily|weekly|monthly)-\d+-\d+$/.test(name)) throw missing();
  fresh.files = {
    html: await saveFile(dir, name + ".html", Buffer.from(data.html)),
    pdf: await saveFile(dir, name + ".pdf", Buffer.from(data.pdf)),
  };
  // A crash before this point leaves the cursor unchanged. A retry atomically replaces the same paths.
  if (!db.open) throw missing();
  const saved = archive(feed).filter((r) => key(r) !== name);
  put(
    db,
    "scheduled",
    [fresh, ...saved].sort((a, b) => b.end - a.end || b.start - a.start),
  );
  measured(db, "report", performance.now() - begin);
}
async function exclusive(feed: Feed, fn: () => Promise<void>) {
  const id = activeKey(feed);
  if (inflight.has(id)) throw new HttpError(409, "busy");
  inflight.add(id);
  try {
    await fn();
  } finally {
    inflight.delete(id);
  }
}
export async function manageDocument(feed: Feed, input: Record<string, unknown>, t: number, zone: string) {
  await exclusive(feed, async () => {
    if (input.action === "latest" && cadence(input.kind)) return materialize(feed, previousWindow(t, zone, input.kind));
    const rows = archive(feed);
    const item = rows.find((r) => key(r) === input.key);
    if (!item) throw missing();
    if (input.action === "archive" && typeof input.archived === "boolean") {
      item.archived = input.archived;
      put(feed.store.db, "scheduled", rows);
      return;
    }
    if (input.action === "rebuild") return materialize(feed, { kind: kindOf(item), start: item.start, end: item.end }, true);
    throw new HttpError(400, "action");
  });
}
export async function scheduled(feed: Feed, t: number, zone: string) {
  const { schedule: kind, hour } = policy(feed);
  if (!cadence(kind) || inflight.has(activeKey(feed))) return;
  const db = feed.store.db;
  await exclusive(feed, async () => {
    const today = periodOf("day", t, zone).start;
    const currentHour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(t * 1000),
    );
    let cursor = setting<Cursor | null>(db, "reportsDue", null);
    if (!cursor || cursor.kind !== kind || cursor.zone !== zone) {
      cursor = initial(t, zone, kind);
      // Upgrade old schedules which stored summaries but no cursor.
      if (!setting<Cursor | null>(db, "reportsDue", null)) {
        const previous = archive(feed)
          .filter((r) => kindOf(r) === kind && r.end <= today)
          .sort((a, b) => b.end - a.end)[0];
        if (previous && containing(previous.end, zone, kind).start === previous.end)
          cursor.end = containing(previous.end, zone, kind).end;
      }
      put(db, "reportsDue", cursor);
    }
    // Bounded batches keep a long outage from monopolising the reporter.
    for (let i = 0; i < 3; i++) {
      const end: number = cursor.end;
      if (end > today || (end === today && currentHour < hour) || t < end + 15) break;
      await materialize(feed, { kind, start: containing(end - 1, zone, kind).start, end });
      if (!db.open || policy(feed).schedule !== kind) return;
      cursor = { zone, kind, end: containing(end, zone, kind).end };
      put(db, "reportsDue", cursor);
    }
    // Pre-upgrade summaries are frozen. Generate their file pairs at most one per tick.
    const old = archive(feed).find((r) => !r.files);
    if (old) await materialize(feed, { start: old.start, end: old.end, kind: kindOf(old) });
  });
}
