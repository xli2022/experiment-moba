// One world unit = 100 integer simulation units = 100 League of Legends units.
// Exact Summoner's Rift playable footprint (~14,800 x 14,800 LoL units; Riot 0..14,800 shifted by -7,400).
// World +z points south. Team 0 (Blue) starts bottom-left (-6920, 6920),
// Team 1 (Red) starts top-right (6920, -6920).
// Lanes mirror across the river diagonal (x, z) <-> (z, x); jungle quadrants, pits,
// base ramparts, base gates, alcoves, and brushes have exact 180-deg rotational symmetry (x, z) <-> (-x, -z).
export const mapName = 'Pridefall Kingdom';
export const teamNames = ['Blue', 'Red'] as const;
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
    // overshoot an extended skill or a click near a wall centre by 41%.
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
// 5: Lane midpoint / corner (leaving room for the Top & Bot outer Alcoves), 6..9: Enemy T1..Inhib, 10: Enemy Nexus.
// Mid Nexus-to-center = 8,287 units (~25.5s minion walk at 325 MS); side lane = ~11,500 units (~35s).
const top = [
  bases[0],
  pt(-6200, 3900),
  pt(-6200, 3120),
  pt(-6200, 700),
  pt(-6200, -3040),
  pt(-5640, -5640),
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

// Smooth Summoner's Rift diagonal river centerline in world units (1 world unit = 100 sim units).
// Bends SW across Baron Pit's open mouth and NE across Dragon Pit's open mouth while passing through Mid (0, 0).
export function riverBank(z: number) {
  return (
    z +
    6.4 * Math.sin(z * 0.056) * Math.exp(-((Math.abs(z) - 24) ** 2) / 360) +
    0.9 * Math.sin(z * 0.19)
  );
}

export type WallKind = 'rampart' | 'pit' | 'alcove' | 'cliff';
export interface Wall {
  id: string;
  kind: WallKind;
  pts: Point[];
  r: number;
  team?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BaseGate {
  id: string;
  team: number; // Defending team passes freely; enemies are blocked unless dashing/blinking over
  a: Point;
  b: Point;
  r: number;
}

export interface Brush {
  id: number;
  a: Point;
  b: Point;
  r: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function arcPts(cx: number, cz: number, rad: number, a0: number, a1: number, steps: number) {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push(pt(Math.round(cx + Math.cos(a) * rad), Math.round(cz + Math.sin(a) * rad)));
  }
  return pts;
}

function makeWall(raw: Omit<Wall, 'minX' | 'maxX' | 'minZ' | 'maxZ'>): Wall {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of raw.pts) {
    if (p.x - raw.r < minX) minX = p.x - raw.r;
    if (p.x + raw.r > maxX) maxX = p.x + raw.r;
    if (p.z - raw.r < minZ) minZ = p.z - raw.r;
    if (p.z + raw.r > maxZ) maxZ = p.z + raw.r;
  }
  return { ...raw, minX, maxX, minZ, maxZ };
}

function mirrorWall(w: Wall): Wall {
  return makeWall({
    id: w.id + '_red',
    kind: w.kind,
    team: w.team === undefined ? undefined : 1 - w.team,
    r: w.r,
    pts: w.pts.map((p) => pt(-p.x, -p.z)),
  });
}

// Accurate Summoner's Rift Season 14+ terrain topology (Blue half mirrored 180° to Red half):
// - Fortified base ramparts enclosing Top/Mid/Bot lane gates and 2 side-jungle Base Gates
// - Top & Bottom outer Lane Alcove crescent walls
// - C-shaped Dragon Pit (+2460, +2980, opens NE to river) & Baron Pit (-2460, -2980, opens SW to river)
// - All 4 jungle quadrants: Blue/Gromp/Wolves, Raptors/Red/Krugs, Mid flank walls, and Tri-bush walls
const blueHalfRaw: Omit<Wall, 'minX' | 'maxX' | 'minZ' | 'maxZ'>[] = [
  // Blue Base Rampart Walls (enclosing courtyard around (-5860, +5860) with 3 wide lane gates + 2 side Base Gates)
  { id: 'base_w', kind: 'rampart', team: 0, r: 165, pts: [pt(-7260, 3180), pt(-6840, 3180)] },
  { id: 'base_tm_u', kind: 'rampart', team: 0, r: 170, pts: [pt(-5520, 3160), pt(-5200, 3230)] },
  { id: 'base_tm_l', kind: 'rampart', team: 0, r: 170, pts: [pt(-4520, 3400), pt(-4340, 3480)] },
  { id: 'base_mb_u', kind: 'rampart', team: 0, r: 170, pts: [pt(-3480, 4340), pt(-3400, 4520)] },
  { id: 'base_mb_l', kind: 'rampart', team: 0, r: 170, pts: [pt(-3230, 5200), pt(-3160, 5520)] },
  { id: 'base_s', kind: 'rampart', team: 0, r: 165, pts: [pt(-3180, 6840), pt(-3180, 7260)] },

  // Top Lane Alcove Crescent Divider Wall & Curved Outer Corner Forest Rim (mirrored 180° to Bot Lane)
  {
    id: 'alcove',
    kind: 'alcove',
    r: 140,
    pts: [pt(-6360, -5860), pt(-6140, -6140), pt(-5860, -6360)],
  },
  {
    id: 'top_corner',
    kind: 'cliff',
    r: 255,
    pts: [pt(-7140, -6140), pt(-7100, -6940), pt(-6940, -7100), pt(-6140, -7140)],
  },

  // Dragon Pit C-shaped Cliff (back wall SW toward Blue jungle; mouth opens NE into lower river toward Red)
  // Mirrored to Baron/Herald Pit (back wall NE toward Red jungle; mouth opens SW into upper river toward Blue)
  {
    id: 'pit',
    kind: 'pit',
    r: 175,
    pts: arcPts(2460, 2980, 585, Math.PI * 0.08, Math.PI * 1.42, 6),
  },

  // Blue Top-Side Jungle (Blue Sentinel, Gromp, Murk Wolves)
  { id: 'top_outer_n', kind: 'cliff', r: 185, pts: [pt(-5640, -1720), pt(-5660, -340)] },
  { id: 'top_outer_s', kind: 'cliff', r: 245, pts: [pt(-5280, 680), pt(-5200, 1660)] },
  { id: 'top_tri', kind: 'cliff', r: 230, pts: [pt(-4920, -2560), pt(-4680, -3020)] },
  {
    id: 'blue_pocket',
    kind: 'cliff',
    r: 235,
    pts: [pt(-4120, -1220), pt(-3380, -1340), pt(-2720, -860), pt(-2680, -180)],
  },
  {
    id: 'wolves_mid',
    kind: 'cliff',
    r: 240,
    pts: [pt(-3180, 2120), pt(-2680, 1520), pt(-2480, 960)],
  },
  {
    id: 'mid_nw',
    kind: 'cliff',
    r: 190,
    pts: [pt(-1960, 320), pt(-1800, -180), pt(-1940, -620)],
  },

  // Blue Bot-Side Jungle (Crimson Raptors, Red Brambleback, Ancient Krugs)
  {
    id: 'raptor',
    kind: 'cliff',
    r: 180,
    pts: [pt(-1660, 2660), pt(-1200, 2180), pt(-780, 1540)],
  },
  { id: 'banana', kind: 'cliff', r: 220, pts: [pt(660, 1480), pt(1180, 2060)] },
  {
    id: 'red_pocket',
    kind: 'cliff',
    r: 230,
    pts: [pt(-500, 3140), pt(-480, 3840), pt(120, 4240)],
  },
  {
    id: 'bot_outer_w',
    kind: 'cliff',
    r: 245,
    pts: [pt(-1820, 5200), pt(-940, 5260), pt(-120, 5220)],
  },
  { id: 'bot_outer_e', kind: 'cliff', r: 220, pts: [pt(1440, 5400), pt(2260, 5320)] },
  { id: 'bot_tri', kind: 'cliff', r: 215, pts: [pt(2860, 4420), pt(3320, 4560)] },
];
const blueHalfWalls: Wall[] = blueHalfRaw.map(makeWall);

export const walls: Wall[] = [...blueHalfWalls, ...blueHalfWalls.map(mirrorWall)];

// Shimmering defending-team Base Gates between Top/Mid and Mid/Bot ramparts (exact LoL Base Gate rules!)
export const baseGates: BaseGate[] = [
  { id: 'gate_b_tm', team: 0, a: pt(-5030, 3260), b: pt(-4680, 3360), r: 120 },
  { id: 'gate_b_mb', team: 0, a: pt(-3360, 4680), b: pt(-3260, 5030), r: 120 },
  { id: 'gate_r_tm', team: 1, a: pt(5030, -3260), b: pt(4680, -3360), r: 120 },
  { id: 'gate_r_mb', team: 1, a: pt(3360, -4680), b: pt(3260, -5030), r: 120 },
];

// 28 authentic Summoner's Rift stealth Brush patches (14 Blue-half patches mirrored 180° to Red half):
// Iconic 3-bush Top & Bot lane arcs (with the middle bush directly in front of each Alcove wall),
// Season 14 centered river bushes, Tri-bushes, River Pixel dot bushes, Mid river side bushes,
// Banana bushes, and Blue/Red/Krug jungle bushes.
const blueBrushes: { a: Point; b: Point; r: number }[] = [
  { a: pt(-6680, -4080), b: pt(-6640, -4720), r: 175 }, // Top Blue-side lane bush
  { a: pt(-6060, -5720), b: pt(-5720, -6060), r: 155 }, // Top Middle bush (directly in front of Alcove wall)
  { a: pt(-4720, -6640), b: pt(-4080, -6680), r: 175 }, // Top Red-side lane bush
  { a: pt(-4640, -4580), b: pt(-4260, -4200), r: 195 }, // Top River entrance bush
  { a: pt(-5300, -2140), b: pt(-4960, -1960), r: 185 }, // Blue Top Tri-bush
  { a: pt(-1860, -1860), b: pt(-1860, -1860), r: 180 }, // Upper River Pixel ("dot") bush
  { a: pt(-920, -1040), b: pt(-1200, -1320), r: 175 }, // Mid NW River bush
  { a: pt(-4080, -260), b: pt(-3840, -60), r: 180 }, // Blue Buff bush
  { a: pt(-3180, -1840), b: pt(-2820, -1620), r: 175 }, // Blue-to-River entrance bush
  { a: pt(-1920, 1020), b: pt(-1640, 740), r: 175 }, // Mid Banana bush
  { a: pt(40, 2720), b: pt(440, 2700), r: 185 }, // Red Buff bush
  { a: pt(-1040, 3260), b: pt(-1040, 3660), r: 175 }, // Red-to-Raptor bush
  { a: pt(340, 4880), b: pt(680, 5020), r: 175 }, // Krugs bush
  { a: pt(2320, 4680), b: pt(2600, 4960), r: 185 }, // Blue Bot Tri-bush
];

export const brushes: Brush[] = [
  ...blueBrushes,
  ...blueBrushes.map((b) => ({ a: pt(-b.a.x, -b.a.z), b: pt(-b.b.x, -b.b.z), r: b.r })),
].map((b, id) => ({
  id,
  ...b,
  minX: Math.min(b.a.x, b.b.x) - b.r,
  maxX: Math.max(b.a.x, b.b.x) + b.r,
  minZ: Math.min(b.a.z, b.b.z) - b.r,
  maxZ: Math.max(b.a.z, b.b.z) + b.r,
}));

// Representative circular groves along the forested cliff ridges for helpers that query stand centers.
export const groves: { x: number; z: number; r: number }[] = walls
  .filter((w) => w.kind === 'cliff')
  .map((w) => {
    const midPt = w.pts[Math.floor(w.pts.length / 2)];
    return { x: midPt.x, z: midPt.z, r: w.r };
  });

function closestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return a;
  let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return pt(Math.round(a.x + t * dx), Math.round(a.z + t * dz));
}

function pointSegDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax,
    dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) return (px - ax) ** 2 + (pz - az) ** 2;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx - px,
    cz = az + t * dz - pz;
  return cx * cx + cz * cz;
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

function segSegHits(a: Point, b: Point, c: Point, d: Point, r: number) {
  const r2 = r * r;
  const c1 = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const c2 = (b.x - a.x) * (d.z - a.z) - (b.z - a.z) * (d.x - a.x);
  if ((c1 > 0 && c2 < 0) || (c1 < 0 && c2 > 0)) {
    const c3 = (d.x - c.x) * (a.z - c.z) - (d.z - c.z) * (a.x - c.x);
    const c4 = (d.x - c.x) * (b.z - c.z) - (d.z - c.z) * (b.x - c.x);
    if ((c3 > 0 && c4 < 0) || (c3 < 0 && c4 > 0)) return true;
  }
  return (
    pointSegDist2(a.x, a.z, c.x, c.z, d.x, d.z) <= r2 ||
    pointSegDist2(b.x, b.z, c.x, c.z, d.x, d.z) <= r2 ||
    pointSegDist2(c.x, c.z, a.x, a.z, b.x, b.z) <= r2 ||
    pointSegDist2(d.x, d.z, a.x, a.z, b.x, b.z) <= r2
  );
}

