import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createServer, type Server } from "node:http";
import { once } from "node:events";
import { Store } from "../src/store/db.ts";
import { Accumulator } from "../src/collector/accumulator.ts";
import type { Feed } from "../src/stations/feed.ts";
import type { Stations } from "../src/stations/manager.ts";
import { handleFleet } from "../src/fleet/api.ts";
import { put, setting } from "../src/fleet/tracks.ts";
import {
  listDocuments,
  readDocument,
  manageDocument,
  previousWindow,
  persistPolicy,
  scheduled,
} from "../src/fleet/documents.ts";
import { localChannelCheck, policyDefaults, notificationPayload, deliverWeb } from "../src/fleet/policy.ts";

const fixtures: { dir: string; feed: Feed }[] = [];
const servers: Server[] = [];
const zone = "Asia/Muscat",
  day = 86400,
  at = Date.parse("2027-03-01T08:15:00+04:00") / 1000;
function sample(dir: string) {
  const store = new Store(join(dir, "coverage-lab.sqlite"));
  return { id: "test-site", status: () => ({ address: "http://example.invalid/data/" }), store } as unknown as Feed;
}
function record(feed: Feed, t: number) {
  const start = Math.floor(t / 600) * 600;
  const acc = new Accumulator(start, start + 600);
  for (let i = 0; i < 40; i++)
    acc.add({ time: start + i, bearing: 90, altFt: 23456, rssi: -17, distKm: 125 + i, addr: 0x010203 + i });
  feed.store.periodClosed("block", acc.snapshot(), { pollsOk: 598, pollsFailed: 2 });
}
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "cl-report-check-"));
  const f = sample(dir);
  fixtures.push({ dir, feed: f });
  record(f, at - day);
  f.store.addMarker({ kind: "other", label: "Sensitive test marker", notes: "Private notes", time: at - day });
  put(f.store.db, "profile", { device: "Private test device", lat: "40.010101", lon: "3.020202" });
  return f;
}
afterEach(async () => {
  vi.restoreAllMocks();
  for (const srv of servers.splice(0)) await new Promise<void>((resolve) => srv.close(() => resolve()));
  for (const { feed, dir } of fixtures.splice(0)) {
    feed.store.close();
    if (dirname(realpathSync(dir)) !== realpathSync(tmpdir()) || !dir.includes("cl-report-check-"))
      throw Error("Bad test path");
    rmSync(dir, { recursive: true, maxRetries: 5 });
  }
});
describe("local report documents", () => {
  it("uses recorder civil periods over DST, calendar months and non-hour time zones", () => {
    const spring = previousWindow(Date.parse("2026-03-09T13:00:00Z") / 1e3, "America/New_York", "daily");
    const fall = previousWindow(Date.parse("2026-11-02T13:00:00Z") / 1e3, "America/New_York", "daily");
    expect(spring.end - spring.start).toBe(23 * 3600);
    expect(fall.end - fall.start).toBe(25 * 3600);
    const leap = previousWindow(Date.parse("2028-03-10T02:00:00Z") / 1e3, "Asia/Kathmandu", "monthly");
    expect(leap.end - leap.start).toBe(day * 29);
    expect(new Date(leap.start * 1000).toISOString()).toBe("2028-01-31T18:15:00.000Z");
  });

  it.each([
    ["daily", 1],
    ["weekly", 7],
    ["monthly", 28],
  ] as const)("writes a private HTML/PDF pair for %s, without freezing recording", async (kind, days) => {
    const f = setup();
    persistPolicy(f, { ...policyDefaults, schedule: kind, hour: 8 }, at - 3600, zone);
    await scheduled(f, at - 3600, zone);
    expect(listDocuments(f).files).toHaveLength(0);
    const task = scheduled(f, at, zone);
    record(f, at);
    await Promise.all([task, scheduled(f, at, zone)]);
    const row = listDocuments(f).files[0]!;
    expect(row.kind).toBe(kind);
    expect(row.end - row.start).toBe(days * day);
    expect(row.valid).toBe(1);
    expect(row.expected).toBe(days * 144);
    expect(row.bytes).toBeGreaterThan(2000);
    const html = (await readDocument(f, row.key, "html")).toString();
    const pdf = await readDocument(f, row.key, "pdf");
    expect(html).toContain("164 km");
    expect(html).toContain("40");
    expect(html).toContain("Partial recording");
    expect(html).not.toMatch(
      /Private test|Private notes|Sensitive test|40\.010101|test-site|example\.invalid|<script|<iframe/,
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1")).toContain("%%EOF");
    await scheduled(f, at + 600, zone);
    expect(listDocuments(f).files).toHaveLength(1);
    expect(await readDocument(f, row.key, "pdf")).toEqual(pdf);
    expect(f.store.db.prepare("SELECT sum(positions) AS n FROM periods WHERE tier=0").get()).toEqual({ n: 80 });
  });

  it("resumes missed reports after a database restart and catches up oldest first", async () => {
    const f = setup();
    persistPolicy(f, { ...policyDefaults, schedule: "daily", hour: 9 }, at, zone);
    const dir = dirname(f.store.db.name);
    f.store.close();
    const reopened = sample(dir);
    fixtures[0]!.feed = reopened;
    await scheduled(reopened, at + 4 * day, zone);
    expect(listDocuments(reopened).files).toHaveLength(3);
    await scheduled(reopened, at + 4 * day + 60, zone);
    const list = listDocuments(reopened).files;
    expect(list).toHaveLength(4);
    expect(new Set(list.map((r) => r.end)).size).toBe(4);
    expect((await readDocument(reopened, list[0]!.key, "html")).toString()).toContain("No saved ten-minute blocks");
    await scheduled(reopened, at + 4 * day + 3600, zone);
    expect(listDocuments(reopened).files).toHaveLength(5);
    persistPolicy(reopened, policyDefaults, at + 5 * day, zone);
    await scheduled(reopened, at + 8 * day, zone);
    expect(listDocuments(reopened).files).toHaveLength(5);
    persistPolicy(reopened, { ...policyDefaults, schedule: "daily", hour: 7 }, at + 8 * day, zone);
    await scheduled(reopened, at + 8 * day, zone);
    expect(listDocuments(reopened).files).toHaveLength(6);
    expect(readdirSync(join(dir, "reports")).length).toBe(12);
  }, 20000);

  it("does not advance a failed cursor; retries safely, detects modified files, archives and rebuilds", async () => {
    const f = setup(),
      dir = dirname(f.store.db.name),
      folder = join(dir, "reports");
    persistPolicy(f, { ...policyDefaults, schedule: "weekly", hour: 7 }, at, zone);
    writeFileSync(folder, "not a directory");
    await expect(scheduled(f, at, zone)).rejects.toThrow();
    expect(listDocuments(f).files).toHaveLength(0);
    rmSync(folder);
    await scheduled(f, at + day, zone);
    const row = listDocuments(f).files[0]!;
    expect(row.end).toBe(previousWindow(at, zone, "weekly").end);
    const path = join(folder, row.key + ".html");
    const raw = readFileSync(path);
    writeFileSync(path, Buffer.alloc(raw.length, 1));
    await expect(readDocument(f, row.key, "html")).rejects.toThrow();
    await expect(readDocument(f, "../coverage-lab.sqlite", "html")).rejects.toThrow();
    await expect(manageDocument(f, { action: "purge", key: row.key }, at, zone)).rejects.toThrow();
    await manageDocument(f, { action: "rebuild", key: row.key }, at, zone);
    expect(readFileSync(path)).toEqual(raw);
    for (const archived of [true, false]) {
      await manageDocument(f, { action: "archive", archived, key: row.key }, at, zone);
      expect(listDocuments(f).files[0]!.archived).toBe(archived);
      expect((await readDocument(f, row.key, "html")).toString()).toContain("164 km");
    }
    expect(listDocuments(f).files).toHaveLength(1);
  }, 15000);

  it("upgrades a frozen summary without recalculating it from raw blocks", async () => {
    const f = setup(),
      db = f.store.db;
    await manageDocument(f, { action: "latest", kind: "monthly" }, at, zone);
    const frozen = setting<any[]>(db, "scheduled", [])[0];
    delete frozen.files;
    delete frozen.kind;
    frozen.positions = 69541;
    put(db, "scheduled", [frozen]);
    put(db, "policy", { ...policyDefaults, schedule: "monthly", hour: 0 });
    await scheduled(f, at, zone);
    const files = listDocuments(f).files;
    expect(files).toHaveLength(1);
    expect(files[0]!.kind).toBe("monthly");
    expect((await readDocument(f, files[0]!.key, "html")).toString()).toContain("69,541");
  });

  it("serves only known artifacts, applies same-origin guards, and keeps a local-only test endpoint", async () => {
    const f = setup();
    const stations = {
      feeds: () => [f],
      timeZone: () => ({ zone }),
      saving: () => undefined,
      locked: false,
    } as unknown as Stations;
    const srv = createServer((req, res) => void handleFleet(req, res, new URL(req.url!, "http://localhost"), stations));
    servers.push(srv);
    srv.listen(0, "127.0.0.1");
    await once(srv, "listening");
    const port = (srv.address() as { port: number }).port;
    const base = "http://127.0.0.1:" + port + "/api/fleet/";
    const post = (path: string, payload: object, headers: Record<string, string> = {}) =>
      fetch(base + path + "?id=" + f.id, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(payload),
      });
    expect((await post("files", { action: "latest", kind: "daily" }, { Origin: "https://example.invalid" })).status).toBe(
      403,
    );
    expect((await post("files", { action: "latest", kind: "daily" })).status).toBe(200);
    const list = (await (await fetch(base + "files?id=" + f.id)).json()) as ReturnType<typeof listDocuments>;
    const href = base + "file?id=" + f.id + "&key=" + list.files[0]!.key;
    const html = await fetch(href + "&format=html&preview=1");
    expect(html.headers.get("content-security-policy")).toContain("sandbox");
    expect(html.headers.get("content-disposition")).toContain("inline");
    expect(await html.text()).toContain("Daily reception report");
    const pdf = await fetch(href + "&format=pdf&mask=1");
    expect(pdf.headers.get("content-disposition")).toContain("attachment");
    expect((await pdf.arrayBuffer()).byteLength).toBeGreaterThan(1200);
    expect((await fetch(href + "&format=json")).status).toBe(404);
    expect((await fetch(base + "file?id=other&format=html&key=" + list.files[0]!.key)).status).toBe(404);
    expect((await post("channel-check", { channel: "other" })).status).toBe(400);
    expect(await (await post("channel-check", { channel: "email", external: true })).json()).toEqual({
      ok: true,
      simulated: true,
    });
  }, 10000);
});

describe("notification simulations only", () => {
  it.each(["windows", "discord", "telegram", "email"])("checks %s without any external fetch", async (channel) => {
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(Error("Outbound disabled"));
    expect(await localChannelCheck(channel)).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });
  it("requires configured credentials, provider endpoints, and a positive response", async () => {
    for (const ch of ["email", "telegram", "discord", "sms"]) expect(() => notificationPayload(ch, "test", {})).toThrow();
    expect(() =>
      notificationPayload("discord", "test", { CL_DISCORD_URL: "https://example.invalid/api/webhooks/1/test" }),
    ).toThrow();
    const tg = notificationPayload("telegram", "test", { CL_TELEGRAM_CHAT: "123", CL_TELEGRAM_TOKEN: "1:test" });
    if (tg.kind !== "telegram") throw Error("Not Telegram");
    await expect(deliverWeb(tg, async () => Response.json({ ok: false }))).rejects.toThrow();
    await expect(deliverWeb(tg, async () => new Response(null, { status: 503 }))).rejects.toThrow();
    const toast = notificationPayload("windows", "<x> & y", {});
    expect(toast).toMatchObject({ kind: "windows", xml: expect.stringContaining("&lt;x&gt; &amp; y") });
  });
});
