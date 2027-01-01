// First-run configuration for a NEW local copy only. Never changes an existing one and never registers startup.
//   node tools/setup.mjs [--yes] [--language=en|ar|fr] [--data=folder] [--network] [--receivers=ip,ip] [--check]
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { randomBytes } from "node:crypto";

const root = fileURLToPath(new URL("../coverage-lab/", import.meta.url));
process.chdir(root);
const has = (k) => process.argv.includes("--" + k);
const option = (k) => process.argv.find((a) => a.startsWith("--" + k + "="))?.slice(k.length + 3);
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error("Node.js 22.18 or later is required. This is " + process.version + ".");
  process.exit(1);
}
const quiet = has("yes") || has("check");
const cli = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => (quiet ? "" : cli.question(q));
try {
  const file = join(root, ".env");
  if (existsSync(file)) throw Error("Existing .env kept. For updates, rebuild the existing copy instead (see docs/install).");
  const language = option("language") ?? (await ask("Language for these questions: English [en] / العربية [ar] / Français [fr]  "));
  const msg = (e, a, f) => (language === "ar" ? a : language === "fr" ? f : e);
  const path =
    option("data") ??
    ((await ask(msg("New data folder [data]  ", "مجلد جديد لحفظ البيانات [data]  ", "Nouveau dossier de données [data]  "))).trim() || "data");
  const dst = resolve(root, path);
  if (/["\r\n\0]/.test(dst) || existsSync(join(dst, "stations.json")))
    throw Error("Select a new storage folder. Existing station files were kept.");
  const receivers = option("receivers") ?? "";
  if (!/^[\w.:,-]*$/.test(receivers)) throw Error("--receivers takes addresses separated by commas.");
  if (has("check")) console.log("Ready for setup");
  else {
    // A ready-made package already has the built page and its libraries.
    if (!existsSync(join(root, ".packaged"))) {
      const action = await ask(
        msg("Install packages and build now? [Y/n]  ", "تثبيت الاعتمادات وبناء اللوحة الآن؟ [Y/n]  ", "Installer et compiler maintenant ? [Y/n]  "),
      );
      if (!/^n/i.test(action)) {
        for (const args of [["ci", "--ignore-scripts"], ["run", "build"]]) {
          const win = process.platform === "win32";
          const result = spawnSync(win ? "cmd.exe" : "npm", win ? ["/d", "/c", "npm.cmd", ...args] : args, { shell: false, stdio: "inherit" });
          if (result.status !== 0) throw Error("Build failed. No configuration written.");
        }
      }
    }
    const lines = ["BIND=" + (has("network") ? "0.0.0.0" : "127.0.0.1"), "PORT=8505", "DEMO=off", 'DATA_DIR="' + dst.replaceAll("\\", "/") + '"', "CONFIRM_RETENTION=no"];
    if (has("network")) {
      // Other devices reach the page over HTTPS with an owner password.
      const secrets = join(root, ".secrets"), key = join(secrets, "key.pem"), cert = join(secrets, "cert.pem"), password = join(secrets, "password");
      mkdirSync(secrets, { recursive: true, mode: 0o700 });
      if (!existsSync(cert) || !existsSync(key)) {
        const r = spawnSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "825",
          "-subj", "/CN=coverage-lab", "-addext", "subjectAltName=DNS:localhost,DNS:coverage-lab.local", "-keyout", key, "-out", cert],
          { stdio: ["ignore", "ignore", "inherit"] });
        if (r.status !== 0) throw Error("openssl is needed to make the certificate. No configuration written.");
      }
      if (!existsSync(password)) writeFileSync(password, randomBytes(18).toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
      const p = (x) => '"' + x.replaceAll("\\", "/") + '"';
      lines.push("CL_TLS_CERT=" + p(cert), "CL_TLS_KEY=" + p(key), "CL_PASSWORD_FILE=" + p(password), "CL_RECEIVER_HOSTS=" + receivers);
    }
    mkdirSync(dst, { recursive: true, mode: 0o700 });
    writeFileSync(file, lines.join("\n") + "\n", { flag: "wx", mode: 0o600 });
    console.log(
      msg(
        "Ready. Start the recorder, then choose the page's language and units in the browser and add your receiver.",
        "اكتمل الإعداد. شغّل المسجّل واختر لغة الصفحة والوحدات من المتصفح ثم أضف محطتك.",
        "Prêt. Démarrez la collecte, choisissez la langue et les unités, puis ajoutez votre station.",
      ),
    );
    if (has("network")) console.log("First owner password: coverage-lab/.secrets/password (change it in Settings).");
    console.log(
      (process.platform === "win32" ? "Start-Coverage-Lab.cmd" : "sh run.sh") + "\n" + (has("network") ? "https://<this machine's IP>:8505/" : "http://127.0.0.1:8505/"),
    );
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  cli.close();
}
