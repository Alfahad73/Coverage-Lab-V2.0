import { describe, expect, it } from "vitest";
import { fieldInfo, headingOf } from "../src/fleet/field.ts";
import { clip, inView, planeColor, unique } from "../web/src/lab/planes.ts";
import { altitudeColor, type Aircraft } from "../web/src/lab/atlasModel.ts";
import { glareOf } from "../web/src/lab/reliefModel.ts";

const at = (t: number, lat: number, lon: number) => ({ t, lat, lon });

describe("Aircraft direction", () => {
  it("follows the latest positions", () => {
    expect(headingOf([at(0, 20, 10), at(10, 20, 10.02)])).toBe(90);
    expect(headingOf([at(0, 20, 10), at(10, 20.02, 10), at(20, 20, 10)])).toBe(180);
  });
  it("is unknown without movement, with one position, or with old ones only", () => {
    expect(headingOf([])).toBeNull();
    expect(headingOf([at(0, 20, 10)])).toBeNull();
    expect(headingOf([at(0, 20, 10), at(10, 20.0005, 10)])).toBeNull();
    expect(headingOf([at(0, 20, 10), at(200, 20, 11)])).toBeNull();
  });
  it("is sent with a key that gives away neither address nor callsign, and not at all when hidden", () => {
    const now = Date.now() / 1000;
    const point = (t: number, lon: number) => [0xabcdef, t, 1, 1, 30000, -20, 20, lon, "SECRET1", "adsb_icao", "baro"];
    const frames = [at(now - 20, 20, 10), at(now - 2, 20, 10.04)].map((p) => ({ t: p.t, origin: null, points: [point(p.t, p.lon)] }));
    const feed = { id: "x", store: { db: { name: "nowhere/x.db" } }, receiverPosition: { lat: 20.123456, lon: 10.123456 }, tracks: { near: frames, prefs: { height: "", lat: "", lon: "" } } } as never;
    const shown = fieldInfo(feed, true).live;
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ heading: 90, ft: 30000, lon: 10.04 });
    expect(JSON.stringify(shown)).not.toMatch(/SECRET1|abcdef|11259375/i);
    expect(fieldInfo(feed, false).live).toEqual([]);
  });
});

describe("Aircraft count", () => {
  const plane = (key: string, site = 0) => ({ key, site, lat: 0, lon: 0, ft: 1, type: "baro", heading: null }) as Aircraft;
  it("counts an aircraft heard by two stations once", () => {
    expect(unique([plane("a"), plane("b"), plane("a", 1)]).map((a) => a.key)).toEqual(["a", "b"]);
  });
  it("leaves out what is beside or behind the camera", () => {
    const same = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(inView(clip(same, 0.5, -0.5, 9))).toBe(true);
    expect(inView(clip(same, 1.5, 0, 0))).toBe(false);
    expect(inView([0, 0, 0, -1])).toBe(false);
  });
  it("marks unknown altitude and ground apart from real altitudes", () => {
    const [unknown, ground, low] = [planeColor({ ft: null, type: "unknown" }), planeColor({ ft: null, type: "ground" }), planeColor({ ft: 0, type: "baro" })];
    expect(low).toBe(altitudeColor(0));
    expect(new Set([unknown, ground, low]).size).toBe(3);
  });
});

it("tones imagery down only where it is overexposed", () => {
  expect(glareOf([120, 120, 120, 255])).toBe(0);
  expect(glareOf([245, 245, 245, 255])).toBe(1);
});
