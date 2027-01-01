# Changes from upstream

## 2.1.0

- Fleet overview opens with a plain verdict for each station, compared with what is usual for the hour, and what happened since your last visit.
- Alerts show what is open first and put repeats on one line, with Quiet, Balanced and Sensitive settings.
- Coverage map and flight replay can be shown on a real street or satellite map, started on demand.
- Flight replay has a timeline of busy times and gaps, aircraft shapes with their tracks, and a flight search.
- Detection matrix is a heatmap that names the weakest direction and leads to the map or the terrain there.
- Terrain & antenna shows the horizon in every direction and what a higher antenna would add.
- One option bar on the analysis pages, and the same colours everywhere in the light and dark themes.

## 2.0.0

- 3D map with real terrain, satellite imagery and buildings, started on demand, with reception layers, aircraft and line of sight.
- Installers for Windows, Linux and Raspberry Pi, ready-made packages, a Docker setup with optional HTTPS access, and an install guide for each.
- Flight replay opens for busy stations by drawing fewer fixes per aircraft.
- One-step station adding, with help by receiver type and removable demo stations.
- Geographic atlas with an offline 3D globe, satellite imagery and local building data.
- Multi-station dashboards in English, Arabic and French.
- Signal, gain and sector analysis, storage monitoring, alerts and local reports.
- Owner sign-in, privacy mode, encrypted backup and restore.
- Health check, first-run setup and optional Windows startup.

## Basis

Independent modifications to Coverage Lab 1.0.0, upstream 5c97af8. No endorsement by Wingbits. Original license and attribution are in LICENSE and NOTICE. Changes include recorder durability and timing, fleet analysis, storage monitoring, site profiles and maps, alerts and local reports, access controls, multilingual dashboards and packaging.

Every file under `coverage-lab/src/fleet`, `coverage-lab/web/src/lab` and `tools` is new. The other changed files are listed below.

- coverage-lab/.dockerignore
- coverage-lab/.env.example
- coverage-lab/.gitignore
- coverage-lab/Dockerfile
- coverage-lab/package-lock.json
- coverage-lab/package.json
- coverage-lab/src/collector/accumulator.ts
- coverage-lab/src/collector/collector.ts
- coverage-lab/src/collector/positions.ts
- coverage-lab/src/config.ts
- coverage-lab/src/main.ts
- coverage-lab/src/server/history.ts
- coverage-lab/src/server/http.ts
- coverage-lab/src/server/markers-api.ts
- coverage-lab/src/server/stations-api.ts
- coverage-lab/src/service/poller.ts
- coverage-lab/src/service/source.ts
- coverage-lab/src/stations/feed.ts
- coverage-lab/src/stations/manager.ts
- coverage-lab/src/stations/registry.ts
- coverage-lab/src/store/db.ts
- coverage-lab/web/index.html
- coverage-lab/web/src/App.tsx
- coverage-lab/web/src/StationsPage.tsx
- coverage-lab/web/src/main.tsx
- coverage-lab/compose.lan.yaml
- coverage-lab/docker/start.mjs
- coverage-lab/docs/coverage-lab.service
- coverage-lab/src/recorder-lock.ts
- coverage-lab/src/server/access.ts
- coverage-lab/src/server/analysis.ts
- coverage-lab/src/server/monitor.ts
- coverage-lab/src/server/online-maps.ts
- coverage-lab/src/server/usual.ts
- coverage-lab/vite.config.ts
- coverage-lab/web/src/WingbitsLogo.tsx (removed)
- coverage-lab/.github (moved to the repository root, image publishing removed)
- coverage-lab/README.md (note added at the top)
