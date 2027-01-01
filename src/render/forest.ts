import * as T from 'three';
import { Sculpt, polar, tau, type Point3 } from './sculpt';

type Random = () => number;

// Low branches hang past the tier below. Staggering both the forks and
// the highlighted tips breaks up the circular outline seen from above.
function fir(r: Random) {
  const b = new Sculpt();
  b.tube(
    '#87523b',
    [
      [0, -0.015, 0, 0.069, 0.43],
      [-0.009, 0.26, 0, 0.036],
      [0.052, 0.95, 0, 0.006],
    ],
    6,
  );
  for (let i = 0; i < 5; i++)
    b.rod('#76513c', [0, 0.078, 0], polar(i * 1.26, 0.149, -0.011), 0.031, 0, 4);
  const shade = ['#195065', '#206658', '#24785d', '#358758', '#60a961', '#87bc69'];
  for (let layer = 0; layer < 6; layer++) {
    const y = 0.195 + layer * 0.124,
      w = 0.337 - layer * 0.044;
    const count = 10 - layer,
      offset = layer * 2.4;
    const branch = (a: number, length: number, dy: number): Point3 => [
      0.075 * y ** 2 + Math.sin(a) * length,
      y + dy,
      Math.cos(a) * length,
    ];
    const apex: Point3 = [0.075 * (y + 0.25) ** 2, Math.min(1.038, y + 0.294), 0];
    for (let j = 0; j < count; j++) {
      const a = offset + (tau * j) / count,
        half = Math.PI / count;
      const length = w * (0.732 + r() * 0.47);
      const tip = branch(a, length, -0.023 + r() * 0.106);
      const left = branch(a - half, w * 0.6, 0.095),
        right = branch(a + half, w * 0.6, 0.095);
      const knee = branch(a + 0.024, length * 0.655, 0.122);
      const c = shade[layer],
        tone = 0.77 + r() * 0.53;
      const high = layer === 5 ? 1.36 : 0.52;
      b.triangle(c, apex, left, knee, high * 0.81, 0.59, tone);
      b.triangle(c, apex, knee, right, high, tone, 0.61);
      b.triangle(c, left, tip, knee, 0.53, tone * 1.62, tone);
      b.triangle(c, knee, tip, right, tone * 0.95, tone * 1.31, 0.54);
      b.triangle(c, right, tip, left, 0.36, 0.62, 0.31);
      if (layer < 5) {
        const tuft = branch(a + half * 0.54, length * 0.96, -0.015);
        b.triangle(c, knee, tuft, right, tone * 1.21, tone * 1.55, 0.43);
        b.triangle(c, right, tuft, tip, 0.46, tone, 0.63);
      }
    }
  }
  return b;
}

// Low, forked rowans catch the light in the gaps between taller firs.
function rowan(r: Random) {
  const b = new Sculpt();
  const bark = '#88563b';
  b.tube(
    bark,
    [
      [0, -0.02, 0, 0.075, 0.35],
      [-0.044, 0.25, 0, 0.044],
      [0.036, 0.51, 0.03, 0.041],
      [0.031, 0.9, 0.09, 0.015],
    ],
    6,
  );
  for (let i = 0; i < 5; i++)
    b.rod(bark, [-0.021, 0.14, 0], polar(i * 1.26, 0.186, -0.013), 0.035, 0, 4);
  for (let i = 0; i < 7; i++) {
    const a = 2.4 * i;
    const [x, y, z] = polar(a, i === 6 ? 0.073 : 0.267 - i * 0.01, 0.54 + 0.05 * i);
    const size = 0.199 + r() * 0.062;
    if (i !== 6) b.rod(bark, [-0.044 + i * 0.016, y - 0.278, 0], [x, y, z], 0.033, 0.013, 4);
    const col = ['#30735d', '#478e52', '#5e9747', '#65a743', '#78ae50', '#98bd54', '#bacc61'][i];
    const top: Point3 = [x + 0.017, y + size * 0.71, z - 0.024];
    const base: Point3 = [x, y - size * 0.55, z];
    const fan = (theta: number, d: number, h: number): Point3 => [
      x + Math.sin(theta) * size * d,
      y + size * h,
      z + Math.cos(theta) * size * d,
    ];
    for (let j = 0; j < 8; j++) {
      const theta = a + (j * tau) / 8;
      const left = fan(theta, 0.74, 0.17),
        right = fan(theta + tau / 8, 0.74, 0.17);
      const ridge = fan(theta + 0.343, 0.57, 0.38 + 0.19 * r());
      const tip = fan(theta + 0.473, 0.78 + r() * 0.46, -r() * 0.35);
      b.triangle(col, top, left, ridge, 1.36, 0.74, 1.3);
      b.triangle(col, top, ridge, right, 1.36, 1.3, 0.93);
      b.triangle(col, left, tip, ridge, 0.53, 1.3, 1.15);
      b.triangle(col, tip, right, ridge, 0.93, 0.68, 1.05);
      b.triangle(col, base, tip, left, 0.16, 0.76, 0.49);
      b.triangle(col, base, right, tip, 0.16, 0.47, 0.65);
      if (j % 2 === 0) {
        const leaf = fan(theta + 0.23, 1.14, 0.21);
        b.triangle(col, ridge, left, leaf, 1.26, 0.94, 1.72);
        b.triangle(col, leaf, tip, ridge, 1.73, 1.12, 1.19);
      }
    }
  }
  return b;
}

