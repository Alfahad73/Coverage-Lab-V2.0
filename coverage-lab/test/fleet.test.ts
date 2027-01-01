import { it, describe, expect } from "vitest";
import { Store } from "../src/store/db.ts";
import { Tracks, frames, freshness, type Point, type Frame, put } from "../src/fleet/tracks.ts";
import { study, metrics, coobserved, type StudyQuery } from "../src/fleet/study.ts";
import { validateProfile, records, saveEvent } from "../src/fleet/api.ts";
import { Gate, validatePolicy, night, policyDefaults } from "../src/fleet/policy.ts";
import { hgt, horizon, sight, profileDEM, elevation } from "../web/src/lab/relief.ts";
import type { Feed } from "../src/stations/feed.ts";
import { Poller } from "../src/service/poller.ts";
const epoch = 1789974000;
const pos = (i = 1, t = epoch): Point => [i, t, 10, 0, 30000, -15, 24.09, 58, "ABC", "adsb_icao"];
const frame = (t = epoch, n = 25): Frame => ({
  t,
  s: t,
  points: Array.from({ length: n }, (_, i) => pos(i + 1, t)),
  g: 24,
  mode: "auto",
  origin: { lat: 24, lon: 58 },
});
const samples = (n = 25) => [frame(epoch, n), frame(epoch + 1, n), frame(epoch + 2, n)];
const q: StudyQuery = {
  from: epoch,
  to: epoch + 100,
  step: 5,
  min: 0,
  max: 1300,
  low: -2000,
  high: 100000,
  private: true,
  ref: true,
  direct: false,
  replay: true,
  zone: "UTC",
};
describe("Fleet", () => {
  it("differentiates an empty fresh source from stale and offline", () => {
    expect(freshness(epoch, epoch, true)).toBe("fresh");
    expect(freshness(epoch, epoch - 21, true)).toBe("stale");
    expect(freshness(epoch, undefined, false)).toBe("offline");
    expect(freshness(epoch, undefined, true)).toBe("unavailable");
  });
  it("rejects stale inputs and never re-counts a snapshot", async () => {
    let t = epoch,
      source = epoch;
    let ok = 0,
      bad = 0;
    const p = new Poller(
      {
        refreshReceiver: async () => {},
        aircraft: async () => ({ now: source, aircraft: [] }),
        stats: async () => undefined,
      } as never,
      {
        aircraftPoll() {
          ok++;
        },
        pollFailed() {
          bad++;
        },
      } as never,
      { now: () => t },
    );
    await p.tick();
    t++;
    await p.tick();
    t += 30;
    await p.tick();
    source = t;
    await p.tick();
    expect([ok, bad]).toEqual([2, 1]);
  });
  it("uses nearest rank and does not turn missing radio metrics into zero", () => {
    const points = Array.from({ length: 100 }, (_, i) => {
      const p = pos(i);
      p[2] = i + 1;
      p[5] = null;
      return p;
    });
    expect(metrics(points)).toMatchObject({ p50: 50, p95: 95, rssi: null, mean: 50.5, aircraft: 100, continuity: null });
    expect(metrics([])).toMatchObject({ rssi: null, p95: null, max: null });
  });
  it("deduplicates fixes and filters height boundaries", () => {
    const s = study([[frame(), frame(), frame(epoch + 1)]], { ...q, low: 30000 });
    expect(s.sites[0]!.total.n).toBe(50);
    expect(s.sites[0]!.heights[4]!.n).toBe(50);
    expect(study([samples()], { ...q, high: 30000 }).sites[0]!.total.n).toBe(0);
  });
  it("matches time, position and ICAO jointly", () => {
    expect(coobserved(pos(), pos(1, epoch + 3))).toBe(true);
    expect(coobserved(pos(), pos(2))).toBe(false);
    const far = pos();
    far[6] = 25;
    expect(coobserved(far, pos())).toBe(false);
    expect(coobserved(pos(), pos(1, epoch + 4))).toBe(false);
  });
  it("uses a two-point reference pass, not the number of messages", () => {
    const r = study([samples(20), samples(25)], q);
    expect(r.sites[0]!.total.ref).toMatchObject({ matched: 20, total: 25, rate: 80 });
    expect([r.unique, r.common, r.sites[1]!.only]).toEqual([25, 20, 5]);
    expect(r.sites[0]!.sectors[0]!.ref.rate).toBe(80);
  });
  it("does not claim missed traffic without usable reference coverage", () => {
    for (const streams of [
      [samples()],
      [[], samples()],
      [samples(), samples(19)],
      [samples(), [frame()]],
      [samples(), samples().map((f) => ({ ...f, s: null }))],
      [
        samples(),
        samples().map((f) => ({ ...f, t: f.t + 30, s: f.s! + 30, points: f.points.map((p) => pos(p[0], p[1] + 30)) })),
      ],
    ]) {
      expect(study(streams, q).sites[0]!.total.ref.rate).toBeNull();
    }
  });
  it("excludes stale and non-ADS-B reference points", () => {
    const r = samples();
    r.forEach((f) => f.points.forEach((p, i) => (i % 2 ? (p[9] = "mlat") : (p[1] -= 50))));
    expect(study([samples(), r], q).sites[0]!.total.ref.total).toBe(0);
  });
  it("draws fewer fixes per aircraft in a busy period instead of refusing to open", () => {
    const ids = Array.from({ length: 50 }, (_, i) => i);
    const busy = Array.from({ length: 2400 }, (_, k) => {
      const t = epoch + k;
      return { ...frame(t), points: ids.map(() => frame(t).points[0]!).map((p, i) => Object.assign([...p], { 0: p[0] + i, 1: t }) as typeof p) };
    });
    const site = study([busy], { ...q, from: epoch, to: epoch + 2400, private: false }).sites[0]!;
    expect(site.total.n).toBe(120000);
    expect(site.trailStep).toBe(4);
    expect(site.trail.length).toBe(30000);
  });
  it("keeps gaps visible in replay and prevents track export in privacy mode", () => {
    const one = study([[frame(), frame(epoch + 70)]], { ...q, private: false });
    expect(one.sites[0]!.gaps.length).toBe(1);
    expect(one.sites[0]!.total.passes).toBe(50);
    expect(one.sites[0]!.trail[26]!.gap).toBe(1);
    const masked = study([samples()], q);
    expect(masked.sites[0]!.trail).toEqual([]);
    expect(JSON.stringify(masked)).not.toContain("ABC");
  });
  it("tracks an ordered handover without interpolating a missing position", () => {
    const result = study([[frame(epoch, 1)], [frame(epoch + 10, 1)]], q);
    expect(result.handovers).toMatchObject([{ from: 0, to: 1, id: "" }]);
    expect(study([[frame(epoch, 1)], [frame(epoch + 71, 1)]], q).handovers).toEqual([]);
  });
  it("persists compressed frame data and handles duplicate writes", () => {
    const db = new Store(":memory:");
    try {
      const tr = new Tracks(db.db),
        feed = { now: epoch, aircraft: [] };
      tr.capture(epoch, feed, [], null);
      tr.capture(epoch + 0.5, feed, [], null);
      tr.flush();
      const reopened = new Tracks(db.db);
      reopened.capture(epoch, feed, [], null);
      reopened.flush();
      expect([...frames(db.db, epoch - 1, epoch + 1)]).toHaveLength(1);
      expect(tr.duplicate).toBe(1);
    } finally {
      db.close();
    }
  });
  it("validates profiles and masks maintenance information", () => {
    expect(() => validateProfile({ lat: "123", lon: "-10", mode: "fixed" })).toThrow();
    const db = new Store(":memory:");
    try {
      const feed = { store: db, tracks: new Tracks(db.db) } as Feed;
      saveEvent(feed, { t: epoch, stop: epoch + 100, category: "experiment", title: "private-device", notes: "secret" });
      expect(records(feed, false)[0]?.detail.title).toBe("private-device");
      expect(JSON.stringify(records(feed, true))).not.toContain("secret");
      expect(db.listMarkers()).toHaveLength(1);
    } finally {
      db.close();
    }
  });
  it("gates short incidents and handles quiet times spanning midnight", () => {
    const gate = new Gate();
    const cfg = validatePolicy({ ...policyDefaults, hold: 20, quietFrom: "22:00", quietTo: "05:00" });
    expect(gate.apply([{ kind: "feed" }], cfg, 0)).toEqual([]);
    expect(gate.apply([{ kind: "feed" }], cfg, 21)).toHaveLength(1);
    gate.apply([], cfg, 25);
    expect(gate.apply([{ kind: "feed" }], cfg, 26)).toHaveLength(0);
    expect(night("01:30", cfg)).toBe(true);
    expect(night("08:00", cfg)).toBe(false);
    expect(() => validatePolicy({ ...policyDefaults, channels: ["url"] })).toThrow();
  });
  it("converts HGT north-to-south samples and isolates missing terrain", () => {
    const raw = new ArrayBuffer(2 * 1201 * 1201),
      view = new DataView(raw);
    view.setInt16(0, 125, false);
    view.setInt16(2, -32768, false);
    const d = hgt("N23E058.hgt", raw);
    expect(elevation([d], 24, 58)).toBe(125);
    expect(elevation([d], 24, 58 + 1 / 1200)).toBeNull();
    expect(sight(profileDEM([d], 23.1, 58.5, 180, 120), 10, 15000)?.complete).toBe(false);
    expect(horizon(4) / horizon(1)).toBeCloseTo(2);
    expect(
      sight(
        [
          { d: 0, z: 50, bulge: 0 },
          { d: 3, z: 500, bulge: 1 },
          { d: 6, z: 20, bulge: 0 },
        ],
        8,
        1200,
      )?.hit,
    ).toBe(3);
  });
});
