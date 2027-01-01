const base = process.env.COVERAGE_URL || "http://127.0.0.1:8505";
try {
  const r = await fetch(base + "/api/fleet/health", { redirect: "error", signal: AbortSignal.timeout(6000) });
  if (r.status===401) { console.log("Owner login enabled. Check health from your authenticated dashboard."); process.exit(3); }
  const result = await r.json();
  console.log(JSON.stringify(result, null, 2));
  if (!r.ok || !result.healthy) process.exitCode = 1;
} catch {
  console.error("Recorder unavailable. See coverage-lab/data/session.log");
  process.exitCode = 2;
}