export function inWall(p: Point, pad = 0, team = -1): boolean {
  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    if (p.x < w.minX - pad || p.x > w.maxX + pad || p.z < w.minZ - pad || p.z > w.maxZ + pad)
      continue;
    const r2 = (w.r + pad) ** 2;
    const pts = w.pts;
    for (let i = 1; i < pts.length; i++) {
      if (pointSegDist2(p.x, p.z, pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z) <= r2)
        return true;
    }
  }
  for (let gi = 0; gi < baseGates.length; gi++) {
    const g = baseGates[gi];
    if (team === g.team) continue;
    if (pointSegDist2(p.x, p.z, g.a.x, g.a.z, g.b.x, g.b.z) <= (g.r + pad) ** 2) return true;
  }
  return false;
}

export function nearestWallPoint(p: Point, maxDist: number, team = -1): Point | undefined {
  let best: Point | undefined;
  let bestD2 = maxDist * maxDist;
  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    if (
      p.x < w.minX - maxDist ||
      p.x > w.maxX + maxDist ||
      p.z < w.minZ - maxDist ||
      p.z > w.maxZ + maxDist
    )
      continue;
    for (let i = 1; i < w.pts.length; i++) {
      const c = closestOnSegment(p, w.pts[i - 1], w.pts[i]);
      const surf = towards(c, p, w.r, true);
      const d2 = dist2(p, surf);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = surf;
      }
    }
  }
  for (let gi = 0; gi < baseGates.length; gi++) {
    const g = baseGates[gi];
    if (team === g.team) continue;
    const c = closestOnSegment(p, g.a, g.b);
    const surf = towards(c, p, g.r, true);
    const d2 = dist2(p, surf);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = surf;
    }
  }
  return best;
}

