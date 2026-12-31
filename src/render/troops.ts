import * as T from 'three';
import type { Troop } from '../game/units';
import { Sculpt, brass, gilt, iron, steel, light, liveries, metal, tau } from './sculpt';
import { herald } from './epics';

const leather = '#462838',
  visor = '#10172b';

function cannon(team: number) {
  const { cloth, velvet, gem, edge, spark } = liveries[team];
  const root = new T.Group(),
    cart = new Sculpt(),
    gun = new Sculpt();
  cart.column(
    iron,
    0,
    0,
    [
      [0.32, 0.55],
      [0.51, 0.72],
      [0.86, 0.74],
    ],
    8,
    1.33,
  );
  cart.column(
    cloth,
    0,
    0,
    [
      [0.7, 0.78],
      [0.95, 0.84],
      [1.08, 0.7],
    ],
    8,
    1.27,
  );
  cart.column(
    gilt,
    0,
    0,
    [
      [0.89, 0.83],
      [0.96, 0.86],
      [1.01, 0.78],
    ],
    8,
    1.27,
  );
  for (const s of [-1, 1]) {
    const wheel = new Sculpt(),
      z = s * 0.56;
    cart.rod(iron, [-0.85, 0.47, z], [0.85, 0.47, z], 0.12);
    for (const side of [-1, 1]) {
      const x = side * 0.73;
      wheel.rod(iron, [side * 0.61, 0.47, z], [side * 0.87, 0.47, z], 0.48, 0.48, 12);
      wheel.rod(brass, [side * 0.86, 0.47, z], [side * 0.92, 0.47, z], 0.43, 0.39, 12);
      wheel.rod(velvet, [side * 0.91, 0.47, z], [side * 0.93, 0.47, z], 0.34, 0.34, 12);
      for (let i = 0; i < 6; i++) {
        const angle = (i * tau) / 6;
        wheel.rod(
          brass,
          [x * 1.29, 0.47, z],
          [x * 1.29, 0.47 + Math.cos(angle) * 0.34, z + Math.sin(angle) * 0.34],
          0.055,
          0.026,
          4,
        );
      }
      wheel.rod(gilt, [side * 0.91, 0.47, z], [side * 0.99, 0.47, z], 0.19, 0.12);
      wheel.oval(light(gem), side, 0.47, z, 0.06, 0.091, 0.091, true);
    }
    root.add(wheel.mesh('wheel', [0, 0.47, z]));
    cart.tube(
      cloth,
      [
        [s * 0.54, 0.9, -0.64, 0.22],
        [s * 0.57, 1.37, -0.24, 0.24],
        [s * 0.48, 1.2, 0.57, 0.14],
      ],
      6,
    );
    cart.rod(gilt, [s * 0.53, 1.36, -0.46], [s * 0.59, 1.4, 0.43], 0.075);
  }
  // Reinforced breech, barrel hoops and a recessed luminous bore.
  gun.oval(iron, 0, 1.36, -0.35, 0.57, 0.52, 0.64);
  gun.tube(
    metal('#4b6685'),
    [
      [0, 1.32, -0.4, 0.49],
      [0, 1.39, 0.28, 0.41],
      [0, 1.54, 1.23, 0.34],
    ],
    12,
  );
  for (const z of [-0.6, -0.11, 0.21, 0.84, 1.02]) {
    const r = z < 0 ? 0.52 : 0.44;
    gun.rod(
      z === 1.02 ? gilt : brass,
      [0, 1.36 + 0.15 * z, z],
      [0, 1.38 + 0.15 * z, z + 0.14],
      r,
      r,
      12,
    );
  }
  gun.rod(visor, [0, 1.54, 1.21], [0, 1.55, 1.26], 0.29, 0.27, 12);
  gun.rod(light(gem), [0, 1.56, 1.25], [0, 1.56, 1.27], 0.2, 0.21, 12);
  gun.facet(light(edge), [0, 1.69, -0.81], [0, 1.83, 0.41], 0.265, 0.8);
  gun.facet(light(spark), [0, 1.76, -0.72], [0, 1.89, 0.24], 0.166);
  root.add(cart.mesh(), gun.mesh('barrel', [0, 1.32, 0]));
  return root;
}

