import { useState, useMemo, useEffect } from "react";
import type { Map as GLMap } from "maplibre-gl";
import type { FeatureCollection } from "geojson";
import { useResource, get } from "./shared.tsx";
import type { FieldInfo } from "../../../src/fleet/field.ts";
import {
  describeRay,
  empty,
  fixture,
  pxQuality,
  structureSet,
  cyclicPick,
  geo,
  type Quality,
  type Texture,
  type LayerName,
  type Picked,
} from "./atlasModel.ts";
import { paintBase, setImage, setFeatures } from "./cartography.ts";
import type { LatLon } from "../../../src/collector/geo.ts";
import type { DemSet } from "./ground.ts";
export function useSurface(
  id: string,
  site: FieldInfo | null | undefined,
  o: LatLon | undefined | null,
  dem: DemSet | null,
  mode: LayerName,
  m: GLMap | null,
  zoom: number,
  three: boolean,
  light: number,
  solar: number,
  night: boolean,
  shadows: boolean,
  contour: boolean,
  street: boolean,
  buildings: boolean,
  quality: Quality,
  focus: LatLon | null,
  imagery: boolean,
) {
  const globe = mode === "globe",
    target = site?.atlas;
  const vectors = target?.vectors && o && buildings;
  const near = useResource(vectors ? id + "/near" : "", (s) =>
    get<FeatureCollection>(fixture(id, "near"), s),
  );
  const far = useResource(
    vectors && (globe || zoom >= 10 || mode === "buildings") ? id + "/far" : "",
    (s) => get<FeatureCollection>(fixture(id, "far"), s),
  );
  const roads = useResource(
    target?.vectors && street && zoom > 8 && !globe ? id + "/context" : "",
    (s) => get<FeatureCollection>(fixture(id, "context"), s),
  );
  const features = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: [...(near.data?.features ?? []), ...(far.data?.features ?? [])],
    }),
    [near.data, far.data],
  );
  const district = useMemo(
    () => (o && far.data ? cyclicPick(features.features, o) : null),
    [o, features, far.data],
  );
  const structures = useMemo(() => {
    if (!o || !buildings) return [];
    const center = globe && focus ? focus : (focus ?? o);
    const local = globe
      ? 3
      : zoom > 15
        ? 1.55
        : zoom > 13
          ? 3.2
          : zoom > 11
            ? 6
            : 12;
    return structureSet(
      features,
      center,
      local,
      [1000, 3000, 6500, 15000][quality]!,
    );
  }, [features, focus, o, zoom, quality, buildings, globe]);
  const districtStructures = useMemo(
    () =>
      globe && district && buildings
        ? structureSet(features, geo(district), 1, 850)
        : [],
    [globe, district, features, buildings],
  );
  const [relief, update] = useState<{
      d: DemSet;
      layers: Texture[];
      globe: boolean;
    } | null>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    if (!dem) return;
    const urls: string[] = [];
    let job: Worker | undefined;
    const delay = setTimeout(() => {
      job = new Worker(new URL("./relief.worker.ts", import.meta.url), {
        type: "module",
      });
      const layers: Texture[] = [];
      job.onmessage = (e) => {
        const { blob, index, bounds } = e.data;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        layers[index] = { url, bounds };
        if (index === dem.grids.length - 1) {
          update({ d: dem, layers, globe });
          fail(false);
          job?.terminate();
        }
      };
      job.onerror = () => fail(true);
      job.postMessage({
        dem,
        night,
        sun: light,
        elev: solar,
        contour,
        shadow: shadows,
        quality,
        globe,
      });
    }, 150);
    return () => {
      clearTimeout(delay);
      job?.terminate();
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [dem, night, light, solar, shadows, quality, contour, globe]);
  const layers = useMemo(
    () =>
      relief && relief.d === dem && relief.globe === globe ? relief.layers : [],
    [dem, relief, globe],
  );
  const image = target?.imagery;
  const photo: Texture | undefined =
    imagery && image && o
      ? globe || zoom > 8
        ? {
            bounds: image.bounds,
            url: fixture(
              id,
              quality === 0 || (!globe && zoom < 11) ? "overview" : "ortho",
            ),
          }
        : undefined
      : undefined;
  useEffect(() => {
    if (!m?.getLayer("houses") || globe) return;
    m.setPixelRatio(pxQuality[quality]!);
    const before = m.getLayer("shade") ? "shade" : "lots";
    const under = m.getLayer("ortho") ? "ortho" : before;
    setImage(m, "farTerrain", layers[0], 1, under);
    setImage(m, "nearTerrain", layers[1], 1, under);
    setImage(m, "ortho", photo, night ? 0.62 : 1, before);
    paintBase(m, {
      sun: light,
      elev: solar,
      night,
      street,
      houses: buildings,
      three,
      relief: !!dem,
      shade: shadows,
      photo: !!photo,
    });
  }, [
    m,
    globe,
    light,
    solar,
    night,
    street,
    buildings,
    three,
    quality,
    dem,
    shadows,
    layers,
    photo?.url,
  ]);
  useEffect(() => {
    if (m?.getLayer("houses")) setFeatures(m, "structures", structures);
  }, [m, structures]);
  useEffect(() => {
    if (m?.getLayer("roads"))
      setFeatures(m, "context", roads.data?.features ?? []);
  }, [m, roads.data, globe]);
  return {
    pictures: photo ? [...layers, photo] : layers,
    structures,
    districtStructures,
    district,
    features,
    error: failed || near.error || far.error || roads.error,
    painted: !!layers.length,
  };
}