export function brushAt(p: Point): number {
  for (let i = 0; i < brushes.length; i++) {
    const b = brushes[i];
    if (p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ) continue;
    if (pointSegDist2(p.x, p.z, b.a.x, b.a.z, b.b.x, b.b.z) <= b.r * b.r) return b.id;
  }
  return -1;
}

function closestOnSegmentFloat(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): [number, number, number] {
  const dx = bx - ax,
    dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 === 0) {
    const rx = px - ax,
      rz = pz - az;
    return [ax, az, rx * rx + rz * rz];
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx,
    cz = az + t * dz;
  const rx = px - cx,
    rz = pz - cz;
  return [cx, cz, rx * rx + rz * rz];
}

function pushOutOfCircle(p: Point, cx: number, cz: number, r: number) {
  let vx = p.x - cx,
    vz = p.z - cz;
  const d = Math.hypot(vx, vz);
  if (d < 1e-4) {
    const inLen = Math.hypot(-cx, -cz);
    if (inLen > 1e-4) {
      vx = -cx / inLen;
      vz = -cz / inLen;
    } else {
      vx = 1;
      vz = 0;
    }
  } else {
    vx /= d;
    vz /= d;
  }
  const dist = r + 3;
  let nx = Math.round(cx + vx * dist),
    nz = Math.round(cz + vz * dist);
  if (Math.abs(nx) > LIMIT || Math.abs(nz) > LIMIT) {
    const inLen = Math.hypot(-cx, -cz) || 1;
    nx = Math.round(cx + (-cx / inLen) * dist);
    nz = Math.round(cz + (-cz / inLen) * dist);
  }
  p.x = clamp(nx, LIMIT);
  p.z = clamp(nz, LIMIT);
}

