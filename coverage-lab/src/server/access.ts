// One optional owner. No plaintext secret, reusable session or credentials in a URL.
import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { checkSameOrigin, HttpError, readJson } from "./markers-api.ts";
import { hostName } from "./hosts.ts";

const cost = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const lifetime = 12 * 3600_000;
const idle = 30 * 60_000;
interface Verifier { version: 1; salt: string; hash: string }
interface Grant { created: number; touched: number }
export interface AccessOptions {
  dataDir: string;
  bind: string;
  locked?: boolean;
  cert?: string;
  key?: string;
  container?: boolean;
  bootstrap?: string;
  now?: () => number;
}
function checkPassword(value: unknown): string {
  if (typeof value !== "string" || [...value].length < 15 || [...value].length > 128 || !value.trim()) {
    throw new HttpError(400, "Use a passphrase of 15–128 characters.");
  }
  return value;
}

async function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, Buffer.from(salt, "hex"), 32, cost, (e, buf) => (e ? reject(e) : resolve(buf))),
  );
}

export class OwnerAccess {
  private readonly storage: string;
  readonly tls?: { key: Buffer; cert: Buffer };
  readonly remote: boolean;
  readonly container: boolean;
  private readonly canConfigure: boolean;
  private readonly bootstrap: boolean;
  private readonly now: () => number;
  private readonly cookie: string;
  private readonly sessions = new Map<string, Grant>();
  private readonly attempts = new Map<string, number[]>();
  private verifier?: Verifier;
  private hashing = 0;

  constructor(options: AccessOptions) {
    this.storage = join(options.dataDir, "access.json");
    this.now = options.now ?? Date.now;
    this.remote = !["127.0.0.1", "::1", "localhost"].includes(options.bind);
    this.container = !!options.container && this.remote;
    this.bootstrap = !!options.bootstrap;
    this.canConfigure = !options.locked;
    if (!!options.cert !== !!options.key) throw Error("Set both CL_TLS_CERT and CL_TLS_KEY.");
    if (options.cert && options.key) {
      this.tls = { cert: readFileSync(options.cert), key: readFileSync(options.key) };
    }
    if (this.remote && !this.tls && !this.container) {
      throw Error("Network mode requires CL_TLS_CERT and CL_TLS_KEY. Use BIND=127.0.0.1 for local access.");
    }
    this.cookie = this.tls ? "__Host-cl_session" : "cl_session";
    if (existsSync(this.storage)) {
      const v: Verifier = JSON.parse(readFileSync(this.storage, "utf8"));
      if (v?.version !== 1 || typeof v.salt !== "string" || typeof v.hash !== "string" ||
          !/^[a-f0-9]{32}$/.test(v.salt) || !/^[a-f0-9]{64}$/.test(v.hash)) throw Error("Invalid access.json");
      this.verifier = v;
    } else if (options.bootstrap) {
      const secret = checkPassword(readFileSync(options.bootstrap, "utf8").replace(/\r?\n$/, ""));
      const salt = randomBytes(16).toString("hex");
      this.save({ version: 1, salt, hash: scryptSync(secret, Buffer.from(salt, "hex"), 32, cost).toString("hex") });
    }
    if (this.remote && !this.verifier) {
      throw Error("Set an owner passphrase locally before using a network bind, or supply CL_PASSWORD_FILE.");
    }
  }

  private save(v: Verifier | undefined): void {
    if (!v) unlinkSync(this.storage);
    else {
      const tmp = this.storage + "." + randomBytes(8).toString("hex") + ".tmp";
      const fd = openSync(tmp, "wx", 0o600);
      try {
        writeFileSync(fd, JSON.stringify(v));
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, this.storage);
    }
    this.verifier = v;
    this.sessions.clear();
  }

  private setCookie(res: ServerResponse, value: string): void {
    res.setHeader("Set-Cookie", this.cookie + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
      (value ? lifetime / 1000 : 0) + (this.tls ? "; Secure" : ""));
  }

  private token(req: IncomingMessage) {
    return req.headers.cookie?.split(";").map((s) => s.trim()).find((s) => s.startsWith(this.cookie + "="))?.slice(this.cookie.length + 1) ?? "";
  }

  private issue(req: IncomingMessage, res: ServerResponse) {
    const token = randomBytes(32).toString("base64url");
    const t = this.now();
    this.sessions.delete(this.token(req));
    while (this.sessions.size >= 16) this.sessions.delete(this.sessions.keys().next().value!);
    this.sessions.set(token, { created: t, touched: t });
    this.setCookie(res, token);
  }

