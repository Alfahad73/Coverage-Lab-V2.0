// Makes ready-made packages with the page already built and the libraries included, so a user needs only Node.js.
//   node tools/package.mjs [windows-x64] [linux-x64] [linux-arm64]      (all three by default; run on Linux)
// Only files under version control go in: never recordings, settings or secrets.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const lab = join(root, "coverage-lab");
const targets = {
  "windows-x64": { native: ["win32-x64"], skip: /\.sh$/ },
  "linux-x64": { native: ["linux-x64", "linuxmusl-x64"], skip: /\.(cmd|ps1)$/ },
  "linux-arm64": { native: ["linux-arm64", "linuxmusl-arm64"], skip: /\.(cmd|ps1)$/ },
};
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(targets);
for (const t of wanted) if (!targets[t]) throw Error("Unknown package " + t);
if (!existsSync(join(lab, "dist/web/index.html"))) throw Error("Build first: cd coverage-lab && npm ci && npm run build");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ["ignore", "ignore", "inherit"] });
const version = JSON.parse(readFileSync(join(lab, "package.json"), "utf8")).version;
const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean)
  // Left out: what only a developer needs, and the guide pictures (read online).
  .filter((f) => !/^(\.git|docs\/guide\/|coverage-lab\/(test|web|docs|Dockerfile|compose|docker|vite|vitest|tsconfig|\.dockerignore)|tools\/package\.mjs|.*\.test\.mjs$)/.test(f));
const out = join(root, "release");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "coverage-lab-"));
try {
  const deps = join(work, "deps");
  mkdirSync(deps);
  for (const f of ["package.json", "package-lock.json"]) cpSync(join(lab, f), join(deps, f));
  run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], deps);
  // Already inside the built page; the recorder doesn't load them.
  for (const d of [".bin", "maplibre-gl", "@maplibre", "better-sqlite3/deps", "better-sqlite3/src"]) rmSync(join(deps, "node_modules", d), { recursive: true, force: true });
  const sums = [];
  for (const t of wanted) {
    const name = `wingbits-coverage-lab-${version}-${t}`, dir = join(work, name);
    for (const f of files) if (!targets[t].skip.test(f)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      cpSync(join(root, f), join(dir, f));
    }
    cpSync(join(lab, "dist"), join(dir, "coverage-lab/dist"), { recursive: true });
    cpSync(join(deps, "node_modules"), join(dir, "coverage-lab/node_modules"), { recursive: true });
    const native = join(dir, "coverage-lab/node_modules/better-sqlite3/prebuilds");
    for (const f of readdirSync(native)) if (!targets[t].native.includes(f.replace(/\.node$/, ""))) rmSync(join(native, f), { recursive: true });
    if (!readdirSync(native).length) throw Error("No database library for " + t);
    writeFileSync(join(dir, "coverage-lab/.packaged"), version + " " + t + "\n");
    const file = name + (t.startsWith("windows") ? ".zip" : ".tar.gz"), path = join(out, file);
    rmSync(path, { force: true });
    if (file.endsWith(".zip")) {
      // Windows needs its own line ends in .cmd files.
      for (const f of files.filter((f) => /\.(cmd|ps1)$/.test(f))) writeFileSync(join(dir, f), readFileSync(join(dir, f), "utf8").replace(/\r?\n/g, "\r\n"));
      run("zip", ["-qr", path, name], work);
    } else run("tar", ["--owner=0", "--group=0", "-czf", path, name], work);
    sums.push(createHash("sha256").update(readFileSync(path)).digest("hex") + "  " + file);
    console.log(file, (readFileSync(path).length / 1e6).toFixed(1) + " MB");
  }
  writeFileSync(join(out, "SHA256SUMS.txt"), sums.join("\n") + "\n");
} finally {
  rmSync(work, { recursive: true, force: true });
}
