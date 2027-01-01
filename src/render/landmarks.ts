import * as T from 'three';
import { campDefs, type CampDef } from '../game/jungle';
import { baseGates, bases, fountains, walls, type BaseGate, type Wall } from '../game/map';
import { aura } from './aura';
import { countryside } from './village';
import { standards } from './woodland';
import {
  Sculpt,
  brass,
  gilt,
  iron,
  light,
  liveries,
  polar,
  tau,
  type Paint,
  type Point3,
} from './sculpt';

const rock = '#435562',
  pale = '#aab3af',
  slate = '#64798a';

// Thin inlaid compass points lie below the contact decals.
function compass(
  b: Sculpt,
  color: Paint,
  n: number,
  inner: number,
  outer: number,
  width: number,
  y: number,
  atCourt = false,
) {
  for (let i = 0; i < n; i++) {
    const a = (tau * i) / n;
    if (atCourt && facesPool(a)) continue;
    const mid = inner + 0.34 * (outer - inner);
    const p = polar(a, inner, y),
      q = polar(a, outer, y);
    const l = polar(a - width, mid, y),
      r = polar(a + width, mid, y);
    b.triangle(color, p, l, q, 0.45, 0.79, 1.23);
    b.triangle(color, q, r, p, 1.23, 0.52, 0.45);
  }
}

function fountain(team: number) {
  const root = new T.Group(),
    b = new Sculpt();
  const { velvet, gem, spark, edge } = liveries[team];
  const magic = light(team ? '#e36e79' : '#38b9c9', 0.29);
  // A navigable inner pool, with flush seams along the approach to the lanes.
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32;
    const high = i < 3 || i > 20;
    b.arc(i % 2 ? slate : pale, 5.27, 6.31, 0, high ? 0.235 : 0.048, a + 0.005, tau / 32 - 0.01, 3);
    b.arc(brass, 5.51, 5.64, high ? 0.233 : 0.047, 0.012, a + 0.007, tau / 32 - 0.014, 3);
    b.facet(
      magic,
      polar(a + 0.098, 5.73, high ? 0.235 : 0.05),
      polar(a + 0.098, 6.15, high ? 0.235 : 0.05),
      0.091,
      0.27,
      0.5,
      4,
    );
  }
  b.arc(gilt, 5.19, 5.27, 0, 0.057, 0, tau, 80);
  b.arc(magic, 4.89, 4.946, 0, 0.031, 0, tau, 80);
  b.arc(brass, 4.28, 4.349, 0, 0.035, 0, tau, 72);
  b.arc(brass, 2.88, 2.95, 0, 0.031, 0, tau, 48);
  compass(b, brass, 16, 2.97, 4.21, 0.092, 0.024);
  compass(b, magic, 16, 3.08, 4.09, 0.058, 0.033);
  compass(b, magic, 8, 0.57, 1.64, 0.143, 0.027);
  for (let i = 0; i < 16; i++) {
    const a = (tau * (i + 0.5)) / 16;
    b.arc(magic, 4.517, 4.587, 0, 0.027, a - 0.1, 0.2, 4);
    b.arc(light(spark, 0.44), 4.62, 4.669, 0, 0.031, a - 0.046, 0.092, 3);
  }
  // Fan-shaped stone wings stand between the forest and the water.
  for (let i = -2; i <= 2; i++) {
    const a = -Math.PI / 4 + i * 0.398,
      h = i === 0 ? 3.04 : Math.abs(i) === 1 ? 1.74 : 2.44;
    const [x, , z] = polar(a, 5.872, 0);
    b.column(
      rock,
      x,
      z,
      [
        [0, 0.772],
        [0.36, 0.787],
        [0.64, 0.645],
        [0.818, 0.569],
      ],
      8,
    );
    b.column(
      brass,
      x,
      z,
      [
        [0.683, 0.622],
        [0.84, 0.63],
      ],
      8,
    );
    b.column(
      velvet,
      x,
      z,
      [
        [0.818, 0.56],
        [1.02, 0.478],
      ],
      8,
    );
    for (const s of [-1, 1]) {
      const v = a + s * 0.091;
      b.tube(pale, [
        [...polar(v, 5.795, 0.685), 0.308],
        [...polar(v, 5.873, h * 0.65), 0.227],
        [...polar(v, 6.113, h), 0],
      ]);
      b.facet(gilt, polar(v, 5.55, 0.715), polar(v, 6.114, h + 0.136), 0.15);
    }
    b.facet(light(edge), [x, 0.87, z], [x, h + 0.36, z], 0.331, 1, 0.479, 6);
    b.facet(light(spark), polar(a, 5.545, 1.016), polar(a, 5.769, h + 0.14), 0.122);
    const glow = aura(gem, 3);
    glow.position.set(x, h * 0.75 + 0.39, z);
    root.add(glow);
  }
  root.add(b.mesh());
  return root;
}

