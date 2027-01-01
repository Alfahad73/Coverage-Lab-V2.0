# Wingbits Coverage Lab V2.0

A local dashboard that records and analyses the coverage of your ADS-B stations over time, in English, Arabic and French. It only reads from the receiver, and your data stays on your machine.

[العربية](README-AR.md) · [Page guide](docs/guide/README.md) · [Changes](CHANGES.md) · [Atlas](tools/Atlas.md) · [Backup](tools/Backup.md) · [Install](docs/install/README.md)

![Live coverage](docs/guide/images/live.png)

## Features

- Live coverage, timeline, altitude and 3D views, and before/after comparison
- Several stations in one install, with signal, gain and sector analysis
- 3D map with real terrain, satellite imagery and buildings, loaded only when you start it
- Coverage analysis atlas with an offline 3D globe
- Alerts, daily and weekly reports, and storage monitoring
- Optional owner sign-in, privacy mode, and encrypted backups

## Install

| System | Guide | In short |
|---|---|---|
| Windows 10/11 | [windows.md](docs/install/windows.md) | Install Node.js, open `Install-Coverage-Lab.cmd`, then `Start-Coverage-Lab.cmd` |
| Linux, 64-bit | [linux.md](docs/install/linux.md) | `sh install.sh` |
| Raspberry Pi, 64-bit | [raspberry-pi.md](docs/install/raspberry-pi.md) | `sh install.sh --service` |
| Docker | [docker.md](docs/install/docker.md) | `cd coverage-lab && docker compose up -d --build` |

Then open http://127.0.0.1:8505/. What each one needs, including programs and libraries, is in the [install overview](docs/install/README.md).

## Screenshots

From the running program with its demo stations. Every page is explained, with its controls and options, in the [page guide](docs/guide/README.md).

| | |
|---|---|
| Fleet overview<br>![Fleet overview](docs/guide/images/fleet.png) | 3D map with live aircraft<br>![3D map](docs/guide/images/atlas-aircraft.png) |
| Timeline<br>![Timeline](docs/guide/images/timeline.png) | Coverage map<br>![Coverage map](docs/guide/images/map.png) |
| Compare<br>![Compare](docs/guide/images/compare.png) | Reports<br>![Reports](docs/guide/images/reports.png) |

## Add your stations

On the Stations page choose **Add station**, type a name and the receiver's address, and press **Test and add**. Repeat for each receiver. readsb, tar1090, dump1090-fa, PiAware and WB200 receivers work with just their IP address; the receiver must have its own location set. To look around first, choose **Try it with demo stations** and remove them when you're done.

## 3D map

The map stays off, with no map code or tiles loaded, until you press **Start 3D map**, and releases its memory when you stop it. It works for any location, with no preparation. While it runs, the browser fetches terrain and imagery from [Mapterhorn](https://mapterhorn.com/attribution/), roads and names from [OpenFreeMap](https://openfreemap.org/), and buildings from [Overture Maps](https://overturemaps.org/), so those services see your IP address and the area you view.

The free imagery has 10-metre pixels. For sharp close-ups, enter your own [ArcGIS](https://location.arcgis.com/) key under the map; it's kept in that browser only and sent only to Esri. Set `CL_ONLINE_MAPS=off` to keep the page fully offline.

## Layout

| Path | Contents |
|---|---|
| `coverage-lab/` | The recorder, its API and the web interface |
| `tools/` | Setup, health check, backup and map preparation |
| `output/sector-report/` | Standalone before/after sector report |
| `docs/` | Install guides and the page guide |
| `install.sh`, `run.sh` | Install and run on Linux and Raspberry Pi |
| `control.mjs`, `*.cmd` | Install, start, stop and check on Windows |

## Tests

```sh
cd coverage-lab
npm ci
npm run typecheck
npm test
```

## Private data

Recordings, station locations, `.env` and generated reports are excluded from version control. Keep them out of issues and commits.

## License

[Apache License 2.0](LICENSE). An independent modified version of [Coverage Lab 1.0.0](https://github.com/wingbits/coverage-lab) by Wingbits, and not an official Wingbits release. See [NOTICE](NOTICE) and [CHANGES](CHANGES.md). The Wingbits name and logo are trademarks of Wingbits.
