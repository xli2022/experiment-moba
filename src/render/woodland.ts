import { campDefs } from '../game/jungle';
import { bases, brushes, fountains, LIMIT, walls, type Wall } from '../game/map';
import { randomSource } from './pattern';

export interface Tree {
  x: number;
  z: number;
  height: number;
  width: number;
  crown: number;
  canopy: number; // Exact max horizontal mesh radius (accounting for depth scaling) for zero rock overlap
  species: 'fir' | 'rowan' | 'oak';
}

export interface Crag {
  x: number;
  z: number;
  height: number;
  width: number;
  depth: number;
  yaw: number;
  radius: number; // Exact horizontal footprint radius (world units) for zero plant overlap
  kind: 'cliff' | 'dragon' | 'baron';
}

export interface Site {
  kind: 'mill' | 'cottage' | 'warden';
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

const edge = LIMIT / 100;

// Set the villages back from the playable edge, leaving room for the sails
// and for the camera's view over the southern tree line. Both sides face south.
export const sites: Site[] = [-1, 1].flatMap((s): Site[] => [
  { kind: 'mill', x: s * (edge + 6.5), z: -s * 65.3, yaw: -s * 0.28, scale: 0.95 },
  { kind: 'cottage', x: s * (edge + 3.8), z: -s * 28.3, yaw: -s * 0.47, scale: 1 },
  { kind: 'cottage', x: s * 32, z: s * (edge + 5), yaw: s * 0.32, scale: 0.94 },
  { kind: 'mill', x: s * (edge + 4.5), z: s * 14, yaw: -s * 0.31, scale: 1 },
  { kind: 'cottage', x: s * (edge + 9.6), z: s * 14 + 3.8, yaw: -s * 0.53, scale: 0.91 },
  { kind: 'cottage', x: s * (edge + 4.2), z: s * 42, yaw: -s * 0.45, scale: 1.03 },
  { kind: 'cottage', x: -s * 34, z: s * (edge + 5.3), yaw: -s * 0.32, scale: 1 },
  { kind: 'warden', x: -s * 9 - 3.1, z: s * (edge + 4.8), yaw: 0.36, scale: 1.06 },
  { kind: 'warden', x: -s * 9 + 3.1, z: s * (edge + 4.8) - 0.37, yaw: -0.36, scale: 1.06 },
  { kind: 'warden', x: s * (edge + 3.4), z: -s * 45.2, yaw: -s * 0.36, scale: 1.17 },
]);

// Team standards swap ends with the bases. Reserve both positions in the forest.
export const standards = [-1, 1].map((s) => [
  { x: s * (edge + 2.6), z: -s * 50.2, scale: 1 },
  { x: s * 46, z: -s * (edge + 4.2), scale: 1 },
  { x: s * (edge + 2.9), z: -s * 18, scale: 1 },
  { x: s * 26.8, z: -s * (edge + 4.4), scale: 1 },
  { x: s * 9, z: -s * (edge + 5.9), scale: 0.72 },
  { x: s * (edge + 2.8), z: s * 8.4, scale: 0.72 },
  { x: -s * 27.6, z: -s * (edge + 3.7), scale: 0.72 },
]);

const radii = { mill: 3.22, cottage: 2.52, warden: 1.88 };
const clearings = [
  ...sites.map(({ x, z, kind, scale }) => ({ x, z, radius: radii[kind] * scale })),
  ...standards.flat().map(({ x, z, scale }) => ({ x, z, radius: 1.65 * scale })),
];

export function nearSite(x: number, z: number, crown: number, height: number) {
  return clearings.some((site) => {
    const dx = x - site.x,
      dz = z - site.z;
    // A foreground tree can cover a facade even if the trunks are far apart.
    const front = Math.max(0, Math.min(dz, 0.49 * height));
    return dx ** 2 + (dz - front) ** 2 < (site.radius + crown * 0.62) ** 2;
  });
}

export function inCamp(x: number, z: number, pad = 0) {
  return campDefs.some(
    (c) =>
      c.type !== 'scuttle' &&
      (c.x / 100 - x) ** 2 + (c.z / 100 - z) ** 2 <
        ((c.epic ? 5.2 : c.buff ? 3.2 : 2.52) + pad) ** 2,
  );
}

// Exact Summoner's Rift base courtyard footprint traced directly along the team's
// rampart walls, side Base Gates, symmetrical T3 Lane Gate terraces, and back
// forest/fountain perimeter (exact 180° rotational symmetry for Red team).
const blueBaseCourtyard: readonly [number, number][] = [
  [-72.6, 31.8], // base_w west
  [-68.4, 31.8], // base_w east
  [-65.2, 28.4], // Top Gate terrace NW
  [-58.8, 28.4], // Top Gate terrace NE
  [-55.2, 31.6], // base_tm_u west
  [-52.0, 32.3], // base_tm_u east
  [-50.3, 32.6], // gate_b_tm start
  [-46.8, 33.6], // gate_b_tm end
  [-45.2, 34.0], // base_tm_l start
  [-43.4, 34.8], // base_tm_l end
  [-37.48, 32.96], // Mid Gate terrace NW
  [-32.96, 37.48], // Mid Gate terrace SE
  [-34.8, 43.4], // base_mb_u start
  [-34.0, 45.2], // base_mb_u end
  [-33.6, 46.8], // gate_b_mb start
  [-32.6, 50.3], // gate_b_mb end
  [-32.3, 52.0], // base_mb_l start
  [-31.6, 55.2], // base_mb_l end
  [-28.4, 58.8], // Bot Gate terrace NE
  [-28.4, 65.2], // Bot Gate terrace SE
  [-31.8, 68.4], // base_s north
  [-31.8, 72.6], // base_s south
  [-51.0, 72.2], // south retaining wall tucked cleanly under Nexus plaza rim
  [-58.6, 72.0], // inside Nexus plaza
  [-69.6, 69.6], // inside Fountain pool
  [-72.0, 58.6], // inside Nexus plaza
  [-72.2, 51.0], // west retaining wall tucked cleanly under Nexus plaza rim
];
const redBaseCourtyard: readonly [number, number][] = blueBaseCourtyard.map(([x, z]) => [-x, -z]);
export const BASE_FRONT_EDGE_COUNT = 21; // Vertices 0..21 trace the fortified front walls & gates

export function baseCourtyardPolygon(team: number): readonly [number, number][] {
  return team === 0 ? blueBaseCourtyard : redBaseCourtyard;
}

function pointInPolygon(x: number, z: number, poly: readonly [number, number][], pad = 0) {
  // Fast AABB reject
  let inside = false;
  const pad2 = pad * pad;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    if (pad > 0) {
      const dx = xj - xi,
        dz = zj - zi;
      const len2 = dx * dx + dz * dz;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / len2));
      if ((x - (xi + t * dx)) ** 2 + (z - (zi + t * dz)) ** 2 <= pad2) return true;
    }
  }
  return inside;
}