// The fountain interrupts the outer two bands of the court.
function facesPool(angle: number) {
  return Math.cos(angle + Math.PI / 4) > 0.89;
}

function palace(team: number) {
  const { velvet, gem } = liveries[team],
    b = new Sculpt();
  // Dressed edging, diamond mosaics and a radiant channel around the Core.
  for (let i = 0; i < 56; i++) {
    if (facesPool(((i + 0.5) * tau) / 56)) continue;
    b.arc(
      i % 2 ? '#708189' : '#859197',
      14.53,
      15.74,
      0,
      0.032,
      (i * tau) / 56 + 0.002,
      tau / 56 - 0.004,
      3,
    );
    b.arc(brass, 15.27, 15.349, 0.032, 0.011, (i * tau) / 56 + 0.002, tau / 56 - 0.004, 3);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    b.arc(gilt, 8.32, 8.406, 0, 0.027, a + 0.028, tau / 12 - 0.056, 8);
    b.arc(light(gem, 0.56), 8.151, 8.201, 0, 0.029, a + 0.059, tau / 12 - 0.118, 8);
    for (const s of [-1, 1]) {
      if (facesPool(a + 0.16 * s)) continue;
      b.arc(brass, 11.13, 11.186, 0, 0.031, a + (s < 0 ? -0.216 : 0.122), 0.094, 3);
      b.arc(brass, 11.521, 11.57, 0, 0.031, a + (s < 0 ? -0.169 : 0.121), 0.048, 3);
    }
  }
  compass(b, brass, 12, 9.117, 13.62, 0.059, 0.023, true);
  compass(b, velvet, 12, 9.33, 13.361, 0.051, 0.031, true);
  compass(b, gilt, 12, 10.291, 12.802, 0.027, 0.038, true);
  compass(b, light(gem, 0.22), 12, 10.45, 11.94, 0.019, 0.044, true);
  b.arc(brass, 3.9, 4.018, 0, 0.027, 0, tau, 72);
  b.arc(light(gem, 0.6), 4.18, 4.232, 0, 0.03, 0, tau, 72);
  compass(b, brass, 12, 4.237, 5.6, 0.04, 0.032);
  return b.mesh();
}

// Fortified Summoner's Rift base curtain wall with Pridefall crenellations and gate bastions.
function rampartWall(w: Wall, team: number) {
  const root = new T.Group(),
    b = new Sculpt();
  const { velvet, gem, spark } = liveries[team];
  const r = w.r / 100;
  for (let i = 1; i < w.pts.length; i++) {
    const ax = w.pts[i - 1].x / 100,
      az = w.pts[i - 1].z / 100;
    const bx = w.pts[i].x / 100,
      bz = w.pts[i].z / 100;
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.round(len / 1.15));
    const ux = (bx - ax) / (len || 1),
      uz = (bz - az) / (len || 1);
    const nx = -uz,
      nz = ux;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = ax + (bx - ax) * t,
        z = az + (bz - az) * t;
      const endCap = k === 0 || k === steps;
      const h = endCap ? 2.55 : 1.98;
      const rad = endCap ? r * 0.96 : r * 0.84;
      b.column(
        k % 2 ? slate : rock,
        x,
        z,
        [
          [0, rad * 1.06],
          [0.32, rad * 0.98],
          [h - 0.14, rad * 0.84],
          [h, rad * 0.88],
        ],
        8,
      );
      b.column(
        brass,
        x,
        z,
        [
          [h - 0.16, rad * 0.89],
          [h - 0.04, rad * 0.91],
        ],
        8,
      );
      b.column(
        pale,
        x,
        z,
        [
          [h - 0.02, rad * 0.9],
          [h + 0.12, rad * 0.78],
        ],
        8,
      );
      if (endCap) {
        b.column(
          velvet,
          x,
          z,
          [
            [h + 0.1, rad * 0.56],
            [h + 0.55, rad * 0.42],
          ],
          8,
        );
        b.facet(light(spark, 0.85), [x, h + 0.42, z], [x, h + 1.28, z], 0.28, 1, 0.45, 6);
        const glow = aura(gem, 2.2, 0.55);
        glow.position.set(x, h + 0.82, z);
        root.add(glow);
      } else {
        // Crenellated stone merlons along outer parapet faces
        for (const s of [-1, 1]) {
          const mx = x + nx * s * rad * 0.56,
            mz = z + nz * s * rad * 0.56;
          b.column(
            pale,
            mx,
            mz,
            [
              [h + 0.06, 0.34],
              [h + 0.44, 0.28],
            ],
            4,
          );
        }
      }
    }
  }
  root.add(b.mesh());
  return root;
}