function guard(team: number, mage: boolean, heavy: boolean) {
  const { cloth, velvet, edge, gem, spark } = liveries[team];
  const b = new Sculpt(),
    weapon = new Sculpt(),
    root = new T.Group();
  const trim = metal('#ffdc8b');
  for (const s of [-1, 1]) {
    const foot = new Sculpt();
    foot.rod(leather, [s * 0.17, 0.11, 0], [s * 0.16, 0.47, -0.02], 0.105, 0.14, 6);
    foot.oval(iron, s * 0.17, 0.13, 0.07, 0.147, 0.142, 0.23, true);
    foot.oval(steel, s * 0.17, 0.15, 0.18, 0.134, 0.094, 0.13, true);
    root.add(foot.mesh(s < 0 ? 'left' : 'right', [s * 0.16, 0.44, 0]));
  }
  b.column(
    velvet,
    0,
    0,
    [
      [0.24, 0.4, 0.6],
      [0.55, 0.27],
      [0.75, 0.32],
    ],
    8,
    0.87,
  );
  b.column(
    cloth,
    0,
    0,
    [
      [0.29, 0.42],
      [0.56, 0.27],
      [0.78, 0.35],
      [0.88, 0.25],
    ],
    10,
    0.87,
  );
  b.column(
    brass,
    0,
    0,
    [
      [0.48, 0.34],
      [0.55, 0.32],
    ],
    10,
    0.87,
  );
  // A split cape and bright mantle keep both factions readable from behind.
  for (const s of [-1, 1]) {
    b.leaf(
      cloth,
      [0, 0.89, -0.2],
      [s * 0.36, 0.73, -0.23],
      [s * 0.32, 0.21, -0.55],
      [0, 0.35, -0.49],
      [s * 0.21, 0.53, -0.48],
    );
    b.rod(edge, [s * 0.29, 0.73, -0.24], [s * 0.32, 0.21, -0.55], 0.045, 0.02, 4);
    b.rod(velvet, [s * 0.32, 0.73, 0], [s * 0.48, 0.57, 0.17], 0.126, 0.122);
    b.oval(iron, s * 0.47, 0.58, 0.22, 0.135, 0.14, 0.145, true);
    const x = s * (heavy ? 0.43 : 0.35),
      w = heavy ? 0.31 : 0.21;
    b.column(
      brass,
      x,
      0,
      [
        [0.66, w],
        [0.73, w * 1.06],
        [0.84, w * 0.8],
      ],
      8,
      1.09,
    );
    b.column(
      heavy ? steel : cloth,
      x,
      0,
      [
        [0.73, w],
        [0.84, w * 0.96],
        [heavy ? 1.04 : 0.93, w * 0.39],
      ],
      8,
      1.1,
    );
    if (heavy) b.facet(gilt, [x, 0.8, 0], [x * 1.7, 1.26, 0], 0.13);
  }
  b.facet(gilt, [0, 0.37, 0.29], [0, 0.88, 0.36], 0.116, 0.6, 0.63, 4);
  b.oval(visor, 0, 1.062, 0.115, 0.336, 0.323, 0.316);
  if (mage) {
    b.tube(
      cloth,
      [
        [0, 0.79, 0, 0.36, 0.53],
        [0, 1.08, 0, 0.418],
        [0, 1.33, -0.05, 0.32],
        [0, 1.5, -0.19, 0.21],
        [0, 1.53, -0.42, 0.106],
        [0, 1.37, -0.6, 0, 1.35],
      ],
      10,
    );
    for (const s of [-1, 1]) {
      b.tube(
        gilt,
        [
          [s * 0.26, 0.85, 0.2, 0.054],
          [s * 0.335, 1.11, 0.22, 0.04],
          [s * 0.19, 1.29, 0.272, 0.036],
          [0, 1.39, 0.24, 0.045],
        ],
        5,
      );
      b.facet(edge, [s * 0.3, 1.13, -0.16], [s * 0.12, 1.51, -0.33], 0.093);
    }
    b.facet(light(gem), [0, 1.24, 0.32], [0, 1.5, 0.19], 0.089);
    weapon.rod(leather, [-0.44, 0.16, 0.22], [-0.57, 1.33, 0.32], 0.052);
    weapon.rod(gilt, [-0.52, 0.91, 0.28], [-0.56, 1.16, 0.31], 0.066, 0.091);
    for (const s of [-1, 1])
      weapon.tube(brass, [
        [-0.56, 1.07, 0.3, 0.05],
        [-0.56 + s * 0.17, 1.28, 0.31, 0.064],
        [-0.58 + s * 0.21, 1.55, 0.32, 0],
      ]);
    weapon.facet(light(gem, 1.32), [-0.56, 1.13, 0.32], [-0.59, 1.73, 0.32], 0.149);
    weapon.facet(light(spark), [-0.57, 1.25, 0.43], [-0.59, 1.61, 0.39], 0.061);
  } else {
    b.column(
      iron,
      0,
      -0.04,
      [
        [0.88, 0.365],
        [1.18, 0.397],
        [1.36, 0.3],
        [1.43, 0.14],
      ],
      10,
    );
    b.column(
      steel,
      0,
      0.02,
      [
        [1.13, 0.42, 0.52],
        [1.23, 0.4],
        [1.36, 0.29],
        [1.428, 0.138],
      ],
      10,
    );
    b.column(
      gilt,
      0,
      0.02,
      [
        [1.115, 0.422],
        [1.177, 0.425],
      ],
      10,
    );
    b.facet(gilt, [0, 0.89, 0.44], [0, 1.38, 0.3], 0.068);
    for (const s of [-1, 1]) {
      b.facet(steel, [s * 0.31, 0.77, 0.22], [s * 0.33, 1.23, 0.17], 0.123);
      if (heavy)
        b.tube(gilt, [
          [s * 0.25, 1.21, 0, 0.135],
          [s * 0.51, 1.4, 0, 0.11],
          [s * 0.61, 1.64, -0.09, 0.06],
          [s * 0.53, 1.85, -0.18, 0],
        ]);
    }
    b.tube(
      cloth,
      [
        [0, 1.35, 0.14, 0.09],
        [0, 1.53, 0.046, 0.15],
        [0, 1.54, -0.21, 0.181],
        [0, 1.35, -0.52, 0.096],
        [0, 1.04, -0.63, 0],
      ],
      7,
      0.83,
    );
    b.facet(edge, [0, 1.49, 0.091], [0, 1.41, -0.52], 0.19, 0.75);
    // Convex kite shield. Layer the enamel, boss and gold rim.
    const x = heavy ? 0.55 : 0.46;
    for (const [w, h, z, paint] of [
      [0.34, 0.47, 0.36, brass],
      [0.277, 0.39, 0.404, cloth],
    ] as const) {
      b.leaf(
        paint,
        [x, 0.69 + h, z],
        [x - w, 0.79, z],
        [x, 0.69 - h, z],
        [x + w, 0.79, z],
        [x, 0.76, z + 0.14],
      );
    }
    b.facet(gilt, [x, 0.41, 0.48], [x, 1.05, 0.5], 0.107, 0.78, 0.59, 4);
    b.oval(light(gem), x, 0.76, 0.612, 0.061, 0.081, 0.055, true);
    weapon.rod(leather, [-0.426, 0.38, 0.21], [-0.53, 0.811, 0.29], 0.064);
    weapon.rod(gilt, [-0.76, 0.678, 0.29], [-0.32, 0.78, 0.29], 0.06, 0.07);
    weapon.oval(gilt, -0.423, 0.375, 0.21, 0.089, 0.088, 0.08, true);
    if (heavy) {
      for (const s of [-1, 1]) {
        const x = -0.665 + 0.349 * s;
        weapon.tube(
          steel,
          [
            [x - 0.102, 0.957, 0.373, 0],
            [x, 1.224, 0.413, 0.182],
            [x - 0.043, 1.532, 0.431, 0.181],
            [x - 0.183, 1.794, 0.45, 0],
          ],
          5,
          0.396,
        );
        weapon.rod(brass, [-0.691, 1.371, 0.43], [x, 1.392, 0.432], 0.123, 0.085);
      }
      weapon.oval(light(gem), -0.689, 1.393, 0.524, 0.09, 0.107, 0.077, true);
    }
    const w = heavy ? 0.215 : 0.139;
    weapon.tube(
      steel,
      [
        [-0.53, 0.74, 0.29, w * 0.7],
        [-0.59, 0.93, 0.34, w],
        [-0.69, 1.36, 0.41, w * 0.86],
        [-0.75, 1.61, 0.46, 0, 1.9],
      ],
      4,
      0.45,
    );
    weapon.rod(trim, [-0.55, 0.75, 0.34], [-0.69, 1.36, 0.46], 0.028, 0.01, 4);
  }
  for (const s of [-1, 1])
    b.facet(
      light(spark, 1.7),
      [s * 0.071, 1.005, 0.426],
      [s * 0.226, 1.061, 0.363],
      0.057,
      0.73,
      0.56,
    );
  root.add(b.mesh(), weapon.mesh('weapon', [-0.46, 0.58, 0.23]));
  if (heavy) root.scale.setScalar(1.48);
  return root;
}

export function minion(team: number, kind: Troop) {
  if (kind === 'herald') return herald(team);
  if (kind === 'siege') return cannon(team);
  return guard(team, kind === 'caster', kind === 'super');
}