export function clearTrees(p: Point, team = -1) {
  p.x = clamp(p.x, LIMIT);
  p.z = clamp(p.z, LIMIT);
  for (let pass = 0; pass < 6; pass++) {
    let pushed = false;
    for (let wi = 0; wi < walls.length; wi++) {
      const w = walls[wi];
      if (p.x < w.minX || p.x > w.maxX || p.z < w.minZ || p.z > w.maxZ) continue;
      const pts = w.pts;
      let bestCx = 0,
        bestCz = 0,
        found = false;
      let bestD2 = w.r * w.r;
      for (let i = 1; i < pts.length; i++) {
        const [cx, cz, d2] = closestOnSegmentFloat(
          p.x,
          p.z,
          pts[i - 1].x,
          pts[i - 1].z,
          pts[i].x,
          pts[i].z,
        );
        if (d2 <= bestD2) {
          bestD2 = d2;
          bestCx = cx;
          bestCz = cz;
          found = true;
        }
      }
      if (found) {
        pushOutOfCircle(p, bestCx, bestCz, w.r);
        pushed = true;
      }
    }
    for (let gi = 0; gi < baseGates.length; gi++) {
      const g = baseGates[gi];
      if (team === g.team) continue;
      const [cx, cz, d2] = closestOnSegmentFloat(p.x, p.z, g.a.x, g.a.z, g.b.x, g.b.z);
      if (d2 <= g.r * g.r) {
        pushOutOfCircle(p, cx, cz, g.r);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  p.x = clamp(p.x, LIMIT);
  p.z = clamp(p.z, LIMIT);
  return p;
}

function blockedWallSeg(a: Point, b: Point, pad = 0) {
  const minX = a.x < b.x ? a.x : b.x,
    maxX = a.x > b.x ? a.x : b.x;
  const minZ = a.z < b.z ? a.z : b.z,
    maxZ = a.z > b.z ? a.z : b.z;
  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    if (
      maxX < w.minX - pad ||
      minX > w.maxX + pad ||
      maxZ < w.minZ - pad ||
      minZ > w.maxZ + pad
    )
      continue;
    const pts = w.pts;
    for (let i = 1; i < pts.length; i++) {
      if (segSegHits(a, b, pts[i - 1], pts[i], w.r + pad)) return true;
    }
  }
  return false;
}

function blockedGateSeg(a: Point, b: Point, team: number, pad = 0) {
  for (let i = 0; i < baseGates.length; i++) {
    const g = baseGates[i];
    if (g.team === team) continue;
    if (segSegHits(a, b, g.a, g.b, g.r + pad)) return true;
  }
  return false;
}

export function wallBlocks(a: Point, b: Point, team = -1, pad = 0) {
  return blockedWallSeg(a, b, pad) || blockedGateSeg(a, b, team, pad);
}

// A compact corner/tangent visibility graph (~120 nodes) around all Summoner's Rift walls
// and Base Gates gives smooth, stair-step-free pathfinding in < 0.2ms per query.
const nodes: Point[] = [];
function pushNode(p: Point, minSep = 280) {
  if (Math.abs(p.x) > LIMIT - 45 || Math.abs(p.z) > LIMIT - 45) return;
  if (inWall(p, 15, -1)) return;
  for (let i = 0; i < nodes.length; i++) {
    if (dist2(p, nodes[i]) < minSep * minSep) return;
  }
  nodes.push(p);
}

for (const g of baseGates) {
  const mx = (g.a.x + g.b.x) / 2,
    mz = (g.a.z + g.b.z) / 2;
  const nx = -(g.b.z - g.a.z),
    nz = g.b.x - g.a.x;
  const l = Math.hypot(nx, nz) || 1;
  pushNode(pt(Math.round(mx + (nx / l) * 260), Math.round(mz + (nz / l) * 260)), 140);
  pushNode(pt(Math.round(mx - (nx / l) * 260), Math.round(mz - (nz / l) * 260)), 140);
}
// Dedicated Top & Bot Alcove sanctuary navigation waypoints so heroes path smoothly
// through both alcove mouths and around the crescent divider walls without hitting the wall.
for (const s of [-1, 1]) {
  for (const [ax, az] of [
    [6450, 5400],
    [6720, 6020],
    [6530, 6530],
    [6020, 6720],
    [5400, 6450],
  ]) {
    pushNode(pt(s * ax, s * az), 140);
  }
}
for (const w of walls) {
  const pts = w.pts;
  const off = w.r + 95;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i === 0 || i === pts.length - 1) {
      const other = i === 0 ? pts[1] : pts[i - 1];
      const dx = p.x - other.x,
        dz = p.z - other.z;
      const l = Math.hypot(dx, dz) || 1;
      const ux = dx / l,
        uz = dz / l;
      pushNode(pt(Math.round(p.x + ux * off), Math.round(p.z + uz * off)));
      pushNode(
        pt(
          Math.round(p.x + (ux * 0.7 - uz * 0.7) * off),
          Math.round(p.z + (uz * 0.7 + ux * 0.7) * off),
        ),
      );
      pushNode(
        pt(
          Math.round(p.x + (ux * 0.7 + uz * 0.7) * off),
          Math.round(p.z + (uz * 0.7 - ux * 0.7) * off),
        ),
      );
    } else if (i % 2 === 1 || pts.length <= 4) {
      const prev = pts[i - 1],
        next = pts[i + 1];
      const lp = Math.hypot(p.x - prev.x, p.z - prev.z) || 1;
      const ln = Math.hypot(p.x - next.x, p.z - next.z) || 1;
      let bx = (p.x - prev.x) / lp + (p.x - next.x) / ln;
      let bz = (p.z - prev.z) / lp + (p.z - next.z) / ln;
      const bl = Math.hypot(bx, bz);
      if (bl > 0.05) {
        bx /= bl;
        bz /= bl;
        pushNode(pt(Math.round(p.x + bx * off), Math.round(p.z + bz * off)));
        pushNode(pt(Math.round(p.x - bx * off), Math.round(p.z - bz * off)));
      }
    }
  }
}