// Shimmering defending-team Base Gate (allies pass freely; enemies blocked).
function baseGateArch(g: BaseGate, team: number) {
  const root = new T.Group(),
    b = new Sculpt();
  const { gem, spark } = liveries[team];
  const ax = g.a.x / 100,
    az = g.a.z / 100;
  const bx = g.b.x / 100,
    bz = g.b.z / 100;
  const mx = (ax + bx) * 0.5,
    mz = (az + bz) * 0.5;
  const len = Math.hypot(bx - ax, bz - az);
  // Subtle inlaid runic threshold + glowing crystal energy bars floating overhead
  b.rod(light(gem, 0.55), [ax, 0.05, az], [bx, 0.05, bz], 0.16, 0.16, 4);
  b.rod(light(spark, 0.9), [ax, 1.85, az], [bx, 1.85, bz], 0.11, 0.11, 6);
  const bars = Math.max(3, Math.round(len / 0.85));
  for (let i = 1; i < bars; i++) {
    const t = i / bars;
    const x = ax + (bx - ax) * t,
      z = az + (bz - az) * t;
    b.facet(light(gem, 0.65), [x, 0.12, z], [x, 1.82, z], 0.085, 0.6, 0.5, 4);
  }
  const glow = aura(gem, 2.8, 0.42);
  glow.position.set(mx, 1.15, mz);
  root.add(glow, b.mesh());
  return root;
}

function lamp() {
  const b = new Sculpt();
  b.column(
    rock,
    0,
    0,
    [
      [0, 0.744],
      [0.168, 0.745],
      [0.281, 0.589],
      [0.96, 0.451],
      [1.123, 0.596],
    ],
    8,
  );
  b.column(
    brass,
    0,
    0,
    [
      [0.24, 0.651],
      [0.35, 0.637],
      [0.4, 0.52],
    ],
    8,
  );
  b.column(
    gilt,
    0,
    0,
    [
      [1.081, 0.6],
      [1.19, 0.65],
      [1.279, 0.53],
    ],
    8,
  );
  b.column(
    iron,
    0,
    0,
    [
      [1.244, 0.546],
      [1.39, 0.479],
    ],
    8,
  );
  for (let j = 0; j < 4; j++) {
    const a = (j * tau) / 4;
    b.facet(pale, polar(a, 0.609, 0.336), polar(a, 0.55, 1.162), 0.157);
    b.facet(brass, polar(a, 0.458, 1.128), polar(a, 0.386, 2.102), 0.124);
    b.facet(light('#ff922f'), polar(a, 0.165, 1.291), polar(a, 0.29, 1.893), 0.182);
  }
  b.facet(light('#ffd068', 1.45), [0, 1.274, 0], [0, 2.448, 0], 0.349, 1, 0.423, 6);
  const lantern = b.mesh(),
    glow = aura('#ff9231', 3.6, 0.66);
  glow.position.y = 1.873;
  lantern.add(glow);
  return lantern;
}

