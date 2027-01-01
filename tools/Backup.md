# Backup and restore

Run the commands from the folder that contains `coverage-lab` and `tools`. They need Node.js 22.18 or later and an installed copy. Recording can go on during a backup. The destination must be a **new** folder, and can be on another drive.

## Encrypted backup

```powershell
node tools/backup.mjs save E:/Backups/coverage-001 --encrypted
node tools/backup.mjs verify E:/Backups/coverage-001 --encrypted
node tools/backup.mjs restore E:/Backups/coverage-001 D:/Coverage-Restore-NEW --encrypted
```

- Use your own paths. Type a long, unique passphrase of at least 12 characters in the hidden prompt, and keep it in a password manager: there's no recovery key.
- The folder holds an encrypted index, `manifest.clb`, and `part-*.clb` files. Move it as a whole. File names are hidden; the number and rough size of files aren't.
- Everything is checked before the restore folder is made. Restored files are **not encrypted**. Check `DATA_DIR` in the restored `.env` before starting, so it doesn't point at the original recordings, and never run two recorders on one data folder.
- `.secrets`, locks, temporary files and packages are left out. `.env` and `access.json` are included, so keep every backup private.

## Plain snapshots and recovery

The original commands still accept local snapshots made before encryption was added. Use only trusted sources. A plain backup includes private settings and station data. Anyone with access can read it. Keep it on a protected disk.

```sh
node tools/backup.mjs save backups/snapshot-new
node tools/backup.mjs verify backups/snapshot-new
node tools/backup.mjs restore backups/snapshot-new ../coverage-restored-new
```

For encrypted backups append `--encrypted` to each command. Enter a dedicated passphrase in the hidden prompt. Store it separately. For automation, a trusted secret manager can provide one UTF-8 line with `--passphrase-stdin`. Avoid command-line secrets and shell history. Select another drive using the destination directory. Use a new destination for each snapshot and restore. During save and verification, allow enough private local temporary space for the largest database. Temporary plaintext may remain after sudden interruption. Restored files are plaintext.

For an external data root, add `--data-dir /path/to/data` to the save command. This replaces the default data folder in the snapshot. Recovery places it at `coverage-lab/data`. Review any old absolute paths and credentials before launching the restored copy. Reinstall dependencies and rebuild. Keep the original data until you have validated the recovered history. App dependencies, temporary files, runtime locks, `.secrets`, and release bundles are skipped. Preserve external bootstrap credentials separately. Existing `.env` and `access.json` are included. A live SQLite backup is consistent per database. The newest buffered samples may not yet be durable, and different files may represent different times.

## Format and verification

The encrypted format uses Node's [cryptography library](https://nodejs.org/api/crypto.html) with AES-256-GCM, random 96-bit nonces, and 128-bit authentication tags. The encrypted index and each item are authenticated. A random 128-bit salt and scrypt derive the per-backup key with N = 131072, r = 8 and p = 1. See [OWASP guidance on storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html) and [scrypt parameters](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Each file has a SHA-256 digest and each SQLite file is checked with `integrity_check`. The CLI validates all parts before creating a restore directory. Verification of plaintext snapshots cannot authenticate their origin. The integrity checks assume trusted local folders and do not protect unlocked systems or data displayed on screen.

Run `node --test tools/backup.test.mjs` to check synthetic backups in disposable local directories.
