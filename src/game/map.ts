// One world unit = 100 integer simulation units. World +z points south.
export const mapName = 'Pridefall Kingdom';
export interface Point {
  x: number;
  z: number;
}
export const pt = (x: number, z: number): Point => ({ x, z });
export const LIMIT = 4640;
export const clamp = (n: number, max: number, min = -max) => Math.max(min, Math.min(max, n));
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const length = (x: number, z: number) => Math.floor(Math.sqrt(x * x + z * z));
export const near = (a: Point, b: Point, r: number) => dist2(a, b) <= r * r;
export function towards(a: Point, b: Point, d: number, extend = false) {
  const x = b.x - a.x,
    z = b.z - a.z,
    l = length(x, z);
  if (l === 0 || (!extend && l <= d)) return pt(b.x, b.z);
  return pt(a.x + Math.round((x * d) / l), a.z + Math.round((z * d) / l));
}
export const bases = [pt(-3900, 3900), pt(3900, -3900)];
const top = [
  bases[0],
  pt(-3900, 2180),
  pt(-3900, -900),
  pt(-3900, -3100),
  pt(-3640, -3640),
  pt(-3100, -3900),
  pt(-900, -3900),
  pt(2180, -3900),
  bases[1],
];
// Mirrored lanes are swept bottom-left to top-right. Index 1 is the inner tower,
// index 2 the outer. The far team's indices are counted from the other end.
export const lanes = [
  top,
  [-3900, -2660, -1230, -650, 0, 650, 1230, 2660, 3900].map((x) => pt(x, -x)),
  top.map((p) => pt(-p.z, -p.x)),
];
export const laneNames = ['Top', 'Mid', 'Bottom'];
export const routePoint = (team: number, lane: number, i: number) => lanes[lane][team ? 8 - i : i];
export const groves = [
  [-2860, 680, 456],
  [-2560, -740, 580],
  [-2880, -1900, 355],
  [-1120, -2790, 449],
  [-350, -1850, 405],
  [-1360, -590, 312],
  [-2420, -2860, 390],
  [-2700, 1540, 265],
].flatMap(([x, z, r]) => [
  { x, z, r },
  { x: -x, z: -z, r },
]);
export function clearTrees(p: Point) {
  for (const g of groves) {
    if (!near(p, g, g.r)) continue;
    const q = towards(g, dist2(p, g) === 0 ? pt(p.x + 1, p.z) : p, g.r + 2, true);
    p.x = q.x;
    p.z = q.z;
  }
  p.x = clamp(p.x, LIMIT);
  p.z = clamp(p.z, LIMIT);
  return p;
}

export function segmentHits(a: Point, b: Point, p: Point, r: number) {
  const x = b.x - a.x,
    z = b.z - a.z,
    ax = p.x - a.x,
    az = p.z - a.z;
  const proj = x * ax + z * az,
    len = x * x + z * z;
  if (proj <= 0) return near(a, p, r);
  if (proj >= len) return near(b, p, r);
  return (ax * z - az * x) ** 2 <= r * r * len;
}
function blocked(a: Point, b: Point) {
  return groves.some((g) => segmentHits(a, b, g, g.r));
}

// A sparse visibility graph around the forest islands avoids grid stair-steps.
const nodes = groves
  .flatMap((g) =>
    [
      [1, 0],
      [0.707, 0.707],
      [0, 1],
      [-0.707, 0.707],
      [-1, 0],
      [-0.707, -0.707],
      [0, -1],
      [0.707, -0.707],
    ].map(([x, z]) => pt(g.x + Math.round(x * (g.r + 65)), g.z + Math.round(z * (g.r + 65)))),
  )
  .filter((p) => !groves.some((g) => near(p, g, g.r)));
const links = nodes.map((p) =>
  nodes.flatMap((q, i) =>
    q === p || blocked(p, q) ? [] : [{ i, d: length(p.x - q.x, p.z - q.z) }],
  ),
);
export function findPath(a: Point, destination: Point): Point[] {
  const b = clearTrees(pt(destination.x, destination.z));
  if (!blocked(a, b)) return [b];
  const scores = nodes.map((p) => (blocked(a, p) ? Infinity : length(a.x - p.x, a.z - p.z)));
  const prev = nodes.map(() => -1),
    seen = new Set<number>();
  let goal = -1,
    best = Infinity;
  while (true) {
    let index = -1,
      low = best;
    for (let i = 0; i < nodes.length; i++) {
      if (!seen.has(i) && scores[i] < low) {
        low = scores[i];
        index = i;
      }
    }
    if (index === -1) break;
    seen.add(index);
    const p = nodes[index],
      cost = low + length(p.x - b.x, p.z - b.z);
    if (cost < best && !blocked(p, b)) {
      goal = index;
      best = cost;
    }
    for (const edge of links[index]) {
      if (low + edge.d < scores[edge.i]) {
        scores[edge.i] = low + edge.d;
        prev[edge.i] = index;
      }
    }
  }
  const path = [b];
  for (let i = goal; i !== -1; i = prev[i]) path.unshift(nodes[i]);
  return path;
}