// Shallow sunken Mid River Ford at (0, 0): inlaid compass flagstones flush in the stream
// with four warm riverside bollards so Mid Lane flows naturally across the river like Summoner's Rift.
function riverFord() {
  const root = new T.Group(),
    b = new Sculpt();
  const lantern = lamp();
  for (const s of [-1, 1]) {
    for (const side of [-1, 1]) {
      const m = lantern.clone();
      m.position.set(side * 5.2, 0, s * 4.5);
      m.scale.setScalar(0.76);
      root.add(m);
    }
  }
  b.arc('#384b57', 2.136, 2.495, 0, 0.019, 0, tau, 56);
  b.arc(brass, 2.116, 2.21, 0, 0.03, 0, tau, 56);
  b.arc(brass, 2.421, 2.53, 0, 0.033, 0, tau, 56);
  compass(b, brass, 8, 0.25, 2.067, 0.227, 0.024);
  compass(b, rock, 8, 0.363, 1.88, 0.146, 0.036);
  b.column(
    brass,
    0,
    0,
    [
      [0, 0.497],
      [0.039, 0.447],
    ],
    8,
  );
  b.column(
    '#2d777e',
    0,
    0,
    [
      [0.039, 0.381],
      [0.054, 0.26],
    ],
    8,
  );
  root.add(b.mesh());
  root.rotation.y = Math.PI / 4;
  return root;
}

// Sculpted Top & Bottom Summoner's Rift Lane Alcove stone ruin parapet wall & brass floor sigil.
function alcoveWall(w: Wall) {
  const root = new T.Group(),
    b = new Sculpt();
  const lantern = lamp();
  const r = w.r / 100;
  // Continuous smooth stone curve along the 3-point crescent with carved limestone coping & brass trim
  const p0 = { x: w.pts[0].x / 100, z: w.pts[0].z / 100 };
  const p1 = { x: w.pts[1].x / 100, z: w.pts[1].z / 100 };
  const p2 = { x: w.pts[2].x / 100, z: w.pts[2].z / 100 };
  const steps = 10;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps,
      u = 1 - t;
    const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
    const z = u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z;
    const isEnd = k === 0 || k === steps;
    const isCenter = k === steps / 2;
    const h = isCenter ? 2.12 : isEnd ? 1.56 : 1.62 + Math.sin(t * Math.PI) * 0.28;
    const rad = isCenter ? r * 0.96 : isEnd ? r * 0.9 : r * 0.78;
    // Lower weathered plinth + tapered dressed masonry shaft
    b.column(
      k % 2 ? slate : rock,
      x,
      z,
      [
        [0, rad * 1.06],
        [0.34, rad * 0.96],
        [h - 0.18, rad * 0.74],
        [h - 0.04, rad * 0.78],
      ],
      8,
    );
    // Subtle inlaid brass band & pale dressed limestone parapet coping (matching Pridefall stonework)
    b.column(
      brass,
      x,
      z,
      [
        [h - 0.22, rad * 0.79],
        [h - 0.13, rad * 0.8],
      ],
      8,
    );
    b.column(
      pale,
      x,
      z,
      [
        [h - 0.04, rad * 0.82],
        [h + 0.09, rad * 0.68],
      ],
      8,
    );
    if (isCenter) {
      // Carved sanctuary keystone crest atop the crescent midpoint
      b.column(
        slate,
        x,
        z,
        [
          [h + 0.06, rad * 0.52],
          [h + 0.36, rad * 0.36],
        ],
        6,
      );
      b.facet(gilt, [x, h + 0.28, z], [x, h + 0.92, z], 0.22, 1, 0.48, 6);
    }
  }
  for (const end of [p0, p2]) {
    const m = lantern.clone();
    m.position.set(end.x, 1.52, end.z);
    m.scale.setScalar(0.6);
    root.add(m);
  }
  // Alcove pocket brass compass medallion centered cleanly behind the crescent wall
  const sign = w.pts[0].x < 0 ? -1 : 1;
  const px = sign * 65.3,
    pz = sign * 65.3;
  const med = new Sculpt();
  med.arc(slate, 1.5, 1.88, 0, 0.025, 0, tau, 28);
  med.arc(brass, 1.45, 1.53, 0, 0.032, 0, tau, 28);
  compass(med, brass, 8, 0.28, 1.4, 0.15, 0.026);
  med.column(
    gilt,
    0,
    0,
    [
      [0, 0.4],
      [0.038, 0.32],
    ],
    8,
  );
  const medMesh = med.mesh();
  medMesh.position.set(px, 0, pz);
  root.add(b.mesh(), medMesh);
  return root;
}

