// The aircraft outline, shared by the maps and the drawings.
/** Nose up, one unit from centre to nose. */
export const OUTLINE: [number, number][] = [
  [0, 1], [0.13, 0.72], [0.15, 0.25], [0.95, -0.25], [0.95, -0.44], [0.15, -0.15], [0.11, -0.62], [0.36, -0.84], [0.36, -0.98],
  [0, -0.88],
  [-0.36, -0.98], [-0.36, -0.84], [-0.11, -0.62], [-0.15, -0.15], [-0.95, -0.44], [-0.95, -0.25], [-0.15, 0.25], [-0.13, 0.72],
];
/** The same outline as an SVG path, nose up, for a given size in units. */
export const planePath = (size: number) =>
  "M" + OUTLINE.map(([x, y]) => (x * size).toFixed(2) + " " + (-y * size).toFixed(2)).join("L") + "Z";
