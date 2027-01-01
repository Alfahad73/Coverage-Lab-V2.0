# Geographic Atlas · private offline data

Open [the atlas](http://127.0.0.1:8505/atlas). This page explains how to prepare a local map package for a site. Keep all receiver folders, cached source data, images and the private local manuals out of public releases. The atlas uses the existing application's authentication and rejects imagery and vector requests in a sharing session. Location is visible in the ordinary atlas.

## Build

Use the repository's pinned npm lockfile. In coverage-lab, run npm ci followed by npm run build. Vite copies the required Cesium assets, workers and bundled notices to dist/web/globe. The application imports a separate Cesium engine chunk only on demand. The JavaScript reference mesh decoder avoids relaxing the local content security policy. Local scenes do not depend on a commercial provider.

## A new data folder

In a separate Python 3.12 environment install rasterio, numpy, Pillow, osmium and shapely. Use the root of a new site's private package in place of SITE. Never point a preparation command at a collection of stations unless you intend to rebuild all the matching inputs. Back up first.

    node tools/site.mjs SITE 6
    python tools/terrain.py SITE/field-site.json
    python tools/atlas-imagery.py SITE
    python tools/atlas-osm.py SITE PATH_TO_REGION.osm.pbf

The first command supplies 6 m above ground as an example. Confirm the elevation and position locally. Terrain and imagery fetch whole source tiles and disclose the approximate region. A single Sentinel scene must cover the full square. The script selects from the 100 most recent matches or a local Earth Search response list saved as PREFIX0.json. For another date window, supply PREFIX as the second argument. The optional atlas-rgb.py takes the same arguments and uses three full 10 m reflectance assets in place of a clipped visual composite. It keeps the existing visual image if a band has missing pixels.

Use a current PBF for the region from [Geofabrik](https://download.geofabrik.de/asia/gcc-states/) and verify its checksum. The script was designed and tested for GCC input. It processes tagged nodes and ways, excludes unclosed building outlines and does not assemble multipolygon relations. Record the correct provider name for a different region. context, near and far are gzipped GeoJSON. near covers representative points within 1.2 km. Local vectors and imagery are site-specific. An origin mismatch of 50 m or more disables the linked package. Monitor the data volumes separately from SQLite. A building tag is not a field measurement.

## Optional remote tiles

The server defaults to local assets only. An operator may separately opt in with CL_ATLAS_REMOTE=1 on start, then select Cesium 3D and Online 3D. Enter a restricted browser credential only for the selected service and use Apply. A provider may receive a tile footprint, credential and network address. Switching back to Local and pressing Apply removes its layer. Avoid enabling this on a public installation. Google geocoding is not used. Do not cache commercial tiles, hide credits, or redistribute imagery in breach of provider terms. Test provider attribution, geographic support and usage terms on the intended account before distribution. The field tests used neither hosted product.

- [OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright)
- [Copernicus terms](https://dataspace.copernicus.eu/terms-and-conditions) and [Earth Search](https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md)
- [Cesium OSM Buildings](https://cesium.com/platform/cesium-ion/content/cesium-osm-buildings/)
- [Google coverage](https://developers.google.com/maps/documentation/javascript/3d/coverage) and [attribution requirements](https://developers.google.com/maps/documentation/tile/policies)
- [MapLibre](https://maplibre.org/maplibre-gl-js/docs/) and [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)