function banner(team: number) {
  const b = new Sculpt(),
    { cloth, velvet } = liveries[team];
  b.column(
    rock,
    0,
    0,
    [
      [0, 0.481],
      [0.185, 0.469],
      [0.347, 0.284],
    ],
    8,
  );
  b.rod(iron, [0, 0, 0], [0, 4.049, 0], 0.095, 0.058);
  b.rod(brass, [-0.165, 3.66, 0], [1.637, 3.66, 0], 0.062);
  b.facet(gilt, [0, 3.714, 0], [0, 4.616, 0], 0.218);
  function clothPoint(i: number, h: number): Point3 {
    return [
      0.111 + i * 0.168 + 0.064 * h,
      3.62 - h,
      0.076 * Math.sin(i * 1.3 + h * 0.973) * (1 + h),
    ];
  }
  for (let i = 0; i < 8; i++) {
    const lo = clothPoint(i, 1.73 + 0.14 * Math.abs(i - 4));
    const hi = clothPoint(i + 1, 1.73 + 0.14 * Math.abs(i - 3));
    const p = clothPoint(i, 0),
      q = clothPoint(i + 1, 0);
    const pigment = i === 0 || i === 7 ? velvet : cloth;
    b.triangle(pigment, p, lo, q, 1, 0.47, 1.16);
    b.triangle(pigment, lo, hi, q, 0.47, 0.61, 1.16);
    b.triangle(pigment, p, q, lo);
    b.triangle(pigment, q, hi, lo);
    b.rod(gilt, lo, hi, 0.048, 0.048, 4);
  }
  // A little winged grain crest on both sides of the field standards.
  for (const side of [-1, 1]) {
    const z = side * 0.179;
    b.facet(gilt, [0.856, 2.086, z], [0.823, 3.359, z], 0.123, 0.31, 0.63, 4);
    for (const wing of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const y = 2.92 - j * 0.241;
        b.facet(
          gilt,
          [0.847 + 0.041 * wing, y - 0.184, z],
          [0.847 + wing * (0.51 - j * 0.089), y + 0.254, z],
          0.108,
          0.32,
          0.49,
          4,
        );
      }
    }
  }
  return b.mesh('standard');
}

// Fallen wood and mushrooms mark ordinary dens even when the pack is gone.
// Only buff camps have shards in their respective colors.
function campEdge({ buff, type, id }: CampDef) {
  const b = new Sculpt();
  const side = id % 2 ? -1 : 1;
  const x = side * (buff ? 1.66 : 1.33),
    z = buff ? -2.22 : -1.69;
  if (!buff) {
    const tilt = 0.31 + 0.17 * (id % 3);
    const end: Point3 = [x + side * 0.57, 0.148, z + tilt];
    b.rod('#664a35', [x - side * 0.79, 0.11, z - tilt], end, 0.213, 0.276, 8);
    b.rod('#d4a168', end, [x + side * 0.582, 0.148, z + tilt * 1.02], 0.222, 0.217, 8);
    b.rod('#593828', [x, 0.234, z], [x - 0.14, 0.55, z - 0.077], 0.115, 0.055, 5);
    b.oval('#699442', x - side * 0.426, 0.303, z - tilt * 0.69, 0.254, 0.075, 0.181, true);
  }
  const color = type === 'red' ? '#ff6438' : '#61d8ff';
  for (let i = 0; i < 7; i++) {
    const a = i * 2.41;
    b.facet(
      i % 2 ? '#89ad41' : '#4c9237',
      [x + side * 0.37, 0, z + 0.41],
      [x + side * 0.37 + 0.45 * Math.cos(a), 0.28 + (i % 3) * 0.156, z + 0.41 + 0.42 * Math.sin(a)],
      0.123,
      0.36,
      0.49,
      4,
    );
  }
  for (let j = 0; j < 4; j++) {
    const u = x - side * j * 0.225,
      v = z + 0.39 + 0.104 * Math.sin(j * 3.7);
    const h = [0.27, 0.44, 0.24, 0.13][j];
    if (buff) {
      b.oval(slate, u, 0.084, v, 0.331, 0.24, 0.338, true);
      b.facet(
        light(color, 0.58),
        [u, 0.07, v],
        [u + side * (0.24 - j * 0.21), h * 2.86, v + 0.11],
        h * 0.52,
        1,
        0.69,
        5,
      );
    } else {
      b.rod('#f2db9e', [u, 0, v], [u, h, v], h * 0.19, h * 0.16, 5);
      b.column(
        j % 2 ? '#d96326' : '#e4933a',
        u,
        v,
        [
          [h * 0.9, h * 0.28],
          [h, h * 0.59],
          [h * 1.33, h * 0.24],
          [h * 1.39, 0],
        ],
        7,
      );
    }
  }
  return b.mesh();
}