// Scalloped skirts on stacked canopies keep the softer broadleaf silhouette
// readable at lane zoom. Dark undersides leave space between the tiers.
function oak(r: Random) {
  const b = new Sculpt();
  b.tube(
    '#794832',
    [
      [0, -0.04, 0, 0.103, 0.47],
      [0.013, 0.224, 0.016, 0.066],
      [-0.063, 0.582, 0, 0.04],
    ],
    7,
  );
  for (let i = 0; i < 5; i++)
    b.rod('#775037', [0, 0.133, 0], polar(i * 1.26, 0.158, -0.023), 0.041, 0, 4);
  for (let j = 0; j < 3; j++) {
    const radius = [0.401, 0.352, 0.267][j],
      h = 0.338 + j * 0.176;
    const n = 14 - 2 * j;
    const col = ['#438550', '#73ad44', '#a1c654'][j];
    const point = (i: number, d: number, y: number): Point3 => {
      const a = (i * tau) / n + j * 1.85;
      return [Math.sin(a) * d * radius - j * 0.017, h + y, Math.cos(a) * d * radius];
    };
    const rim: Point3[] = [],
      lip: Point3[] = [],
      cap: Point3[] = [];
    for (let i = 0; i < n; i++) {
      const dy = (i % 2) * 0.043 + r() * 0.026,
        size = 0.92 + 0.13 * r();
      rim.push(point(i, size, dy));
      lip.push(point(i + 0.12, size * 0.913, dy + 0.109));
      cap.push(point(i + 0.33, size * 0.61, 0.206 + r() * 0.032));
    }
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      b.triangle(col, rim[k], rim[i], point(0, 0, -0.093), 0.5, 0.42, 0.22);
      b.triangle(col, rim[i], rim[k], lip[i], 0.53, 0.49, 0.93);
      b.triangle(col, lip[i], rim[k], lip[k], 0.93, 0.49, 1.12);
      b.triangle(col, lip[i], lip[k], cap[i], 0.78, 1.14, 1.29);
      b.triangle(col, cap[i], lip[k], cap[k], 1.29, 1.11, 0.92);
      b.triangle(col, cap[i], cap[k], point(0, 0.071, 0.268), 1.02, 1.24, 1.31);
      if (i % 2 === 0) {
        b.triangle(col, lip[i], point(i + 0.55, 1.053, 0.071), lip[k], 0.92, 1.19, 1);
        // A few small lit leaf clusters on each rounded mass.
        const leaf = point(i + 0.32, 0.784, 0.18);
        b.triangle(
          col,
          leaf,
          point(i + 0.26, 0.904, 0.197),
          point(i + 0.77, 0.758, 0.221),
          1.06,
          1.59,
          1.37,
        );
        b.triangle(
          col,
          leaf,
          point(i - 0.15, 0.843, 0.212),
          point(i + 0.19, 0.945, 0.153),
          1,
          1.62,
          1.28,
        );
      }
    }
  }
  return b;
}

function rock(r: Random) {
  const b = new Sculpt();
  const rim: Point3[] = [],
    top: Point3[] = [],
    foot: Point3[] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n;
    const h = 0.48 + r() * 0.29 + 0.19 * Math.sin(a);
    rim.push(polar(a, 0.66 + r() * 0.23, h * 0.53));
    foot.push(polar(a - 0.066, 0.781 + r() * 0.28, -0.17));
    top.push(polar(a + 0.031, 0.31 + r() * 0.24, h));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const stone = i % 2 ? '#78868b' : '#728386',
      moss = i % 3 ? '#7eaf51' : '#5e9953';
    b.triangle(stone, foot[i], foot[j], rim[i], 0.23, 0.31, 0.89);
    b.triangle(stone, foot[j], rim[j], rim[i], 0.31, 0.97, 0.89);
    b.triangle(stone, rim[i], rim[j], top[i], 0.89, 1.04, 1.35);
    b.triangle(i % 3 ? stone : moss, rim[j], top[j], top[i], 0.92, 1.04, 1.29);
    b.triangle(i < 4 ? moss : stone, top[i], top[j], [0.127, 0.861, 0.078], 0.75, 1, 1.17);
  }
  return b;
}

