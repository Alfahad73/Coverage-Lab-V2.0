// First-run configuration for a NEW local copy only. No startup registration.
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { randomBytes } from "node:crypto";
const root = fileURLToPath(new URL("../coverage-lab/", import.meta.url));
process.chdir(root);
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18))
  throw Error("Node 22.18+ required");
const cli = createInterface({ input: process.stdin, output: process.stdout });
try {
  if (process.argv.includes("--container")) {
    const p = join(root, ".secrets");
    mkdirSync(p, { recursive: true, mode: 0o700 });
    const password = randomBytes(24).toString("base64url");
    writeFileSync(join(p, "password"), password + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    console.log(
      "Private initial Docker password stored in coverage-lab/.secrets/password. Keep this file private. Change the password in Settings after sign-in.",
    );
  } else {
    const file = join(root, ".env");
    if (existsSync(file))
      throw Error(
        "Existing .env preserved. For updates, rebuild the existing copy instead.",
      );
    const language = process.argv.includes("--check")
      ? "en"
      : await cli.question("English [en] / العربية [ar] / Français [fr]  ");
    const msg = (e, a, f) =>
      language === "ar" ? a : language === "fr" ? f : e;
    const path = process.argv.includes("--check")
      ? "data"
      : (
          await cli.question(
            msg(
              "New data directory [data]  ",
              "مجلد جديد لحفظ البيانات [data]  ",
              "Nouveau dossier de données [data]  ",
            ),
          )
        ).trim() || "data";
    const dst = resolve(root, path);
    if (/["\r\n\0]/.test(dst) || existsSync(join(dst, "stations.json")))
      throw Error(
        "Select a new storage folder. Existing station files were preserved.",
      );
    if (process.argv.includes("--check")) console.log("Ready for setup");
    else {
      const action = await cli.question(
        msg(
          "Install packages and build now? [Y/n]  ",
          "تثبيت الاعتمادات وبناء اللوحة الآن؟ [Y/n]  ",
          "Installer et compiler maintenant ? [Y/n]  ",
        ),
      );
      if (!/^n/i.test(action)) {
        for (const args of [
          ["ci", "--ignore-scripts"],
          ["run", "build"],
        ]) {
          const win = process.platform === "win32";
          const result = spawnSync(win ? "cmd.exe" : "npm", win ? ["/d","/c","npm.cmd",...args] : args, {
            shell: false,
            stdio: "inherit",
          });
          if (result.status !== 0)
            throw Error("Build failed. No configuration written.");
        }
      }
      mkdirSync(dst, { recursive: true, mode: 0o700 });
      writeFileSync(
        file,
        'BIND=127.0.0.1\nPORT=8505\nDEMO=off\nDATA_DIR="' +
          dst.replaceAll("\\", "/") +
          '"\nCONFIRM_RETENTION=no\n',
        { flag: "wx", mode: 0o600 },
      );
      console.log(
        msg(
          "Start the recorder, then choose language and units in the browser and test your receiver.",
          "شغّل المسجّل واختر اللغة والوحدات ثم اختبر اتصال المحطة في المتصفح.",
          "Démarrez la collecte, choisissez la langue et les unités, puis testez la station.",
        ),
      );
      console.log(
        "Windows  Start-Coverage-Lab.cmd\nLinux    cd coverage-lab && npm start\nhttp://127.0.0.1:8505/",
      );
    }
  }
} finally {
  cli.close();
}
