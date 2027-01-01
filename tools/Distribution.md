# Coverage Lab Field

Independent local edition based on [Coverage Lab 1.0.0](https://github.com/wingbits/coverage-lab). Apache-2.0. See coverage-lab/LICENSE, NOTICE, CHANGES.md and THIRD-PARTY.txt. Wingbits retains its trademarks. This is a source distribution for testing, not an official Wingbits release.

Install steps for Windows, Linux, Raspberry Pi and Docker are in [docs/install](../docs/install/README.md). `node tools/package.mjs` makes the ready-made packages on Linux, into `release/`; the **Packages** workflow does the same and tries each one.

## Privacy, backup and recovery

Remote access and automatic deletion are disabled by default. An owner sign-in can be enabled locally under Settings. For authenticated remote deployments configure CL_TLS_CERT, CL_TLS_KEY and a pre-existing owner or CL_PASSWORD_FILE, set CL_RECEIVER_HOSTS explicitly and review ALLOWED_HOSTS. Do not expose the service to the public internet. Browser credentials expire and restart invalidates sessions.

Use tools/Backup.md for backup and restore to a new folder. Pass --data-dir with a custom data location. Preserve the protected storage, including access.json and private .env. The original archives can hold identifiers. Inspect every export before sharing. No Telegram, Discord or email accounts are included.

## Optional terrain

Use Python with numpy and rasterio in a separate environment. When your station has saved recent positions, use the station data folder containing coverage-lab.sqlite. The first command reads a recorded origin locally, the second downloads whole one-degree tiles from AWS and stores the resulting private DEM cache. Replace the example height of 6 m and path. Tile selections can disclose an approximate region to the data service. Keep these files private.

~~~sh
node tools/site.mjs STATION_FOLDER 6
python tools/terrain.py STATION_FOLDER/field-site.json
~~~

The geographic map uses [MapLibre](https://maplibre.org/) and public-domain [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) data locally. [Copernicus DEM](https://registry.opendata.aws/copernicus-dem/) is optional and subject to [its license and source attribution requirements](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM). DEM tiles and private station data are excluded. Modelled line of sight uses an effective Earth radius, with k adjustable. Terrain is approximate and can include vegetation and buildings. Radio performance requires measured comparisons.
