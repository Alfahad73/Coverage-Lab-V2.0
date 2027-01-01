# Install

[العربية](README-AR.md)

Pick the guide for your machine. Every method runs the same program and keeps its data on that machine.

| Guide | Use it when | You need |
|---|---|---|
| [Windows](windows.md) | You'll view it on a Windows 10 or 11 PC that stays on | Node.js |
| [Linux](linux.md) | A 64-bit PC, server or mini PC | Nothing: the installer can fetch Node.js |
| [Raspberry Pi](raspberry-pi.md) | A Pi 3, 4, 5 or Zero 2 W that runs day and night | 64-bit Raspberry Pi OS |
| [Docker](docker.md) | You already use containers, or a NAS | Docker with Compose |

## Ready-made package or source

- **Package**: the page is already built and the libraries are included. Download the file for your machine from the repository's **Releases** page, when one is published: `windows-x64.zip`, `linux-x64.tar.gz` or `linux-arm64.tar.gz` (Raspberry Pi). `SHA256SUMS.txt` lets you check the download.
- **Source**: **Code → Download ZIP** or `git clone`. The installer downloads the libraries and builds the page, which needs the internet and a few minutes.

## Programs and libraries

| | Needed | Notes |
|---|---|---|
| Node.js | 22.18 or later, LTS recommended | Runs the recorder. Not needed with Docker |
| npm | Comes with Node.js | Only to install from source |
| better-sqlite3 | Installed for you | The database. Ready-made for 64-bit Windows, Linux and ARM, so no compiler is needed |
| Other libraries | Installed for you | React, MapLibre GL, CesiumJS, PDFKit and others; the full list is in `coverage-lab/package.json` |
| A browser | A current Chrome, Edge, Firefox or Safari | The 3D map needs WebGL 2 |
| Python, numpy, rasterio | Optional | Only for the offline terrain tools |

32-bit systems aren't supported, because the database library has no 32-bit build.

## What the receiver needs

readsb, tar1090, dump1090-fa, PiAware and WB200 receivers work. The recorder only reads from them, so nothing is installed or changed on the receiver. It must have its own location set, and the machine running the recorder must be able to reach it.

## After installing

1. Open http://127.0.0.1:8505/ and choose the language and units.
2. Go to **Stations → Add station**, type a name and the receiver's IP address, and press **Test and add**.
3. Repeat for each receiver. See the [page guide](../guide/README.md) for everything else.

Run only one recorder on a data folder, and never forward its port to the internet.
