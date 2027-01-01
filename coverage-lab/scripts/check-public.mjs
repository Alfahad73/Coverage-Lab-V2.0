// Fails if anything belonging to this installation's own stations is in the files to be published.
// Run before sharing the source: node scripts/check-public.mjs [data folder]
// Prints only where a match is, never the private value.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const data = resolve(process.argv[2] ?? join(root, "data"));
const list = join(data, "stations.json");
if (!existsSync(list)) {
  console.error("No stations.json in the data folder given: nothing to compare with.");
  process.exit(2);
}
const secrets = new Set();
const add = (v) => {
  const s = String(v ?? "").trim();
  if (s.length >= 4 && !/^(demo:|station$|adsb$)/i.test(s)) secrets.add(s.toLowerCase());
};
/** A position is private at about 100 m precision or finer. */
const place = (p) => {
  for (const v of [p?.lat, p?.lon]) if (Number.isFinite(Number(v)) && v !== "" && v != null) add(Number(v).toFixed(4).slice(0, -1));
};
const raw = JSON.parse(readFileSync(list, "utf8"));
for (const s of raw.stations ?? []) {
  const feeds = Array.isArray(s.feeds) ? s.feeds : Object.values(s.feeds ?? {});
  if (s.demo || feeds.some((f) => String(f.address).startsWith("demo:"))) continue;
  add(s.id);
  add(s.name);
  for (const f of feeds) {
    add(f.address);
    add(String(f.address ?? "").replace(/^\w+:\/\//, "").split(/[:/]/)[0]);
  }
  const site = join(data, "stations", String(s.id), "field-site.json");
  if (existsSync(site)) place(JSON.parse(readFileSync(site, "utf8")).origin);
}
const skip = new Set(["node_modules", "dist", "data", ".git", ".secrets", ".cache"]);
let files = 0;
const found = [];
(function walk(dir) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (skip.has(d.name) || d.name === ".env" || d.isSymbolicLink()) continue;
    if (d.isDirectory()) walk(p);
    else {
      files++;
      const text = (d.name + "\n" + readFileSync(p, "latin1") + "\n" + readFileSync(p, "utf8")).toLowerCase();
      for (const s of secrets) if (text.includes(s)) found.push(relative(root, p));
    }
  }
})(root);
console.log(`${files} files checked against ${secrets.size} private values.`);
for (const f of new Set(found)) console.log("PRIVATE DATA IN " + f);
process.exit(found.length ? 1 : 0);
