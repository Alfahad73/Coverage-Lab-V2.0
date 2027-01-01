# Linux

[All guides](README.md) · [العربية](linux-AR.md)

For 64-bit Intel, AMD or ARM systems such as Debian, Ubuntu, Fedora and Arch. On a Pi, read the [Raspberry Pi guide](raspberry-pi.md) first.

## Before you start

- `curl`, `tar`, `gzip` and `sha256sum`, which most systems have.
- `openssl`, only to open the page from other devices.
- Node.js 22.18 or later. If it's missing or too old, the installer offers to download the official LTS version into the program's own folder and checks its SHA-256. Your system isn't changed. On Alpine, run `apk add nodejs npm` instead.

Root isn't needed.

## Install

From a package:

```sh
tar xzf wingbits-coverage-lab-*-linux-x64.tar.gz
cd wingbits-coverage-lab-*-linux-x64
sh install.sh
```

From source, run `sh install.sh` in the folder you cloned or extracted. It asks for the language, the data folder and whether to start with the machine.

| Option | What it does |
|---|---|
| `--service` | Starts it with the machine |
| `--network` | Opens the page to other devices over HTTPS with a password |
| `--receivers=192.0.2.10,192.0.2.11` | With `--network`: the receivers that may be added from the page |
| `--data=/folder` | Where to keep the recordings |
| `--yes` | Asks nothing and takes the defaults |

Open http://127.0.0.1:8505/.

## Everyday use

With the service:

```sh
systemctl --user status coverage-lab
systemctl --user restart coverage-lab
systemctl --user stop coverage-lab
journalctl --user -u coverage-lab -f
```

Without it, `sh run.sh` runs it in the window, and Ctrl+C saves and stops it.

If it stops when you sign out, run `sudo loginctl enable-linger $USER` once.

## Open it from another device

**Without opening anything**, from the other computer:

```sh
ssh -L 8505:127.0.0.1:8505 user@machine
```

Then open http://127.0.0.1:8505/ there.

**On your network**, install with `--network --receivers=<receiver IPs>` and open `https://<machine IP>:8505/`. The certificate is made on your machine, so the browser warns the first time. The first password is in `coverage-lab/.secrets/password`; change it in **Settings**. If a firewall is on, allow port 8505 from your network only.

An existing copy keeps its settings. To change it to network access, stop it, move `coverage-lab/.env` aside, and run the installer with `--network --data=<a new folder>`, then set `DATA_DIR` in the new `.env` back to your old folder.

## Update

1. `systemctl --user stop coverage-lab`, then make a [backup](../../tools/Backup.md).
2. Extract the new package over the folder (`tar xzf … --strip-components=1 -C <folder>`), or `git pull`.
3. Run `sh install.sh` again. It keeps your settings and rebuilds a source copy.

## Remove

```sh
systemctl --user disable --now coverage-lab
rm ~/.config/systemd/user/coverage-lab.service
```

Then delete the folder. That deletes the recordings too, unless they're elsewhere.
