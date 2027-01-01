import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const magic = Buffer.from("CLVAULT1", "ascii");
const cipher = "aes-256-gcm";
const index = "manifest.clb";
const manifestLimit = 128 * 1024 * 1024;
const file = (dir, i) => join(dir, "part-" + String(i).padStart(8, "0") + ".clb");
const noEcho = new Writable({
  write(chunk, encoding, done) {
    done();
  },
});
export async function passphrase({ piped, confirm }) {
  const { stdin, stderr } = process;
  if (piped) {
    if (stdin.isTTY) throw Error("Use a hidden prompt in an interactive terminal.");
    let n = 0;
    const chunks = [];
    for await (const b of stdin) {
      n += b.length;
      if (n > 4096) throw Error("Oversized passphrase");
      chunks.push(b);
    }
    const value = Buffer.concat(chunks)
      .toString("utf8")
      .replace(/\r?\n$/, "");
    if (value.includes("\n") || value.includes("\r") || value.length < 12)
      throw Error("Supply one passphrase of 12 characters or longer");
    return Buffer.from(value);
  }
  if (!stdin.isTTY)
    throw Error(
      "Open an interactive terminal for the hidden prompt, or use --passphrase-stdin from a trusted secret manager.",
    );
  const rl = createInterface({ input: stdin, output: noEcho, terminal: true, historySize: 0 });
  const stop = new AbortController();
  rl.on("SIGINT", () => stop.abort());
  const ask = async (label) => {
    stderr.write(label);
    try {
      return Buffer.from(await rl.question("", { signal: stop.signal }));
    } finally {
      stderr.write("\n");
    }
  };
  try {
    const a = await ask("Backup passphrase (hidden): ");
    if (a.toString("utf8").length < 12 || a.length > 4096) throw Error("Use at least 12 characters, up to 4096 bytes");
    if (confirm) {
      const b = await ask("Repeat passphrase (hidden): ");
      const same = a.length === b.length && timingSafeEqual(a, b);
      b.fill(0);
      if (!same) {
        a.fill(0);
        throw Error("The passphrases do not match");
      }
    }
    return a;
  } finally {
    rl.close();
  }
}
function derive(pass, salt) {
  try {
    return scryptSync(pass, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  } finally {
    pass.fill(0);
  }
}
export function writer(folder, pass) {
  const salt = randomBytes(16);
  const key = derive(pass, salt);
  const files = [];
  return {
    async append(source, name) {
      const i = files.length;
      const nonce = randomBytes(12);
      const enc = createCipheriv(cipher, key, nonce, { authTagLength: 16 });
      enc.setAAD(Buffer.from("CLVAULT1/" + i + "/" + name));
      const hash = createHash("sha256");
      const observe = new Transform({
        transform(b, _, cb) {
          hash.update(b);
          cb(null, b);
        },
      });
      await pipeline(
        createReadStream(source),
        observe,
        enc,
        createWriteStream(file(folder, i), { flags: "wx", mode: 0o600 }),
      );
      files.push([name, hash.digest("hex"), nonce.toString("hex"), enc.getAuthTag().toString("hex")]);
    },
    async finish(metadata) {
      const body = Buffer.from(JSON.stringify({ ...metadata, version: 2, files }));
      if (body.length + 52 > manifestLimit) throw Error("Too many files for one backup");
      const iv = randomBytes(12),
        header = Buffer.concat([magic, salt, iv]);
      const enc = createCipheriv(cipher, key, iv, { authTagLength: 16 });
      enc.setAAD(header);
      const parts = [header, enc.update(body), enc.final(), enc.getAuthTag()];
      await writeFile(join(folder, index), Buffer.concat(parts), { flag: "wx", mode: 0o600 });
    },
    close() {
      key.fill(0);
    },
  };
}
export async function reader(folder, pass) {
  const path = join(folder, index);
  const info = await lstat(path);
  if (!info.isFile() || info.size < 52 || info.size > manifestLimit) throw Error("Invalid encrypted index");
  const bytes = await readFile(path);
  if (!bytes.subarray(0, 8).equals(magic)) throw Error("Unexpected backup format");
  const key = derive(pass, bytes.subarray(8, 24));
  let meta;
  try {
    const dec = createDecipheriv(cipher, key, bytes.subarray(24, 36), { authTagLength: 16 });
    dec.setAAD(bytes.subarray(0, 36));
    dec.setAuthTag(bytes.subarray(-16));
    const clear = Buffer.concat([dec.update(bytes.subarray(36, -16)), dec.final()]);
    meta = JSON.parse(clear.toString("utf8"));
  } catch {
    key.fill(0);
    throw Error("Incorrect passphrase or damaged backup index");
  }
  return {
    meta,
    async extract(i, destination) {
      const [name, sha, iv, tag] = meta.files[i];
      if (!/^[0-9a-f]{24}$/.test(iv) || !/^[0-9a-f]{32}$/.test(tag)) throw Error("Bad encrypted metadata");
      const path = file(folder, i);
      if (!(await lstat(path)).isFile()) throw Error("Invalid encrypted item");
      const dec = createDecipheriv(cipher, key, Buffer.from(iv, "hex"), { authTagLength: 16 });
      dec.setAAD(Buffer.from("CLVAULT1/" + i + "/" + name));
      dec.setAuthTag(Buffer.from(tag, "hex"));
      const hash = createHash("sha256");
      const observe = new Transform({
        transform(b, _, cb) {
          hash.update(b);
          cb(null, b);
        },
      });
      const sink = destination
        ? createWriteStream(destination, { flags: "wx", mode: 0o600 })
        : new Writable({
            write(b, _, cb) {
              cb();
            },
          });
      await pipeline(createReadStream(path), dec, observe, sink);
      if (hash.digest("hex") !== sha) throw Error("File verification failed");
    },
    close() {
      key.fill(0);
    },
  };
}
