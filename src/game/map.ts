// One world unit = 100 integer simulation units = 100 League of Legends units.
// Exact Summoner's Rift playable footprint (~14,800 x 14,800 LoL units; Riot 0..14,800 shifted by -7,400).
// World +z points south. Team 0 (Azure/Blue) starts bottom-left (-6920, 6920),
// Team 1 (Ember/Red) starts top-right (6920, -6920). Mirror symmetry across the river: (x, z) <-> (z, x).
export const mapName = 'Pridefall Kingdom';
export interface Point {
  x: number;
  z: number;
}
export const pt = (x: number, z: number): Point => ({ x: x || 0, z: z || 0 });
export const MAP_SPAN = 15200; // Full minimap / arena span in LoL units (-7600 .. +7600)
export const MAP_HALF = MAP_SPAN / 2;
export const LIMIT = 7160; // Playable bounds inside outer cliff walls (~14,320 x 14,320)
export const clamp = (n: number, max: number, min = -max) => Math.max(min, Math.min(max, n));
export const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const length = (x: number, z: number) => Math.floor(Math.sqrt(x * x + z * z));
export const near = (a: Point, b: Point, r: number) => dist2(a, b) <= r * r;
export function towards(a: Point, b: Point, d: number, extend = false) {
  const x = b.x - a.x,
    z = b.z - a.z,
    // Round only the result. A floored diagonal of (1, 1) would otherwise
    // overshoot an extended skill or a click near a grove centre by 41%.
    l = Math.sqrt(x * x + z * z);
  if (l === 0 || (!extend && l <= d)) return pt(b.x, b.z);
  return pt(a.x + Math.round((x * d) / l), a.z + Math.round((z * d) / l));
}

// Exact Summoner's Rift base landmarks (Fountain-to-Fountain diagonal ~19,572 LoL units)
export const fountains = [pt(-6920, 6920), pt(6920, -6920)];
export const bases = [pt(-5860, 5860), pt(5860, -5860)];
export const nexusTurrets: [Point, Point][] = [
  [pt(-5580, 5120), pt(-5120, 5580)],
  [pt(5120, -5580), pt(5580, -5120)],
];

// 11 waypoints per lane (0..10) mirrored bottom-left to top-right at exact Summoner's Rift distances:
// 0: Nexus, 1: Inhibitor, 2: Inhib Turret (T3), 3: Inner Turret (T2), 4: Outer Turret (T1),
// 5: Lane midpoint / corner, 6..9: Enemy T1..Inhib, 10: Enemy Nexus.
// Mid Nexus-to-center = 8,287 units (~25.5s minion walk at 325 MS); side lane = ~11,700 units (~36s).
const top = [
  bases[0],
  pt(-6200, 3900),
  pt(-6200, 3120),
  pt(-6200, 700),
  pt(-6200, -3040),
  pt(-5860, -5860),
  pt(-3040, -6200),
  pt(700, -6200),
  pt(3120, -6200),
  pt(3900, -6200),
  bases[1],
];
const mid = [-5860, -4200, -3720, -2470, -1360, 0, 1360, 2470, 3720, 4200, 5860].map((x) =>
  pt(x, -x),
);
export const lanes = [top, mid, top.map((p) => pt(-p.z, -p.x))];
export const LANE_LAST = 10;
export const laneNames = ['Top', 'Mid', 'Bottom', 'Jungle'];
export const routePoint = (team: number, lane: number, i: number) => {
  const l = lane >= 0 && lane < 3 ? lane : 1;
  return lanes[l][team ? LANE_LAST - i : i];
};

// Jungle forest islands scaled to full Summoner's Rift proportions, clear of all lanes, bases & river.
export const groves = [
  [-4520, 1080, 720],
  [-4050, -1170, 915],
  [-4550, -3000, 560],
  [-1770, -4410, 710],
  [-550, -2920, 640],
  [-2150, -930, 495],
  [-3560, -4680, 560],
  [-4260, 2430, 420],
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
    ].map(([x, z]) => pt(g.x + Math.round(x * (g.r + 80)), g.z + Math.round(z * (g.r + 80)))),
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
