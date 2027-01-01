// Prepare the receiver origin locally. This utility does not contact a receiver or DEM host.
import { createRequire } from "node:module";
import { writeFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
const app = fileURLToPath(new URL("../coverage-lab/", import.meta.url));
const dbDriver = createRequire(join(app, "package.json"))("better-sqlite3");
const [folder, height] = process.argv.slice(2);
if (
  !folder ||
  height == null ||
  !Number.isFinite(+height) ||
  +height < 0 ||
  +height > 1000
)
  throw Error(
    "node tools/site.mjs STATION_DATA_FOLDER HEIGHT_ABOVE_GROUND_METRES",
  );
const path = realpathSync(resolve(folder));
const db = new dbDriver(join(path, "coverage-lab.sqlite"), {
  readonly: true,
  fileMustExist: true,
});
try {
  const row = db
    .prepare("SELECT payload FROM flight_chunks ORDER BY start DESC LIMIT 1")
    .get();
  if (!row) throw Error("Wait for the first saved observations.");
  const origin = JSON.parse(
    inflateRawSync(row.payload, { maxOutputLength: 67108864 }),
  ).at(-1)?.origin;
  if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lon))
    throw Error("A recent receiver position is required.");
  writeFileSync(
    join(path, "field-site.json"),
    JSON.stringify({ origin, height: +height, approx: true, from: "user" }),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Created field-site.json locally. Treat this file and all DEM metadata as private.",
  );
} finally {
  db.close();
}
