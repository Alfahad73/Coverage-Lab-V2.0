import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  existsSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const tools = dirname(fileURLToPath(import.meta.url)),
  project = resolve(tools, "..");
const SQLite = createRequire(join(project, "coverage-lab/package.json"))("better-sqlite3");
const pass = randomBytes(24).toString("hex");
function withSample(fn) {
  const base = mkdtempSync(join(tmpdir(), "cl-cli-check-")),
    root = join(base, "application"),
    app = join(root, "coverage-lab");
  const depot = join(base, "other-disk");
  const data = join(app, "data");
  try {
    for (const dir of [
      join(root, "tools"),
      join(app, ".secrets"),
      join(data, "stations", "fixture"),
      join(root, "release"),
      join(root, "releases"),
    ])
      mkdirSync(dir, { recursive: true });
    for (const name of ["backup.mjs", "sealed.mjs"]) copyFileSync(join(tools, name), join(root, "tools", name));
    for (const file of [
      join(root, "release", "archive.zip"),
      join(root, "releases", "file"),
      join(data, "recorder.lock"),
      join(app, ".secrets", "password"),
      join(data, "session.pid"),
    ])
      writeFileSync(file, "do-not-save");
    writeFileSync(join(app, ".env"), "PROTECTED=fixture-secret\n");
    writeFileSync(join(data, "access.json"), '{"fixture":true}');
    writeFileSync(join(data, "stations.json"), '{"test":"test-site"}');
    const dbName = join("stations", "fixture", "coverage-lab.sqlite");
    const db = new SQLite(join(data, dbName));
    try {
      db.pragma("journal_mode = WAL");
      db.exec(
        "CREATE TABLE periods(start INTEGER,end INTEGER,positions INTEGER,tier INTEGER);INSERT INTO periods VALUES(100,700,500,0);",
      );
      const run = (args, secret = pass) => {
        const result = spawnSync(process.execPath, [join(root, "tools", "backup.mjs"), ...args], {
          cwd: root,
          input: secret + "\n",
          encoding: "utf8",
          timeout: 60000,
          windowsHide: true,
          env: { ...process.env, NODE_PATH: join(project, "coverage-lab", "node_modules") },
        });
        assert(!result.stderr.includes(secret));
        assert(!result.stdout.includes(secret));
        return result;
      };
      const ok = (args) => {
        const r = run(args);
        assert.equal(r.status, 0, r.stderr);
        return r.stdout;
      };
      const fail = (args, secret) => {
        const r = run(args, secret);
        assert.notEqual(r.status, 0);
        assert.notEqual(r.status, null);
      };
      fn({ ok, fail, root, app, depot, data, dbName, base });
    } finally {
      db.close();
    }
  } finally {
    if (dirname(realpathSync(base)) !== realpathSync(tmpdir()) || !base.includes("cl-cli-check-"))
      throw Error("Unexpected temporary directory");
    rmSync(base, { recursive: true, maxRetries: 5 });
  }
}
test("legacy backup stays compatible, includes local configuration and excludes locks, password files and releases", () =>
  withSample(({ ok, fail, app, root, base }) => {
    const backup = join(root, "backups", "original");
    ok(["save", backup]);
    ok(["verify", backup]);
    const restored = join(base, "restored");
    ok(["restore", backup, restored]);
    assert(existsSync(join(restored, "coverage-lab", "data", "access.json")));
    assert(existsSync(join(restored, "coverage-lab", ".env")));
    for (const skip of [
      "release",
      "releases",
      "coverage-lab/.secrets",
      "coverage-lab/data/recorder.lock",
      "coverage-lab/data/session.pid",
    ])
      assert(!existsSync(join(restored, skip)));
    fail(["save", backup]);
    fail(["save", join(app, "anything")]);
    fail(["restore", backup, restored]);
    const manifest = join(backup, "manifest.json");
    const m = JSON.parse(readFileSync(manifest));
    m.files[0][0] = "../unexpected";
    writeFileSync(manifest, JSON.stringify(m));
    const invalid = join(base, "invalid");
    fail(["restore", backup, invalid]);
    assert(!existsSync(invalid));
  }));
const seal = ["--encrypted", "--passphrase-stdin"];
test("encrypted snapshot across directories, verification, wrong password, corruption, fresh database restoration", () =>
  withSample(({ ok, fail, base, depot, dbName }) => {
    const backup = join(depot, "sealed"),
      dest = join(base, "restored");
    const log = ok(["save", backup, ...seal]);
    assert.match(log, /500/);
    for (const file of readdirSync(backup)) {
      assert.match(file, /^(part-\d+|manifest)\.clb$/);
      const body = readFileSync(join(backup, file)).toString("latin1");
      assert(!/SQLite format|test-site|fixture-secret|\.env/.test(body));
    }
    ok(["verify", backup, ...seal]);
    fail(["restore", backup, dest, ...seal], randomBytes(20).toString("hex"));
    assert(!existsSync(dest));
    ok(["restore", backup, dest, ...seal]);
    const path = join(dest, "coverage-lab", "data", dbName);
    const db = new SQLite(path, { readonly: true, fileMustExist: true });
    try {
      assert.equal(db.prepare("SELECT sum(positions) AS n FROM periods").get().n, 500);
    } finally {
      db.close();
    }
    assert.equal(readFileSync(join(dest, "coverage-lab", ".env"), "utf8"), "PROTECTED=fixture-secret\n");
    const item = join(backup, "part-00000000.clb");
    writeFileSync(item, "invalid-content");
    const dest2 = join(base, "changed");
    fail(["restore", backup, dest2, ...seal]);
    assert(!existsSync(dest2));
  }));
test("supports an explicit separate DATA_DIR without mixing station sets", () =>
  withSample(({ ok, base, depot }) => {
    const data = join(base, "custom-data");
    mkdirSync(data);
    writeFileSync(join(data, "stations.json"), "{}");
    writeFileSync(join(data, "alternate"), "ok");
    ok(["save", depot, "--data-dir", data]);
    assert(existsSync(join(depot, "coverage-lab", "data", "alternate")));
    assert(!existsSync(join(depot, "coverage-lab", "data", "stations")));
  }));