export function inBaseCourtyard(x: number, z: number, pad = 0) {
  if (x <= -25 + pad && z >= 25 - pad && pointInPolygon(x, z, blueBaseCourtyard, pad)) return true;
  if (x >= 25 - pad && z <= -25 + pad && pointInPolygon(x, z, redBaseCourtyard, pad)) return true;
  return false;
}

export function inBase(x: number, z: number, pad = 0) {
  return (
    inBaseCourtyard(x, z, pad) ||
    bases.some((b) => (b.x / 100 - x) ** 2 + (b.z / 100 - z) ** 2 < (15.8 + pad) ** 2) ||
    fountains.some((f) => (f.x / 100 - x) ** 2 + (f.z / 100 - z) ** 2 < (6.31 + pad) ** 2)
  );
}

export function inBrush(x: number, z: number, pad = 0) {
  const sx = x * 100,
    sz = z * 100,
    p = pad * 100;
  return brushes.some((b) => {
    if (sx < b.minX - p || sx > b.maxX + p || sz < b.minZ - p || sz > b.maxZ + p) return false;
    const dx = b.b.x - b.a.x,
      dz = b.b.z - b.a.z;
    const len2 = dx * dx + dz * dz;
    const t =
      len2 === 0 ? 0 : Math.max(0, Math.min(1, ((sx - b.a.x) * dx + (sz - b.a.z) * dz) / len2));
    return (sx - (b.a.x + t * dx)) ** 2 + (sz - (b.a.z + t * dz)) ** 2 <= (b.r + p) ** 2;
  });
}

