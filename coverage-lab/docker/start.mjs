// Container start: makes the first owner password and, for network access, a certificate. Then starts the recorder.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const data = process.env.DATA_DIR || "/data";
mkdirSync(data, { recursive: true });
if (!existsSync(join(data, "access.json")) && !process.env.CL_PASSWORD_FILE) {
  const file = join(data, "initial-password");
  if (!existsSync(file)) writeFileSync(file, randomBytes(18).toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
  process.env.CL_PASSWORD_FILE = file;
  console.log("First owner password is in " + file + ". Read it with: docker compose exec coverage-lab cat " + file);
}
// Without HTTPS the page answers only as localhost, which is how compose.yaml publishes it.
if (process.env.CL_LAN !== "1") process.env.CL_CONTAINER_LOCAL = "1";
else if (!process.env.CL_RECEIVER_HOSTS) console.log("Set CL_RECEIVER_HOSTS in .env to the receivers that may be added from the page.");
if (process.env.CL_LAN === "1" && !process.env.CL_TLS_CERT && !process.env.CL_TLS_KEY) {
  const dir = join(data, "tls"), key = join(dir, "key.pem"), cert = join(dir, "cert.pem");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(cert) || !existsSync(key)) {
    const r = spawnSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
      "-days", "825", "-subj", "/CN=coverage-lab", "-addext", "subjectAltName=DNS:localhost,DNS:coverage-lab.local",
      "-keyout", key, "-out", cert], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
    if (r.status !== 0) {
      console.error("Could not make the certificate: " + (r.stderr || r.error?.message));
      process.exit(1);
    }
  }
  process.env.CL_TLS_CERT = cert;
  process.env.CL_TLS_KEY = key;
}
await import("../src/main.ts");
