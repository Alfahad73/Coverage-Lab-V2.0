import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import { request } from "node:https";
import { execFileSync } from "node:child_process";
import { blockedTarget, HttpSource, httpsUpgrade } from "../src/service/source.ts";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lockRecorder } from "../src/recorder-lock.ts";
import { OwnerAccess } from "../src/server/access.ts";
import { createAppServer } from "../src/server/http.ts";
import { Stations } from "../src/stations/manager.ts";
import { loadConfig } from "../src/config.ts";
import { makeStations } from "./helpers.ts";

const temp: (() => Promise<void> | void)[] = [];
function folder() {
  const p = mkdtempSync(join(tmpdir(), "cl-owner-"));
  temp.push(() => rmSync(p, { recursive: true, force: true }));
  return p;
}
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const cleanup of temp.splice(0).reverse()) await cleanup();
});

async function fixture() {
  const receiver = { id: "dddddddd", name: "Example", recording: false };
  const { stations, dir } = await makeStations([receiver]);
  let t = Date.now();
  const access = new OwnerAccess({ dataDir: dir, bind: "127.0.0.1", now: () => t });
  const server = createAppServer({ stations, webDir: join(dir, "web"), access });
  await new Promise<void>((yes) => server.listen(0, "127.0.0.1", yes));
  temp.push(async () => {
    await new Promise<void>(done => server.close(() => done()));
    await stations.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  function send(path: string, method = "GET", data?: object, cookie = "", headers = {}) {
    return fetch(base + path, {
      method, headers: { origin: base, "content-type": "application/json", cookie, ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  }
  return { stations, dir, send, port: (server.address() as AddressInfo).port, advance: (ms: number) => { t += ms; } };
}
function cookie(r: Response) {
  expect(r.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
  return r.headers.get("set-cookie")!.split(";")[0]!;
}

describe("owner access", () => {
  it("keeps local mode as the default, and refuses a network listener without verified prerequisites", () => {
    vi.stubEnv("BIND", "");
    expect(loadConfig("/missing.env").bind).toBe("127.0.0.1");
    const dataDir = folder();
    expect(() => new OwnerAccess({ dataDir, bind: "0.0.0.0" })).toThrow(/TLS/);
    expect(() => new OwnerAccess({ dataDir, bind: "0.0.0.0", container: true })).toThrow(/passphrase/);
    const bootstrap = join(dataDir, "first");
    const passphrase = randomBytes(24).toString("hex");
    writeFileSync(bootstrap, passphrase + "\n");
    new OwnerAccess({ dataDir, bind: "0.0.0.0", container: true, bootstrap });
    expect(readFileSync(join(dataDir, "access.json"), "utf8")).not.toContain(passphrase);
    expect(() => new OwnerAccess({ dataDir, bind: "0.0.0.0", container: true })).not.toThrow();
    writeFileSync(join(dataDir, "access.json"), "{}");
    expect(() => new OwnerAccess({ dataDir, bind: "127.0.0.1" })).toThrow(/Invalid access/);
  });

  it("uses secure cookies over TLS and checks the authenticated API on loopback", async () => {
    const dir = folder(), key = join(dir, "k.pem"), cert = join(dir, "c.pem"), bootstrap = join(dir, "initial");
    const gitOpenSSL = join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "usr", "bin", "openssl.exe");
    execFileSync(process.platform === "win32" && existsSync(gitOpenSSL) ? gitOpenSSL : "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", key, "-out", cert], { stdio: "ignore" });
    const password = randomBytes(20).toString("hex");
    writeFileSync(bootstrap, password);
    const access = new OwnerAccess({ dataDir: dir, bind: "0.0.0.0", cert, key, bootstrap });
    const stations = new Stations({ dataDir: dir, timeZone: "UTC", liveJournal: false, lockSettings: false, env: [], log: () => {} });
    stations.start();
    const s = createAppServer({ stations, webDir: join(dir, "web"), access });
    await new Promise<void>(r => s.listen(0, "127.0.0.1", r));
    try {
      const port = (s.address() as AddressInfo).port;
      const run = (path: string, body?: object, cookie = "") =>
        new Promise<{ status: number; session?: string }>((resolve, reject) => {
          const req = request({ host: "127.0.0.1", path, port, ca: readFileSync(cert),
            method: body ? "POST" : "GET", headers: { origin: "https://127.0.0.1:" + port, "content-type": "application/json", cookie } },
            res => { res.resume();resolve({ status: res.statusCode!, session: res.headers["set-cookie"]?.[0] }); });
          req.once("error", reject);
          req.end(body ? JSON.stringify(body) : undefined);
        });
      expect((await run("/api/stations")).status).toBe(401);
      const login = await run("/api/access/login", { password });
      expect(login.session).toMatch(/^__Host-cl_session=.*; Secure$/);
      const c = login.session!.split(";")[0]!;
      expect((await run("/api/stations", undefined, c)).status).toBe(200);
      expect((await run("/api/access/disable", { current: password }, c)).status).toBe(403);
    } finally {
      await new Promise<void>(r => s.close(() => r()));
      await stations.close();
    }
  });

  it("protects every API group, stores a verifier and rotates all sessions on password change", async () => {
    const { dir, send } = await fixture();
    const password = randomBytes(20).toString("hex"), next = randomBytes(20).toString("hex");
    const path = "/api/access/password";
    expect((await send(path, "POST", { password: "short" })).status).toBe(400);
    expect((await send(path, "POST", { password }, "", { origin: "https://other.example" })).status).toBe(403);
    const session = cookie(await send(path, "POST", { password }));
    expect(readFileSync(join(dir, "access.json"), "utf8")).not.toContain(password);
    if (process.platform !== "win32") expect(statSync(join(dir, "access.json")).mode & 0o077).toBe(0);
    for (const route of ["stations", "live", "markers/export.csv", "insights", "history/range", "fleet/health", "fleet/photo", "stations/archives", "access/password"]) {
      expect((await send("/api/" + route)).status, route).toBe(401);
    }
    expect((await send("/api/stations/test", "POST", { address: "localhost" })).status).toBe(401);
    expect((await send("/api/stations", "GET", undefined, session)).status).toBe(200);
    const other = cookie(await send("/api/access/login", "POST", { password }));
    expect(await (await send("/api/access/status", "GET", undefined, other)).json()).toMatchObject({ sessions: 2 });
    expect((await send(path, "POST", { current: next, password: next }, session)).status).toBe(401);
    const changed = cookie(await send(path, "POST", { current: password, password: next }, session));
    for (const stale of [session, other]) expect((await send("/api/stations", "GET", undefined, stale)).status).toBe(401);
    expect((await send("/api/access/login", "POST", { password })).status).toBe(401);
    expect((await send("/api/access/logout", "POST", {}, changed)).status).toBe(200);
    expect((await send("/api/stations", "GET", undefined, changed)).status).toBe(401);
    const current = cookie(await send("/api/access/login", "POST", { password: next }));
    expect((await send("/api/access/disable", "POST", { current: next }, current)).status).toBe(200);
    expect(existsSync(join(dir, "access.json"))).toBe(false);
    expect((await send("/api/stations")).status).toBe(200);
  });

  it("expires an idle or long session even if automatic dashboard polling continues", async () => {
    const { send, advance } = await fixture();
    const password = randomBytes(20).toString("hex");
    const token = cookie(await send("/api/access/password", "POST", { password }));
    advance(29 * 60000);
    expect((await send("/api/stations", "GET", undefined, token)).status).toBe(200);
    advance(60000);
    expect((await send("/api/stations", "GET", undefined, token)).status).toBe(401);
    const second = cookie(await send("/api/access/login", "POST", { password }));
    for (let i = 0; i < 36; i++) {
      advance(20 * 60000);
      const response = await send("/api/access/status", "GET", undefined, second, { "x-cl-active": "1" });
      expect((await response.json()).signedIn).toBe(i < 35);
    }
  });

  it("limits failed sign-ins, allows another try after the hold, and revokes all sessions", async () => {
    const { send, advance } = await fixture();
    const password = randomBytes(20).toString("hex");
    const token = cookie(await send("/api/access/password", "POST", { password }));
    for (let i = 0; i < 6; i++) expect((await send("/api/access/login", "POST", {})).status).toBe(401);
    expect((await send("/api/access/login", "POST", { password })).status).toBe(429);
    advance(61000);
    const again = cookie(await send("/api/access/login", "POST", { password }));
    expect((await send("/api/access/revoke", "POST", {}, token)).status).toBe(200);
    for (const c of [token, again]) expect((await send("/api/stations", "GET", undefined, c)).status).toBe(401);
  });
});

describe("protected station data", () => {
  it("holds an OS-level lock for one data directory and releases it on close", () => {
    const dir = folder(), release = lockRecorder(dir);
    try {
      expect(() => lockRecorder(dir)).toThrow(/Cannot lock/);
      const other = lockRecorder(folder());
      other();
    } finally {
      release();
    }
    const again = lockRecorder(dir);
    again();
    expect(statSync(join(dir, "recorder.lock")).size).toBe(0);
  });

  it("keeps a paused receiver’s history across archive, restart and restore", async () => {
    const { stations, dir, send } = await fixture();
    const id = "dddddddd";
    stations.feed(id)!.store.addMarker({ time: 1700000000, kind: "cable", label: "check", notes: null });
    expect((await send("/api/stations/" + id, "DELETE")).status).toBe(200);
    expect(stations.statuses()).toHaveLength(0);
    const archive = (await (await send("/api/stations/archives")).json())[0];
    expect(archive.bytes).toBeGreaterThan(0);
    expect(archive.name).toBe("Example");
    await stations.close();
    const reopened = new Stations({ dataDir: dir, timeZone: "UTC", liveJournal: false, lockSettings: false, env: [], log: () => {} });
    reopened.start();
    try {
      expect(reopened.archives()[0]?.id).toBe(id);
      await reopened.restoreArchive(id);
      expect(reopened.statuses()[0]?.feeds[0]?.state).toBe("paused");
      expect(reopened.feed(id)!.store.listMarkers()[0]?.label).toBe("check");
      expect(reopened.archives()).toEqual([]);
    } finally {
      await reopened.close();
    }
  });

  it("allows permanent deletion only from an archive after exact confirmation", async () => {
    const { send, dir } = await fixture();
    const url = "/api/stations/archives/dddddddd";
    expect((await send(url, "DELETE", { confirm: "DELETE Example" })).status).toBe(404);
    await send("/api/stations/dddddddd", "DELETE");
    for (const confirm of ["", "DELETE", "Example"]) {
      expect((await send(url, "DELETE", { confirm })).status).toBe(400);
      expect(existsSync(join(dir, "archive/dddddddd/coverage-lab.sqlite"))).toBe(true);
    }
    expect((await send(url, "DELETE", { confirm: "DELETE Example" })).status).toBe(200);
    expect(existsSync(join(dir, "archive/dddddddd"))).toBe(false);
  });

  it("masks station and marker downloads in privacy mode without changing the underlying records", async () => {
    const { stations, send, port } = await fixture();
    stations.feed("dddddddd")!.store.addMarker({ time: 1700000000, kind: "cable", label: "Personal", notes: "Details" });
    const share = "cl_share_" + port + "=1";
    for (const endpoint of ["stations", "markers", "markers/export.csv", "markers/export.json"]) {
      const response = await send("/api/" + endpoint, "GET", undefined, share);
      expect(response.status).toBe(200);
      expect(await response.text()).not.toMatch(/Example|Personal|Details/);
    }
    expect((await send("/api/stations/dddddddd", "DELETE", undefined, share)).status).toBe(403);
    expect((await send("/api/stations/archives", "GET", undefined, share)).status).toBe(403);
    expect(await (await send("/api/markers/export.csv")).text()).toContain("Personal");
  });

  it("checks normalized destinations and preserves named LAN receiver reads", async () => {
    for (const a of ["::ffff:a9fe:0101", "169.254.1.20", "fd00:ec2::254", "::", "0.0.0.0", "224.0.0.251"]) {
      expect(blockedTarget(a), a).toBe(true);
    }
    for (const a of ["100.90.10.1", "192.0.2.10", "fd7a:115c:a1e0::2", "127.0.0.1"]) expect(blockedTarget(a), a).toBe(false);
    expect(httpsUpgrade("http://receiver/data/", "https://receiver/data/?key=value")).toBeNull();
    expect(httpsUpgrade("http://receiver/data/", "https://user@receiver/data/")).toBeNull();
    const s = createServer((_req, res) => res.end('{"ok":true}'));
    await new Promise<void>(ok => s.listen(0, "127.0.0.1", ok));
    try {
      const local = new HttpSource("http://localhost:" + (s.address() as AddressInfo).port + "/data/");
      expect(await local.getJson("receiver.json")).toEqual({ ok: true });
    } finally {
      await new Promise<void>(ok => s.close(() => ok()));
    }
  });

  it("detects an already-recorded address even without stats or a decoder start time", async () => {
    const { stations } = await fixture();
    const receiver = createServer((req, res) => {
      if (req.url?.endsWith("/receiver.json")) res.end(JSON.stringify({ lat: 51.47, lon: 0, refresh: 1000 }));
      else if (req.url?.endsWith("/aircraft.json")) res.end(JSON.stringify({ now: Date.now() / 1000, aircraft: [] }));
      else res.writeHead(404).end();
    });
    await new Promise<void>(ok => receiver.listen(0, "127.0.0.1", ok));
    try {
      const address = "http://127.0.0.1:" + (receiver.address() as AddressInfo).port + "/data/";
      const row = await stations.add({ name: "First", address });
      expect((await stations.pageTest(address)).duplicateOf?.id).toBe(row.id);
      await expect(stations.add({ name: "Second", address, allowDuplicate: true })).rejects.toMatchObject({ status: 409 });
      await stations.pause(row.id, "adsb");
    } finally {
      await new Promise<void>(ok => receiver.close(() => ok()));
    }
  });

  it("rejects secret URL parameters and unapproved remote targets before discovery", async () => {
    vi.stubEnv("CL_RECEIVER_HOSTS", "approved.ts.net");
    const s = new Stations({ dataDir: folder(), timeZone: "UTC", liveJournal: false, lockSettings: false,
      env: [], log: () => {}, restrictDiscovery: true });
    s.start();
    try {
      await expect(s.pageTest("http://approved.ts.net/data/?token=private")).rejects.toMatchObject({ status: 400 });
      await expect(s.pageTest("http://other.ts.net/data/")).rejects.toMatchObject({ status: 403 });
      await expect(s.pageTest("/run/receiver")).rejects.toMatchObject({ status: 403 });
      await expect(s.pageTest("http://user:pass@approved.ts.net/data/")).rejects.toMatchObject({ status: 403 });
    } finally {
      await s.close();
    }
  });
});