function wallSegDist(x: number, z: number, w: Wall) {
  let best = Infinity;
  for (let i = 1; i < w.pts.length; i++) {
    const ax = w.pts[i - 1].x / 100,
      az = w.pts[i - 1].z / 100;
    const bx = w.pts[i].x / 100,
      bz = w.pts[i].z / 100;
    const dx = bx - ax,
      dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
    if (d < best) best = d;
  }
  return best;
}

// Deterministic sculpted granite crags dedicated exclusively to Dragon & Baron C-pits.
// Jungle cliff walls stay 100% pure dense alpine groves so every impassable wall reads solidly
// end-to-end with zero invisible-wall gaps and zero rock-vs-plant overlap.
export function rockBluffs(): Crag[] {
  const r = randomSource(5109);
  const crags: Crag[] = [];
  for (const w of walls) {
    if (w.kind !== 'pit') continue;
    const rw = w.r / 100;
    const isBaron = w.pts[0].x < 0;
    const cx = isBaron ? -24.6 : 24.6,
      cz = isBaron ? -29.8 : 29.8;
    for (let s = 1; s < w.pts.length; s++) {
      const ax = w.pts[s - 1].x / 100,
        az = w.pts[s - 1].z / 100;
      const bx = w.pts[s].x / 100,
        bz = w.pts[s].z / 100;
      const segLen = Math.hypot(bx - ax, bz - az);
      const count = Math.max(2, Math.ceil(segLen / (rw * 0.92)));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        // Shift pit crags gently outward by 0.35u so the carved inner rune arena stays cleanly visible
        let px = ax + (bx - ax) * t + (r() - 0.5) * rw * 0.18;
        let pz = az + (bz - az) * t + (r() - 0.5) * rw * 0.18;
        const od = Math.hypot(px - cx, pz - cz) || 1;
        px += ((px - cx) / od) * 0.35;
        pz += ((pz - cz) / od) * 0.35;
        const height = 1.48 + r() * 0.78;
        const width = (rw * (0.84 + r() * 0.18)) / height;
        const depth = width * (0.84 + r() * 0.24);
        const radius = 1.19 * height * Math.max(width, depth);
        crags.push({
          x: px,
          z: pz,
          height,
          width,
          depth,
          yaw: r() * Math.PI * 2,
          radius,
          kind: isBaron ? 'baron' : 'dragon',
        });
      }
    }
  }
  return crags;
}

