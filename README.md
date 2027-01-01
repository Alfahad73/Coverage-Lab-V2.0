# Wingbits Coverage Lab V2.0

A local dashboard that records and analyses the coverage of your ADS-B stations over time, in English, Arabic and French. It only reads from the receiver, and your data stays on your machine.

[العربية](README-AR.md) · [Changes](CHANGES.md) · [Atlas](tools/Atlas.md) · [Backup](tools/Backup.md) · [Install and containers](tools/Distribution.md)

![Live coverage](coverage-lab/docs/images/live.png)

## Features

- Live coverage, timeline, altitude and 3D views, and before/after comparison
- Several stations in one install, with signal, gain and sector analysis
- Geographic atlas with terrain and an offline 3D globe
- Alerts, daily and weekly reports, and storage monitoring
- Optional owner sign-in, privacy mode, and encrypted backups

## Install

Node.js 22.18 or later:

```sh
node tools/setup.mjs
```

On Windows, open `Start-Coverage-Lab.cmd`. On Linux, run `npm start` in `coverage-lab`. Then open http://127.0.0.1:8505/ and add your receiver on the Stations page.

## Layout

| Path | Contents |
|---|---|
| `coverage-lab/` | The recorder, its API and the web interface |
| `tools/` | Setup, health check, backup and map preparation |
| `output/sector-report/` | Standalone before/after sector report |
| `control.mjs`, `*.cmd` | Start, stop and check the recorder |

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
