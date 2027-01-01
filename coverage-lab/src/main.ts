// Entry point: open the stations, start recording the ones that are on, and
// serve the page. The server starts whether or not any feed is working yet:
// stations keep looking for their receivers, and new ones can be added on the page.

import { OwnerAccess } from "./server/access.ts";
import { lockRecorder } from "./recorder-lock.ts";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.ts";
import { createAppServer } from "./server/http.ts";
import { Stations } from "./stations/manager.ts";
import { appVersion } from "./version.ts";
import { campaign } from "./fleet/field.ts";
import { Monitor } from "./server/monitor.ts";

function log(msg: string): void {
  console.log(`${new Date().toISOString()} ${msg}`);
}

// Last line of defence: anything missed is logged instead of stopping every station.
process.on("unhandledRejection", (e) => log(`unexpected error: ${e instanceof Error ? e.stack ?? e.message : String(e)}`));

function main(): void {
  const config = loadConfig();
  log(`Coverage Lab ${appVersion()}`);
  log(
    `data in ${config.dataDir}${config.lockSettings ? ", settings locked" : ""}${config.showAircraft ? "" : ", aircraft not shown"}`,
  );
  mkdirSync(config.dataDir, { recursive: true });
  const releaseLock = lockRecorder(config.dataDir);
  const access = new OwnerAccess({
    dataDir: config.dataDir,
    bind: config.bind,
    locked: config.lockSettings,
    key: process.env.CL_TLS_KEY,
    cert: process.env.CL_TLS_CERT,
    container: process.env.CL_CONTAINER_LOCAL === "1",
    bootstrap: process.env.CL_PASSWORD_FILE,
  });
  // SQLite's temporary files (a VACUUM's copy, say) go here when set: the Docker image sets it to a
  // folder in the data volume, so a read-only container doesn't put them in /tmp, which is memory.
  if (process.env.SQLITE_TMPDIR) mkdirSync(process.env.SQLITE_TMPDIR, { recursive: true });

  const stations = new Stations({
    dataDir: config.dataDir,
    timeZone: config.timeZone,
    timeZoneSet: config.timeZoneSet,
    liveJournal: config.liveJournal,
    lockSettings: config.lockSettings,
    restrictDiscovery: access.remote && !access.container,
    demo: config.demo,
    showAircraft: config.showAircraft,
    retentionDays: config.retentionDays,
    minFreeBytes: config.minFreeBytes,
    env: config.envStations,
    log,
  });
  stations.start();

  const webDir = fileURLToPath(new URL("../dist/web", import.meta.url));
  const stopCampaign=campaign(stations,log);
  const monitor = new Monitor();
  const monitorTimer = monitor.start(stations, config.dataDir, log);
  const server = createAppServer({ access, stations, webDir, allowedHosts: config.allowedHosts, log, monitor });
  server.listen(config.port, config.bind, () => {
    log(`web page on ${access.tls ? "https" : "http"}://${config.bind === "0.0.0.0" ? "localhost" : config.bind}:${config.port}/`);
    if (access.remote) log("Owner login required. Do not publish the dashboard to the internet.");
  });

  // A failure here (disk full, say) is logged; it mustn't stop recording.
  const prune = () => {
    for (const s of stations.feeds()) {
      try {
        if(process.env.CONFIRM_RETENTION==="yes")s.store.prune(Date.now() / 1000, config.retentionDays);
        s.tracks.trim(Date.now()/1000);
      } catch (e) {
        log(`[${s.name}] couldn't remove old data: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
  prune();
  const pruneTimer = setInterval(prune, 3600_000);

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`${signal}: saving and stopping`);
    clearInterval(pruneTimer);
    clearInterval(monitorTimer);
    stopCampaign();
    server.close();
    // The unfinished periods are saved, not written: the next run carries on with them.
    await stations.close();
    releaseLock();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

try {
  main();
} catch (e) {
  log(`fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