type Edge = { i: number; d: number };
const nodeCount = nodes.length;
const linksNeutral: Edge[][] = Array.from({ length: nodeCount }, () => []);
const linksTeam0: Edge[][] = Array.from({ length: nodeCount }, () => []);
const linksTeam1: Edge[][] = Array.from({ length: nodeCount }, () => []);

for (let i = 0; i < nodeCount; i++) {
  for (let j = i + 1; j < nodeCount; j++) {
    const a = nodes[i],
      b = nodes[j];
    if (blockedWallSeg(a, b)) continue;
    const d = length(a.x - b.x, a.z - b.z);
    const g0 = blockedGateSeg(a, b, 0);
    const g1 = blockedGateSeg(a, b, 1);
    if (!g0 && !g1) {
      linksNeutral[i].push({ i: j, d });
      linksNeutral[j].push({ i, d });
      linksTeam0[i].push({ i: j, d });
      linksTeam0[j].push({ i, d });
      linksTeam1[i].push({ i: j, d });
      linksTeam1[j].push({ i, d });
    } else {
      if (!g0) {
        linksTeam0[i].push({ i: j, d });
        linksTeam0[j].push({ i, d });
      }
      if (!g1) {
        linksTeam1[i].push({ i: j, d });
        linksTeam1[j].push({ i, d });
      }
    }
  }
}

export function findPath(a: Point, destination: Point, team = -1, pad = 0): Point[] {
  const start = inWall(a, 0, team) ? clearTrees(pt(a.x, a.z), team) : a;
  const b = clearTrees(pt(destination.x, destination.z), team);
  // Units pushed against a wall must still be able to leave it, and a
  // destination on a wall's edge must remain reachable.
  const startPad = pad && inWall(start, pad, team) ? 0 : pad;
  const endPad = pad && inWall(b, pad, team) ? 0 : pad;
  if (!wallBlocks(start, b, team, Math.min(startPad, endPad))) return [b];
  const graph = team === 0 ? linksTeam0 : team === 1 ? linksTeam1 : linksNeutral;
  const scores = nodes.map((p) =>
    wallBlocks(start, p, team, startPad) ? Infinity : length(start.x - p.x, start.z - p.z),
  );
  const prev = nodes.map(() => -1),
    seen = new Uint8Array(nodeCount);
  let goal = -1,
    best = Infinity;
  while (true) {
    let index = -1,
      low = best;
    for (let i = 0; i < nodeCount; i++) {
      if (!seen[i] && scores[i] < low) {
        low = scores[i];
        index = i;
      }
    }
    if (index === -1) break;
    seen[index] = 1;
    const p = nodes[index],
      cost = low + length(p.x - b.x, p.z - b.z);
    if (cost < best && !wallBlocks(p, b, team, endPad)) {
      goal = index;
      best = cost;
    }
    for (const edge of graph[index]) {
      if (low + edge.d < scores[edge.i]) {
        if (pad && wallBlocks(p, nodes[edge.i], team, pad)) continue;
        scores[edge.i] = low + edge.d;
        prev[edge.i] = index;
      }
    }
  }
  if (goal === -1 && pad) return findPath(start, b, team);
  const path = [b];
  for (let i = goal; i !== -1; i = prev[i]) path.unshift(nodes[i]);
  return path;
}
