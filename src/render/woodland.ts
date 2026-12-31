import { campDefs } from '../game/jungle';
import { bases, fountains, groves, LIMIT } from '../game/map';
import { randomSource } from './pattern';

interface Tree {
  x: number;
  z: number;
  height: number;
  width: number;
  crown: number;
  species: 'fir' | 'rowan' | 'oak';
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

export function inBase(x: number, z: number, pad = 0) {
  return (
    bases.some((b) => (b.x / 100 - x) ** 2 + (b.z / 100 - z) ** 2 < (15.8 + pad) ** 2) ||
    fountains.some((f) => (f.x / 100 - x) ** 2 + (f.z / 100 - z) ** 2 < (6.31 + pad) ** 2)
  );
}

// Plant the largest trees first. Smaller crowns can share some of their
// shade, but even a sapling needs room for its trunk and roots.
export function woodland() {
  const r = randomSource(137);
  const trees: Tree[] = [];
  const cells = new Map<number, Tree[]>();
  const cell = (i: number, j: number) => i + 64 * j;
  function plant(x: number, z: number, height: number, deciduous: boolean, room: number) {
    const width = deciduous ? 0.78 + 0.36 * r() : 0.71 + 0.51 * r();
    const crown = height * width * (deciduous ? 0.398 : 0.304);
    if (room < crown * 0.66 || inCamp(x, z, crown) || inBase(x, z, crown * 0.54)) return;
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        const near = cells.get(cell(a, b));
        if (!near) continue;
        for (const tree of near) {
          const spacing = 0.42 + 0.54 * (crown + tree.crown);
          if ((tree.x - x) ** 2 + (tree.z - z) ** 2 < spacing * spacing) return;
        }
      }
    }
    // Round oak crowns dominate the sunny edges, with evergreens and
    // smaller rowans breaking up their silhouette in the interior.
    const sunny = Math.sin(x * 0.36) + Math.cos(z * 0.28) + Math.sin(z - x * 1.6);
    const species = sunny > (deciduous ? -0.31 : 0.54) ? 'oak' : deciduous ? 'rowan' : 'fir';
    const tree: Tree = { x, z, height, width, crown, species };
    const key = cell(i, j);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(tree);
    trees.push(tree);
  }

  for (const g of groves) {
    const x = g.x / 100,
      z = g.z / 100,
      radius = g.r / 100;
    // A few families of trees grow around scattered seed sources. The
    // intervening gaps carry young growth, with room for patches of light.
    const seeds = Array.from({ length: Math.ceil(radius * 0.58) }, () => ({
      dx: (r() - 0.5) * radius * 1.29,
      dz: (r() - 0.5) * radius * 1.29,
      rowan: r() < 0.27,
    }));
    const attempts = Math.ceil(radius ** 2 * 4.1);
    for (let i = 0; i < attempts; i++) {
      const seed = seeds[i % seeds.length];
      const young = i > attempts * 0.44;
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * (young ? radius : 3.65);
      const dx = (young ? 0 : seed.dx) + d * Math.cos(a);
      const dz = (young ? 0 : seed.dz) + d * Math.sin(a);
      const deciduous = young ? r() < 0.29 : seed.rowan;
      const h = young ? 1.62 + r() * 2.51 : (4.35 + r() * 3.42) * (deciduous ? 0.75 : 1);
      // The camera looks north. Keep the tips from masking units walking
      // along the far side of the grove, especially at narrow entrances.
      if (Math.hypot(dx, dz - h * 0.75) > radius + 0.85) continue;
      plant(x + dx, z + dz, h, deciduous, radius - Math.hypot(dx, dz));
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
