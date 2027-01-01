# Coverage Lab reference

Background on the recorder and its settings, based on the guide of the original [Coverage Lab 1.0.0](https://github.com/wingbits/coverage-lab). Its pictures show the original pages. For this version's pages, see the [page guide](../docs/guide/README.md).

Records your ADS-B receiver's coverage over time, so you can see what a change to the antenna, gain or placement did. It reads from readsb/tar1090 or dump1090-fa and only reads; it never writes to the receiver. Everything stays on your machine.

![The Live page: the receiver's numbers, and coverage for the last hour by direction and distance, with the aircraft in view](docs/images/live.png)

## Install

See the [install guides](../docs/install/README.md) for Windows, Linux, Raspberry Pi and Docker.

On the first start, two demo stations with 8 days of made-up data are added, and you're offered a guided tour. Add your receiver on the Stations page straight away: the demo stations can stay beside it while it builds up history, so you can learn the pages on a full week of data. Remove them in one click whenever you like, and add them back from the Stations page at any time. Set `DEMO=off` to start without them.

## Pages

**Live:** the last 10, 30 or 60 minutes: coverage by direction and distance, and the aircraft in view (above).

**Timeline:** any window of the recorded history. Drag the window along the timeline to scrub through it, and every chart below redraws as you go, so you can watch coverage change hour by hour, or across a change you made.

![The Timeline page: a day of history as bars, and the chosen window's coverage](docs/images/timeline.png)

Below the coverage: how low it hears at each distance, and the receiver's stats over time. The altitude chart has a 3D view too, to turn around and see where the floor rises: trees, roofs or hills in the way.

![How low it hears at each distance: positions by distance and altitude, with the lowest altitude heard as a line](docs/images/altitude.png)

![The 3D view: each 5° cell raised to the lowest altitude heard there](docs/images/3d-floor.png)

**Compare:** before and after a marker (with a reference window to show normal variation), or two stations over the same time.

![Compare: coverage before and after raising the mast, on the same scale, with the before reach drawn on the after](docs/images/compare-polar.png)

**Markers:** notes of what changed and when. Gain changes and receiver restarts are added automatically.

**Stations:** add, test, pause and remove stations. One install can record several.

The **?** button at the top gives a short tour of the page on show.

## Settings

All optional, in `.env` or as environment variables. `.env.example` describes each one. The main ones:

| Setting | |
|---|---|
| `FEED` / `FEEDS` | Set stations here instead of on the page |
| `TIME_ZONE` | For hours and days, e.g. `Europe/London`. Unset, it's the machine's, or the one chosen on the Stations page |
| `LOCK_SETTINGS=on` | Read-only page |
| `SHOW_AIRCRAFT=off` | Hide individual aircraft, show only how many |
| `DEMO=off` | No demo stations on a first start |
| `RETENTION_*_DAYS` | How long 10-minute, hourly and daily history are kept |
| `PORT`, `BIND`, `ALLOWED_HOSTS` | Where the page is served, and extra host names it answers to |

## Privacy and access

- Owner sign-in is optional and off by default, except in the Docker setup. Without it, anyone who can reach the machine on port 8505 can open the page, including your Tailscale network. It isn't built to be exposed to the internet: share it more widely at your own risk.
- If others can open it, set `LOCK_SETTINGS=on`. The Live page's aircraft list (callsign, distance, bearing) doesn't show your location, but anyone can work it out to within a few hundred metres by looking up those aircraft on a public tracking map, so also set `SHOW_AIRCRAFT=off`.
- No telemetry, no accounts. The page loads nothing from the internet, except when you start a real map: the 3D map, a real map behind the coverage map or flight replay, or the terrain reading. Until you press the button it stays off. Then your browser streams terrain, imagery and buildings for the area you view from public map services, which shows them roughly where the station is. Set `CL_ONLINE_MAPS=off` to remove it. High-detail imagery needs your own Esri key, which is kept in your browser.

## Running from source

It needs Node.js 22.18 or later:

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Settings come from `.env` in the folder it's started from. Data goes in `./data` unless `DATA_DIR` is set. `npm test` runs the tests.

## Contributing

Ideas, bug reports and pull requests are welcome, picked by how well they fit: see [CONTRIBUTING](CONTRIBUTING.md).

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for the copyright and attribution that copies and changed versions must carry.

The Wingbits name and logo aren't covered by the license: a changed version must not use them as its own branding.
