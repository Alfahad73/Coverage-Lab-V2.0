import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import * as fs from "node:fs/promises";
import { resolve, dirname, relative, join, sep, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { passphrase, reader, writer } from "./sealed.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const app = join(root, "coverage-lab");
const db = createRequire(join(app, "package.json"))("better-sqlite3");

const args = process.argv.slice(2);
function option(flag) {
  const i = args.indexOf(flag);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
}
const encrypted = option("--encrypted");
const piped = option("--passphrase-stdin");
const index = args.indexOf("--data-dir");
const external = index >= 0 ? args.splice(index, 2)[1] : null;
const [op, path, out] = args;
if (
  !["save", "verify", "restore"].includes(op) ||
  !path ||
  args.length !== (op === "restore" ? 3 : 2) ||
  args.some((a) => a.startsWith("--")) ||
  (piped && !encrypted) ||
  (index >= 0 && (!external || op !== "save"))
) {
  throw Error(
    "save NEW_FOLDER [--data-dir SOURCE] | verify SNAPSHOT | restore SNAPSHOT NEW_FOLDER [--encrypted [--passphrase-stdin]]",
  );
}
const target = resolve(path);
const within = (base, p) => {
  const s = relative(base, p);
  return !isAbsolute(s) && s !== ".." && !s.startsWith(".." + sep);
};
function safeName(name) {
  if (
    typeof name !== "string" ||
    name.includes("\\") ||
    name.includes(":") ||
    /[\0-\x1f]/.test(name) ||
    name.split("/").some((p) => !p || /[. ]$/.test(p) || /^(?:CON|NUL|PRN|AUX|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(p))
  )
    throw Error("Bad backup path");
}
async function hash(p) {
  const h = createHash("sha256");
  for await (const buf of createReadStream(p)) h.update(buf);
  return h.digest("hex");
}
async function copyFile(src, dst) {
  await fs.mkdir(dirname(dst), { recursive: true, mode: 0o700 });
  await fs.copyFile(src, dst, 1);
}
function verifyDB(p) {
  const conn = db(p, { readonly: true, fileMustExist: true });
  try {
    if (conn.pragma("integrity_check", { simple: true }) !== "ok") throw Error("Integrity failure");
    return conn
      .prepare(
        "select min(start) as first,max(end) as last,sum(positions) as total,count(*) as blocks from periods where tier=0",
      )
      .get();
  } finally {
    conn.close();
  }
}
// SQLite's online-backup API requires a file. Stage one database at a time inside
// a private local temporary directory, never in the encrypted destination.
async function temporaryDatabase(fn) {
  const folder = await fs.mkdtemp(join(tmpdir(), "coverage-backup-"));
  const file = join(folder, "snapshot.sqlite");
  try {
    return await fn(file);
  } finally {
    for (const suffix of ["", "-shm", "-wal", "-journal"]) await fs.rm(file + suffix, { force: true });
    await fs.rmdir(folder);
  }
}
async function snapshot(src, dest) {
  const con = db(src, { readonly: true, fileMustExist: true });
  try {
    await con.backup(dest);
  } finally {
    con.close();
  }
}
async function verifiedFile(src, name, sha) {
  const p = join(src, name);
  if (
    !(await fs.lstat(p)).isFile() ||
    relative(src, await fs.realpath(p)) !== name.split("/").join(sep) ||
    (await hash(p)) !== sha
  )
    throw Error("Invalid item or checksum mismatch");
  return p;
}
async function validate(source, dest, secret) {
  const src = await fs.realpath(source);
  const vault = secret ? await reader(src, Buffer.from(secret)) : null;
  try {
    const mf = join(src, "manifest.json");
    if (!vault && !(await fs.lstat(mf)).isFile()) throw Error("Invalid manifest");
    const m = vault ? vault.meta : JSON.parse(await fs.readFile(mf, "utf8"));
    if (m.version !== (vault ? 2 : 1) || !Array.isArray(m.files) || !m.files.length) throw Error("Bad manifest");
    const seen = new Set();
    for (const [name, sha] of m.files) {
      safeName(name);
      const id = process.platform === "win32" ? name.toLowerCase() : name;
      if (seen.has(id) || !/^[a-f0-9]{64}$/.test(sha)) throw Error("Invalid manifest entry");
      seen.add(id);
    }
    // Authenticate every part and validate each database before creating a restore directory.
    for (const [i, [name, sha]] of m.files.entries()) {
      if (vault) {
        if (name.endsWith(".sqlite"))
          await temporaryDatabase(async (p) => {
            await vault.extract(i, p);
            console.log("SQLite", verifyDB(p));
          });
        else await vault.extract(i);
      } else {
        const p = await verifiedFile(src, name, sha);
        if (name.endsWith(".sqlite")) console.log("SQLite", verifyDB(p));
      }
    }
    if (dest) {
      if (within(src, dest)) throw Error("Restore outside the source snapshot");
      await fs.mkdir(dest, { recursive: false, mode: 0o700 });
      const rootOut = await fs.realpath(dest);
      for (const [i, [name, sha]] of m.files.entries()) {
        const p = join(rootOut, name);
        await fs.mkdir(dirname(p), { recursive: true, mode: 0o700 });
        if (!within(rootOut, await fs.realpath(dirname(p)))) throw Error("Invalid destination");
        if (vault) {
          const partial = join(dirname(p), "." + randomUUID() + ".tmp");
          try {
            await vault.extract(i, partial);
            await fs.copyFile(partial, p, 1);
          } finally {
            await fs.rm(partial, { force: true });
          }
        } else await copyFile(await verifiedFile(src, name, sha), p);
        if ((await hash(p)) !== sha) throw Error("Copy mismatch");
        if (name.endsWith(".sqlite")) verifyDB(p);
      }
    }
    console.log(m.files.length, "verified", dest ? "restored into " + dest : "");
  } finally {
    vault?.close();
  }
}
async function save(secret) {
  const data = external ? await fs.realpath(resolve(external)) : null;
  if (data && !(await fs.lstat(join(data, "stations.json"))).isFile()) throw Error("Expected a Coverage Lab data directory");
  await fs.mkdir(dirname(target), { recursive: true });
  const actual = resolve(await fs.realpath(dirname(target)), relative(dirname(target), target));
  const source = await fs.realpath(root);
  if ((within(source, actual) && !within(join(source, "backups"), actual)) || (data && within(data, actual)))
    throw Error("Use /backups or an external folder outside the source data");
  await fs.mkdir(target, { recursive: false, mode: 0o700 });
  const vault = secret ? writer(target, Buffer.from(secret)) : null;
  const m = {
    version: 1,
    utc: new Date().toISOString(),
    method:
      "SQLite online backup plus project files. Current open period may lag by a flush. Dependencies, temporary files, process locks, releases and .secrets excluded. " +
      (vault ? "Encrypted with AES-256-GCM and scrypt." : "Private, unencrypted.") +
      (data ? " Explicit data root stored as coverage-lab/data." : ""),
    files: [],
  };
  const exclude = new Set([
    "tmp",
    "backups",
    "node_modules",
    ".cache",
    ".secrets",
    "recorder.lock",
    "recorder.lock-journal",
  ]);
  async function walk(folder, base = "") {
    for (const d of await fs.readdir(folder, { withFileTypes: true })) {
      const p = join(folder, d.name),
        n = base ? base + "/" + d.name : d.name;
      if (
        d.isSymbolicLink() ||
        exclude.has(d.name) ||
        ["release", "releases"].includes(n) ||
        /\.(sqlite-(wal|shm|journal)|pid|tmp)$/.test(n) ||
        /\/stop-\d+$/.test(n) ||
        (!base.startsWith("coverage-lab/data") && data && (n === "coverage-lab/data" || relative(data, p) === ""))
      )
        continue;
      safeName(n);
      if (d.isDirectory()) await walk(p, n);
      else if (d.isFile()) {
        const sqlite = n.endsWith(".sqlite");
        if (vault) {
          if (sqlite)
            await temporaryDatabase(async (scratch) => {
              await snapshot(p, scratch);
              await vault.append(scratch, n);
            });
          else await vault.append(p, n);
        } else {
          const dst = join(target, n);
          await fs.mkdir(dirname(dst), { recursive: true, mode: 0o700 });
          if (sqlite) await snapshot(p, dst);
          else await copyFile(p, dst);
          m.files.push([n, await hash(dst)]);
        }
      }
    }
  }
  try {
    await walk(root);
    if (data) await walk(data, "coverage-lab/data");
    if (vault) await vault.finish(m);
    else await fs.writeFile(join(target, "manifest.json"), JSON.stringify(m, null, 1), { flag: "wx", mode: 0o600 });
  } finally {
    vault?.close();
  }
  await validate(target, null, secret);
}

const secret = encrypted ? await passphrase({ piped, confirm: op === "save" }) : null;
try {
  if (op === "save") await save(secret);
  else await validate(target, out ? resolve(out) : null, secret);
} finally {
  secret?.fill(0);
}