function fern(r: Random, reeds = false) {
  const b = new Sculpt();
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4,
      h = 0.36 + r() * 0.61,
      w = (reeds ? 0.34 : 0.66) * (0.6 + r() * 0.63);
    const root = polar(a, 0.035, -0.02),
      tip = polar(a, w, h * (reeds ? 1.5 : 0.866));
    const left = polar(a - 0.4, w * 0.486, h * 0.691),
      right = polar(a + 0.4, w * 0.486, h * 0.691);
    const crease = polar(a, w * 0.403, h * 0.803);
    const col = i % 3 ? '#8ec554' : '#58994f';
    b.triangle(col, root, left, crease, 0.12, 0.573, 1);
    b.triangle(col, root, crease, right, 0.17, 0.758, 0.52);
    b.triangle(col, left, tip, crease, 0.537, 1.47, 0.953);
    b.triangle(col, crease, tip, right, 0.853, 1.269, 0.478);
    if (reeds && i % 3 === 0) {
      const x = 0.234 * Math.sin(a),
        z = 0.234 * Math.cos(a);
      b.rod('#acb953', [0, 0, 0], [x, h + 0.31, z], 0.017, 0.014, 3);
      b.rod('#e69643', [x, h + 0.26, z], [x, h + 0.594, z], 0.046, 0.032, 5);
    }
  }
  return b;
}

function flowers(r: Random) {
  const b = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = polar(i * 2.4, r() * 0.74, 0.36 + r() * 0.46);
    b.rod('#689339', [x * 0.65, 0, z * 0.65], [x, y, z], 0.019, 0.015, 3);
    const petal = (a: number, d: number, h: number): Point3 => [
      x + d * Math.sin(a),
      y + h,
      z + d * Math.cos(a),
    ];
    for (let j = 0; j < 5; j++) {
      const a = (tau * j) / 5 + i;
      const len = i === 0 ? 0.246 : 0.185;
      const tip = petal(a, len, 0.057);
      b.triangle('#fff5dd', [x, y, z], petal(a - 0.516, len * 0.719, 0.014), tip, 0.8, 1.3, 1.56);
      b.triangle('#fff5dd', [x, y, z], tip, petal(a + 0.516, len * 0.719, 0.047), 0.8, 1.56, 1.1);
    }
    b.oval('#ffae28', x, y + 0.044, z, 0.077, 0.055, 0.077, true);
  }
  return b;
}

function lily() {
  const b = new Sculpt();
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10;
    b.triangle(
      '#85be64',
      [0, 0.036, 0],
      polar(a, 0.47, 0.047),
      polar(a + 0.588, 0.47, 0.047),
      0.42,
      0.97,
      1.22,
    );
    b.facet(
      i % 2 ? '#f17bbb' : '#ffdadd',
      [0, 0.049, 0],
      polar(a, i % 2 ? 0.28 : 0.132, i % 2 ? 0.183 : 0.319),
      0.076,
      0.49,
    );
  }
  b.oval('#ffcf60', 0, 0.211, 0, 0.086, 0.132, 0.091);
  return b;
}

function crag(r: Random) {
  const b = new Sculpt();
  const base: Point3[] = [],
    mid: Point3[] = [],
    ledge: Point3[] = [],
    cap: Point3[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n;
    const h = 1.05 + r() * 0.42 + 0.16 * Math.cos(a * 2);
    const rad = 0.88 + r() * 0.18;
    base.push(polar(a - 0.04, rad * 1.12, -0.18));
    mid.push(polar(a, rad * 0.96, h * 0.48));
    ledge.push(polar(a + 0.05, rad * 0.78, h * 0.86));
    cap.push(polar(a + 0.08, rad * 0.46, h));
  }
  const crown: Point3 = [0.06, 1.24, -0.04];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dark = i % 2 ? '#596b73' : '#65787d';
    const lightRock = i % 2 ? '#78898d' : '#859696';
    const moss = i % 3 ? '#5f9a4c' : '#7cb451';
    b.triangle(dark, base[i], base[j], mid[i], 0.25, 0.3, 0.78);
    b.triangle(dark, base[j], mid[j], mid[i], 0.3, 0.82, 0.78);
    b.triangle(lightRock, mid[i], mid[j], ledge[i], 0.76, 0.85, 1.08);
    b.triangle(lightRock, mid[j], ledge[j], ledge[i], 0.85, 1.12, 1.08);
    b.triangle(moss, ledge[i], ledge[j], cap[i], 0.85, 0.95, 1.18);
    b.triangle(moss, ledge[j], cap[j], cap[i], 0.95, 1.22, 1.18);
    b.triangle(i % 2 ? '#7eb64f' : '#629d4b', cap[i], cap[j], crown, 1.02, 1.14, 1.28);
  }
  return b;
}