  private session(req: IncomingMessage) {
    const t = this.now();
    for (const [key, s] of this.sessions) {
      if (t - s.created >= lifetime || t - s.touched >= idle) this.sessions.delete(key);
    }
    return this.sessions.get(this.token(req));
  }

  private async verify(req: IncomingMessage, secret: unknown, old: Verifier) {
    const addr = req.socket.remoteAddress ?? "local";
    const now = this.now();
    for (const [k, a] of this.attempts) if (a.at(-1)! <= now - 60000) this.attempts.delete(k);
    const a = (this.attempts.get(addr) ?? []).filter((x) => x > now - 60000);
    if (a.length >= 6 || this.attempts.size > 512) throw new HttpError(429, "Retry later.");
    this.attempts.set(addr, [...a, now]);
    if (typeof secret !== "string" || secret.length > 256 ||
        !timingSafeEqual(await derive(secret, old.salt), Buffer.from(old.hash, "hex")) || old !== this.verifier) {
      throw new HttpError(401, "Sign-in failed.");
    }
    this.attempts.delete(addr);
  }

  /** Returns true once the request has been answered. Every API route is behind this gate. */
  async handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname;
    const answer = (code: number, data: object) => {
      res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(data));
      return true;
    };
    try {
      if (this.container && !["localhost", "127.0.0.1", "::1"].includes(hostName(req.headers.host ?? "") ?? "")) {
        return answer(403, { error: "This container must be published to loopback only." });
      }
      if (!path.startsWith("/api/")) return false;
      const session = this.session(req);
      const old = this.verifier;
      const signedIn = !old || !!session;
      if (path === "/api/access/status" && req.method === "GET") {
        if (session && req.headers["x-cl-active"] === "1") {
          checkSameOrigin(req);
          session.touched = this.now();
        }
        return answer(200, {
          enabled: !!old, remote: this.remote, signedIn, canConfigure: this.canConfigure,
          canDisable: !this.remote && !this.bootstrap && this.canConfigure,
          sessions: signedIn ? this.sessions.size : undefined,
          expires: session ? Math.min(session.created + lifetime, session.touched + idle) : undefined,
        });
      }
      if (!signedIn && path !== "/api/access/login") return answer(401, { error: "Sign in required." });
      if (req.method !== "GET" && req.method !== "HEAD") {
        checkSameOrigin(req);
        if (req.headers.origin && new URL(req.headers.origin).protocol !== (this.tls ? "https:" : "http:")) {
          return answer(403, { error: "Origin scheme mismatch." });
        }
      }
      if (!path.startsWith("/api/access/")) {
        if (session && req.method !== "GET" && req.method !== "HEAD") session.touched = this.now();
        return false;
      }
      if (req.method !== "POST") return answer(405, { error: "POST required." });
      const input = await readJson(req, 4096);
      if (old !== this.verifier || (session && session !== this.session(req))) throw new HttpError(401, "Session expired.");
      if (path === "/api/access/logout" || path === "/api/access/revoke") {
        if (path.endsWith("/revoke")) this.sessions.clear();
        else this.sessions.delete(this.token(req));
        this.setCookie(res, "");
        return answer(200, { ok: true });
      }
      if (this.hashing >= 2) throw new HttpError(429, "Retry later.");
      this.hashing++;
      try {
        if (path === "/api/access/login" && old) {
          await this.verify(req, input.password, old);
          this.issue(req, res);
        } else if (path === "/api/access/password" || path === "/api/access/disable") {
          if (!this.canConfigure || (path.endsWith("/disable") && (this.remote || this.bootstrap || !old))) {
            throw new HttpError(403, "Access settings locked.");
          }
          if (old) await this.verify(req, input.current, old);
          if (path.endsWith("/disable")) {
            this.save(undefined);
            this.setCookie(res, "");
          } else {
            const salt = randomBytes(16).toString("hex");
            const hash = await derive(checkPassword(input.password), salt);
            if (old !== this.verifier || (session && session !== this.session(req))) throw new HttpError(409, "Settings changed.");
            this.save({ version: 1, salt, hash: hash.toString("hex") });
            this.issue(req, res);
          }
        } else return answer(404, { error: "No such action." });
      } finally {
        this.hashing--;
      }
      return answer(200, { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return answer(e.status, { error: e.message });
      return answer(500, { error: "Access settings could not be saved." });
    }
  }
}