// Authentic Summoner's Rift C-shaped Dragon / Baron Pit cliff & rune floor:
// solid rocky horseshoe curving around the back 225° wall while opening wide into the river!
function pit(color: string, isBaron: boolean) {
  const b = new Sculpt(),
    mark = light(color, 0.52);
  const radius = 5.1,
    blocks = 28;
  // Floor ring & carved rune compass
  for (let i = 0; i < blocks; i++) {
    const a = (tau * i) / blocks;
    const t = tau / blocks;
    b.arc(
      i % 2 ? '#544852' : '#4d404d',
      radius - 1.55,
      radius - 0.52,
      0,
      0.036,
      a + 0.006,
      t - 0.012,
      3,
    );
    if (i % 4 === 0) {
      b.facet(
        mark,
        polar(a, radius - 1.85, 0.031),
        polar(a, radius - 0.58, 0.031),
        0.138,
        0.33,
        0.6,
        4,
      );
    }
  }
  b.arc(mark, 2.72, 2.8, 0, 0.03, 0, tau, 48);
  compass(b, mark, 7, 0.42, 2.66, 0.176, 0.031);

  // Solid C-shaped cliff wall matching map.ts pit arc:
  // Dragon (+2460,+2980) back wall spans world angle [0.08π .. 1.42π] (opens NE at -0.25π);
  // Baron (-2460,-2980) is rotated 180° (opens SW at +0.75π).
  // Note: polar(a, r) uses x=sin(a), z=cos(a), so world (cos θ, sin θ) = polar(π/2 - θ, r).
  const offset = isBaron ? Math.PI : 0;
  const cliffSteps = 12;
  for (let i = 0; i <= cliffSteps; i++) {
    const f = i / cliffSteps;
    const theta = offset + Math.PI * (0.1 + f * 1.3);
    const x = Math.cos(theta) * 5.65,
      z = Math.sin(theta) * 5.65;
    const centerBoost = Math.sin(f * Math.PI);
    const h = 1.65 + centerBoost * 1.15;
    // Glowing carved monolith rune obelisks rising cleanly above the pit crag ridge
    if (i % 2 === 0) {
      const sp = 1.15 + centerBoost * 1.45;
      b.column(
        slate,
        x,
        z,
        [
          [0, 0.72],
          [h * 0.72, 0.54],
          [h, 0.36],
        ],
        6,
      );
      b.facet(
        mark,
        [x * 0.94, h * 0.58, z * 0.94],
        [x * 1.0, h + sp, z * 1.0],
        0.3,
        1,
        0.58,
        5,
      );
    }
  }
  return b.mesh();
}

export function landmarks() {
  const land = new T.Group(),
    factions = new T.Group();
  const ford = riverFord();
  ford.position.set(0, 0, 0);
  land.add(ford);

  for (const w of walls) {
    if (w.kind === 'alcove') land.add(alcoveWall(w));
  }

  for (const team of [0, 1]) {
    const court = palace(team),
      pool = fountain(team),
      flag = banner(team);
    const base = bases[team],
      spring = fountains[team];
    court.position.set(base.x / 100, 0, base.z / 100);
    pool.position.set(spring.x / 100, 0, spring.z / 100);
    court.rotation.y = pool.rotation.y = team * Math.PI;
    factions.add(pool, court);
    for (const w of walls) {
      if (w.kind === 'rampart' && w.team === team) factions.add(rampartWall(w, team));
    }
    for (const g of baseGates) {
      if (g.team === team) factions.add(baseGateArch(g, team));
    }
    for (const { x, z, scale } of standards[team]) {
      const copy = flag.clone();
      copy.position.set(x, 0, z);
      copy.scale.setScalar(scale);
      factions.add(copy);
    }
  }
  for (const c of campDefs) {
    if (c.type === 'scuttle') continue;
    const camp = c.epic
      ? pit(c.type === 'baron' ? '#bc62ff' : '#ff893c', c.type === 'baron')
      : campEdge(c);
    camp.position.set(c.x / 100, 0, c.z / 100);
    land.add(camp);
  }
  land.add(factions);
  const turnSails = countryside(land);
  return { land, factions, turnSails };
}