// Plant dense alpine trees strictly along the Summoner's Rift forested cliff ridges
// and outer countryside belt, enforcing strict clearance from every rock bluff so foliage never clips rock.
export function woodland() {
  const r = randomSource(137);
  const bluffs = rockBluffs();
  const stonework = walls.filter((w) => w.kind === 'rampart' || w.kind === 'alcove');
  const trees: Tree[] = [];
  const cells = new Map<number, Tree[]>();
  const cell = (i: number, j: number) => i + 64 * j;
  function hitsRock(x: number, z: number, plantRadius: number) {
    for (let i = 0; i < bluffs.length; i++) {
      const c = bluffs[i];
      const gap = c.radius + plantRadius + 0.08;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < gap * gap) return true;
    }
    for (let i = 0; i < stonework.length; i++) {
      const w = stonework[i];
      const pad = (w.r / 100) * 1.1 + plantRadius + 0.12;
      if (
        x < w.minX / 100 - pad ||
        x > w.maxX / 100 + pad ||
        z < w.minZ / 100 - pad ||
        z > w.maxZ / 100 + pad
      )
        continue;
      if (wallSegDist(x, z, w) < pad) return true;
    }
    return false;
  }
  function plant(
    x: number,
    z: number,
    height: number,
    deciduous: boolean,
    room: number,
    dense = false,
  ) {
    const width = deciduous ? 0.78 + 0.36 * r() : 0.71 + 0.48 * r();
    const crown = height * width * (deciduous ? 0.44 : 0.36);
    if (room < crown * (dense ? 0.36 : 0.45) || inCamp(x, z, crown) || inBase(x, z, crown * 0.54))
      return;
    // Warm sunlit oaks dominate the golden Red-buff quadrants; cool evergreens dominate Blue-buff quadrants.
    const sunny = Math.sin(x * 0.36) + Math.cos(z * 0.28) + Math.sin(z - x * 1.6);
    const species: Tree['species'] =
      sunny > (deciduous ? -0.31 : 0.54) ? 'oak' : deciduous ? 'rowan' : 'fir';
    // Exact max horizontal vertex reach across all 3 tree sculpts (including up to 1.16x depth scaling).
    const canopy = height * width * (species === 'rowan' ? 0.69 : species === 'oak' ? 0.5 : 0.48);
    if (hitsRock(x, z, canopy)) return;
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        const near = cells.get(cell(a, b));
        if (!near) continue;
        for (const tree of near) {
          const spacing = (dense ? 0.24 : 0.36) + (dense ? 0.45 : 0.52) * (crown + tree.crown);
          if ((tree.x - x) ** 2 + (tree.z - z) ** 2 < spacing * spacing) return;
        }
      }
    }
    const tree: Tree = { x, z, height, width, crown, canopy, species };
    const key = cell(i, j);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(tree);
    trees.push(tree);
  }

  for (const w of walls) {
    if (w.kind !== 'cliff') continue;
    const radius = w.r / 100;
    for (let s = 1; s < w.pts.length; s++) {
      const ax = w.pts[s - 1].x / 100,
        az = w.pts[s - 1].z / 100;
      const bx = w.pts[s].x / 100,
        bz = w.pts[s].z / 100;
      const segLen = Math.hypot(bx - ax, bz - az);
      const nx = segLen ? -(bz - az) / segLen : 0;
      const nz = segLen ? (bx - ax) / segLen : 1;
      const attempts = Math.ceil((segLen + radius * 2.2) * radius * 7.2);
      for (let i = 0; i < attempts; i++) {
        const young = i > attempts * 0.42;
        const u = (r() - 0.14) * 1.28;
        const t = Math.max(0, Math.min(1, u));
        const perp = (r() - 0.5) * 2 * (radius * (young ? 0.84 : 0.56));
        const cap = u < 0 || u > 1 ? (r() - 0.5) * radius * 1.2 : 0;
        const px = ax + (bx - ax) * t + nx * perp + (segLen ? ((bx - ax) / segLen) * cap : 0);
        const pz = az + (bz - az) * t + nz * perp + (segLen ? ((bz - az) / segLen) * cap : 0);
        const dFromSpine = wallSegDist(px, pz, w);
        if (dFromSpine >= radius - 0.12) continue;
        const deciduous = young ? r() < 0.36 : r() < 0.32;
        const h = young ? 1.45 + r() * 1.95 : (2.75 + r() * 2.25) * (deciduous ? 0.8 : 1);
        // The camera looks north: keep tree tips from masking units walking along the far side of the wall.
        if (wallSegDist(px, pz - h * 0.75, w) > radius + 0.9) continue;
        plant(px, pz, h, deciduous, radius - dFromSpine, true);
      }
    }
  }

  // A continuous belt beyond the playable area. Vary the forest edge and
  // the depth of the canopy independently, including around the corners.
  for (let i = 0; i < 5200; i++) {
    const depth = r() * 17;
    const across = (r() - 0.5) * 2 * (edge + depth);
    const along = (edge + depth) * (r() < 0.5 ? -1 : 1);
    const [x, z] = r() < 0.5 ? [across, along] : [along, across];
    const room = depth - 0.61 * Math.sin(across * 0.47) - 0.98 * Math.cos(across * 0.23 + along);
    const deciduous = r() < 0.23;
    const height = (2.5 + 4.2 * r() + Math.min(4.7, depth * 0.41)) * (deciduous ? 0.71 : 1);
    if (z > edge && z - 0.75 * height < edge - 0.65) continue;
    if (
      fountains.some(
        (f) => Math.hypot(f.x / 100 - x, f.z / 100 - z + 0.36 * height) < 6.02 + 0.27 * height,
      )
    )
      continue;
    plant(x, z, height, deciduous, Math.min(depth, room));
  }
  return trees.filter((t) => !nearSite(t.x, t.z, t.crown, t.height));
}
