# Docker

[All guides](README.md) · [العربية](docker-AR.md)

One image recipe for 64-bit Intel/AMD and 64-bit ARM: Linux, a Raspberry Pi with a 64-bit system, a NAS, or Docker Desktop on Windows and macOS.

## Before you start

Docker Engine with the Compose plugin, version 2.24 or later. Check with `docker compose version`.

- **Debian or Raspberry Pi OS 64-bit**: follow [Docker's Debian guide](https://docs.docker.com/engine/install/debian/). Docker's separate Raspberry Pi page is for 32-bit systems only.
- **Ubuntu and others**: [Docker's install page](https://docs.docker.com/engine/install/).
- **Windows and macOS**: [Docker Desktop](https://docs.docker.com/desktop/).

Node.js isn't needed.

## Install

Get the source (`git clone`, or **Code → Download ZIP**), then:

```sh
cd coverage-lab
docker compose up -d --build
docker compose exec coverage-lab cat /data/initial-password
```

The last command prints the first owner password. Open http://127.0.0.1:8505/ on the same machine, sign in and change it in **Settings**.

It starts with two made-up demo stations. To start empty, put `DEMO=off` in a file named `.env` beside `compose.yaml` before the first start.

## Open it from other devices

In `.env` beside `compose.yaml`, list the receivers that may be added from the page, for example `CL_RECEIVER_HOSTS=192.0.2.10,192.0.2.11`. Then:

```sh
docker compose -f compose.yaml -f compose.lan.yaml up -d --build
```

Open `https://<this machine's IP>:8505/`. The certificate is made on the first start, so the browser warns once. Use the same two `-f` options in later commands. Docker's rules go around firewalls such as ufw, so never forward this port on your router.

## Add a receiver

Use its IP address. A receiver on the same machine as Docker is `host.docker.internal`, not `127.0.0.1`. Names such as `raspberrypi.local` usually don't work inside a container.

## Everyday use

| | |
|---|---|
| Status | `docker compose ps` |
| Log | `docker compose logs -f` |
| Stop, keeping the data | `docker compose down` |
| Start again | `docker compose up -d` |

It restarts with Docker. The recordings are in the volume `wingbits-coverage-lab-v2`. Never run `docker compose down -v` or delete that volume unless you want to erase them.

## Back up

```sh
docker compose stop
docker run --rm -v wingbits-coverage-lab-v2:/data:ro -v "$PWD":/out alpine tar czf /out/coverage-lab-data.tar.gz -C /data .
docker compose start
```

The file holds station addresses and the password record: keep it private.

## Update

`git pull`, or extract the new source over the folder, then `docker compose up -d --build`.

## Settings

Any setting in `.env.example` can go in `.env`. The time zone follows the machine on Linux. On Windows and macOS set it, for example `TIME_ZONE=Europe/London`.
