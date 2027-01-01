import { describe, expect, it } from "vitest";
import { createExpression, v8 } from "@maplibre/maplibre-gl-style-spec";
import { pixelsPerMetre, roofColor, shadowOffset, wallImage, wallZoom } from "../web/src/lab/facades.ts";

const value = (expression: unknown, spec: unknown, properties: Record<string, unknown>, zoom = 17) => {
  const e = createExpression(expression as never, spec as never);
  if (e.result !== "success") throw Error(JSON.stringify(e.value));
  return e.value.evaluate({ zoom }, { type: "Polygon", properties } as never);
};
const spec = v8 as unknown as Record<string, Record<string, unknown>>;

describe("Buildings close up", () => {
  it("gives tall buildings the glass front and others a wall, even with no id or height", () => {
    const at = (p: Record<string, unknown>) => String(value(wallImage(17), spec["paint_fill-extrusion"]!["fill-extrusion-pattern"], p));
    expect(at({ id: "a1", height: 60 })).toBe("wall-3-17");
    expect(at({ id: "a1" })).toBe("wall-2-17");
    expect(at({})).toBe("wall-0-17");
    expect(value(roofColor, spec["paint_fill-extrusion"]!["fill-extrusion-color"], {})).toBeTruthy();
  });
  it("draws windows only from the zoom where they are readable", () => {
    expect([15.9, 16, 17.8, 22].map(wallZoom)).toEqual([null, 16, 17, 19]);
  });
  it("throws shadows away from the sun, longer when it is low", () => {
    const shift = (sun: number, up: number) => value(shadowOffset(sun, up, 10, 0), spec.paint_fill!["fill-translate"], {}, 14) as number[];
    expect(shift(90, 45)[0]).toBeLessThan(0);
    expect(shift(180, 45)[1]).toBeLessThan(0);
    expect(Math.abs(shift(90, 20)[0]!)).toBeGreaterThan(Math.abs(shift(90, 60)[0]!));
    expect(pixelsPerMetre(1, 60) / pixelsPerMetre(0, 60)).toBe(2);
  });
});
