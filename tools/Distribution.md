# Coverage Lab Field

Independent local edition based on [Coverage Lab 1.0.0](https://github.com/wingbits/coverage-lab). Apache-2.0. See coverage-lab/LICENSE, NOTICE, CHANGES.md and THIRD-PARTY.txt. Wingbits retains its trademarks. This is a source distribution for testing, not an official Wingbits release.

## First run

Use a new folder on a computer, NAS or Raspberry Pi. Keep your receiver unchanged. Install Node.js 22.18 or newer with npm. Node 24 x64 and emulated Linux ARM64 have been exercised. Do not run this copy over another installation. Extract everything and open a terminal at the top level.

~~~sh
node tools/setup.mjs
~~~

Choose a language and new local data directory. Accept the dependency installation and build. Windows users can now run Start-Coverage-Lab.cmd. For Linux run the following commands.

~~~sh
cd coverage-lab
npm start
~~~

Open http://127.0.0.1:8505/ and select your language and distance units. Add a receiver host or data directory, test and confirm freshness before saving. For an existing WB200 feed, check Graphs Switch in Settings > Miner. The host running this program must be able to reach the receiver. LAN, approved Tailscale addresses and MagicDNS names are supported when routing and DNS permit it. Do not enter a miner key. Use only authorised, trusted feeds.

## Docker Compose

Use a recent Compose version with optional env_file support. The following first-run step makes a private random initial owner password in coverage-lab/.secrets/password. Keep this file outside version control. Verify the container user can read only the intended secret on your platform.

~~~sh
node tools/setup.mjs --container
cd coverage-lab
docker compose -f compose.fleet.yaml config --quiet
docker compose -f compose.fleet.yaml up -d --build
~~~

Publish on host loopback only. Read the initial password locally, sign in and change it in Settings. Keep the named /data volume for future recreations. Do not use two writers or an unreliable network file system. Never expose a local-only container directly to the network. The Docker configuration has not been run on all target devices. Verify reachability from inside the container, including remote station DNS. A NAS can use a private SSH tunnel to the loopback port.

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

## التثبيت السريع

استخدم مجلدًا جديدًا وثبّت Node.js مع npm، ثم نفّذ الأمر node tools/setup.mjs من مجلد الحزمة. اختر العربية وحدد مكان التخزين وأكمل البناء. على ويندوز افتح Start-Coverage-Lab.cmd وعلى لينكس نفّذ npm start من مجلد coverage-lab. افتح اللوحة المحلية واختر اللغة والوحدات، ثم اختبر عنوان مصدر بيانات المحطة قبل الحفظ. لا يحتاج WB200 إلى تثبيت أي مكوّن. لا تضف بيانات الدخول إلى حزمة التوزيع. احتفظ بالنسخ الاحتياطية خارج مجلد النشر. راجع دليل النسخ داخل tools/Backup.md.