// Tall swaying Summoner's Rift meadow brush blades (shoulder-height emerald-gold tufts).
function brushTuft(r: Random) {
  const b = new Sculpt();
  const count = 16;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399 + r() * 0.2;
    const off = 0.08 + r() * 0.38;
    const h = 1.05 + r() * 0.58;
    const lean = 0.36 + r() * 0.42;
    const ox = Math.sin(a) * off,
      oz = Math.cos(a) * off;
    const w = 0.16 + r() * 0.08;
    const px = Math.cos(a) * w,
      pz = -Math.sin(a) * w;
    const rootL: Point3 = [ox - px, -0.02, oz - pz];
    const rootR: Point3 = [ox + px, -0.02, oz + pz];
    const midL: Point3 = [ox + Math.sin(a) * lean * 0.48 - px * 0.65, h * 0.56, oz + Math.cos(a) * lean * 0.48 - pz * 0.65];
    const midR: Point3 = [ox + Math.sin(a) * lean * 0.48 + px * 0.65, h * 0.56, oz + Math.cos(a) * lean * 0.48 + pz * 0.65];
    const tip: Point3 = [ox + Math.sin(a) * lean, h, oz + Math.cos(a) * lean];
    const col = i % 3 === 0 ? '#559c44' : i % 3 === 1 ? '#72b846' : '#3d8649';
    b.triangle(col, rootL, rootR, midL, 0.28, 0.34, 0.94);
    b.triangle(col, rootR, midR, midL, 0.34, 0.98, 0.94);
    b.triangle(col, midL, midR, tip, 0.92, 1.02, 1.54);
    b.triangle(col, rootR, rootL, midL, 0.22, 0.28, 0.78);
    b.triangle(col, midR, rootR, midL, 0.88, 0.28, 0.78);
    b.triangle(col, midR, midL, tip, 0.78, 0.88, 1.42);
  }
  return b;
}

type Form = 'fir' | 'rowan' | 'oak' | 'stone' | 'crag' | 'fern' | 'reeds' | 'flowers' | 'lily' | 'brush';
const isTree = (form: Form) => form === 'fir' || form === 'oak' || form === 'rowan';
const castsShadow = (form: Form) => isTree(form) || form === 'stone' || form === 'crag';
interface Cluster {
  form: Form;
  parts: [T.Matrix4, T.Color][];
}

export class Scenery {
  private clusters = new Map<string, Cluster>();
  private geometry: Record<Form, T.BufferGeometry>;
  constructor(r: Random) {
    const shape = (s: Sculpt, flexibility = 0) => {
      const g = s.mesh().geometry;
      g.deleteAttribute('finish');
      const pos = g.getAttribute('position');
      const bend = new Float32Array(pos.count);
      for (let i = 0; i < bend.length; i++) {
        const h = Math.max(0, pos.getY(i));
        // Anchor the roots. Tips of branches catch more wind than the trunk.
        bend[i] = flexibility * h * (h + Math.hypot(pos.getX(i), pos.getZ(i)));
      }
      g.setAttribute('bend', new T.BufferAttribute(bend, 1));
      return g;
    };
    this.geometry = {
      fir: shape(fir(r), 0.012),
      rowan: shape(rowan(r), 0.018),
      stone: shape(rock(r)),
      crag: shape(crag(r)),
      fern: shape(fern(r), 0.039),
      reeds: shape(fern(r, true), 0.044),
      flowers: shape(flowers(r), 0.059),
      lily: shape(lily()),
      oak: shape(oak(r), 0.012),
      brush: shape(brushTuft(r), 0.052),
    };
  }
  place(
    form: Form,
    tint: string,
    x: number,
    z: number,
    size: number,
    yaw: number,
    width = 1,
    depth = width,
  ) {
    // A map-wide InstancedMesh defeats frustum culling in *both* passes.
    const cell = isTree(form) ? 12 : 21;
    const key = form + ':' + Math.floor(x / cell) + ':' + Math.floor(z / cell);
    let cluster = this.clusters.get(key);
    if (!cluster) this.clusters.set(key, (cluster = { form, parts: [] }));
    const matrix = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(new T.Vector3(size * width, size, size * depth))
      .setPosition(x, 0, z);
    cluster.parts.push([matrix, new T.Color(tint)]);
  }
  build(material: T.Material, depth?: T.MeshDepthMaterial) {
    const root = new T.Group();
    for (const { form, parts } of this.clusters.values()) {
      const mesh = new T.InstancedMesh(this.geometry[form], material, parts.length);
      parts.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.castShadow = castsShadow(form);
      if (isTree(form)) mesh.customDepthMaterial = depth;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
    return root;
  }
}
