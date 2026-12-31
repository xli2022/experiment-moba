import * as T from 'three';
import { aura } from './aura';
import {
  Sculpt,
  brass,
  gilt,
  iron,
  light,
  liveries,
  metal,
  polar,
  tau,
  type Point3,
} from './sculpt';

const granite = '#304055',
  ashlar = '#788997',
  marble = '#dbd5bb',
  bronze = metal('#936037');

// Cut the long faces into differently coloured kites. The pale spine stays
// bright at every angle while the dark lower facets turn with the crystal.
function crystal(team: number, radius: number, halfHeight: number) {
  const { velvet, edge, gem, spark } = liveries[team];
  const b = new Sculpt();
  const top: Point3 = [0, halfHeight, 0],
    foot: Point3 = [0, -halfHeight, 0];
  const step = tau / 6;
  for (let i = 0; i < 6; i++) {
    const a = i * step;
    const p = polar(a, radius, -halfHeight * 0.16);
    const q = polar(a + step, radius, -halfHeight * 0.16);
    const l = polar(a, radius * 0.81, halfHeight * 0.42);
    const r = polar(a + step, radius * 0.81, halfHeight * 0.42);
    const k = polar(a + step / 2, radius * 0.94, halfHeight * 0.15);
    b.triangle(light(i % 2 ? edge : gem, 0.46), foot, q, p, 0.1, 0.96, 0.47);
    b.triangle(light(i % 2 ? gem : edge, 0.8), p, q, k, 0.67, 0.68, 1.26);
    b.triangle(light(edge, 0.82), p, k, l, 0.36, 1, 1.4);
    b.triangle(light(gem, 0.85), k, q, r, 1, 0.42, 1.25);
    b.triangle(light(i % 3 ? gem : spark, 0.92), l, k, r, 1.2, 0.6, 1.5);
    b.triangle(light(i % 2 ? edge : gem, 0.85), l, r, top, 0.53, 1.35, 2.5);
    b.rod(light(spark, 1.2), l, top, 0.018 * radius, 0.006, 4);
    b.rod(light(gem, 1.1), p, l, 0.02 * radius, 0.012, 4);
    b.rod(velvet, foot, p, 0.015, 0.007, 4);
  }
  const gemMesh = b.mesh('gem');
  const glow = aura(gem, radius * 6.2);
  glow.position.y = -0.23 * halfHeight;
  gemMesh.add(glow);
  return gemMesh;
}

function orrery(team: number, radius: number, core: boolean) {
  const b = new Sculpt();
  const { gem, spark } = liveries[team];
  for (let i = 0; i < 3; i++) {
    const a = (i * tau) / 3,
      w = radius * 0.018;
    b.arc(gilt, radius - w, radius + w, -w, 2 * w, a + 0.12, tau / 3 - 0.24, 16);
    b.facet(
      brass,
      polar(a - 0.16, radius, 0),
      polar(a + 0.16, radius, 0),
      radius * 0.07,
      1,
      0.5,
      4,
    );
    b.facet(light(spark), polar(a, radius * 0.84, 0), polar(a, radius * 1.16, 0), radius * 0.051);
    if (core) {
      b.arc(light(gem, 0.9), radius - 0.15, radius - 0.13, 0, 0.02, a + 0.26, tau / 3 - 0.52, 16);
      b.facet(light(gem), polar(a, 1.08 * radius, -0.26), polar(a, 1.12 * radius, 0.36), 0.125);
    }
  }
  const ring = b.mesh('orbit');
  ring.castShadow = false;
  return ring;
}

// Recessed light well with an engraved lip shared by the three buildings.
function well(b: Sculpt, team: number, radius: number, y: number) {
  const { velvet, gem, spark } = liveries[team];
  b.column(
    velvet,
    0,
    0,
    [
      [y - 0.17, radius],
      [y, radius],
    ],
    24,
  );
  b.arc(brass, radius * 0.85, radius + 0.035, y - 0.12, 0.21);
  b.arc(gilt, radius * 0.94, radius + 0.03, y + 0.085, 0.034);
  b.arc(light(gem, 1.1), radius * 0.73, radius * 0.8, y, 0.04);
  b.arc(light(gem), radius * 0.48, radius * 0.51, y, 0.04);
  b.column(
    light(spark),
    0,
    0,
    [
      [y, radius * 0.32],
      [y + 0.08, radius * 0.28],
    ],
    12,
  );
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    b.facet(
      light(gem),
      polar(a, radius * 0.27, y + 0.04),
      polar(a, radius * 0.71, y + 0.04),
      radius * 0.047,
    );
  }
}

function plinth(b: Sculpt, r: number) {
  b.column(
    granite,
    0,
    0,
    [
      [0, r * 0.94, 0.32],
      [0.1, r],
      [0.22, r],
      [0.33, r * 0.93],
    ],
    16,
  );
  b.column(
    bronze,
    0,
    0,
    [
      [0.27, r * 0.96],
      [0.35, r * 0.965],
      [0.38, r * 0.88],
    ],
    16,
  );
  b.column(
    ashlar,
    0,
    0,
    [
      [0.37, r * 0.9],
      [0.55, r * 0.86],
      [0.61, r * 0.8],
    ],
    16,
  );
  for (let i = 0; i < 16; i++)
    b.arc(
      i % 2 ? marble : '#a7b0ad',
      r * 0.68,
      r * 0.926,
      0.39,
      0.23,
      (i * tau) / 16 + 0.011,
      tau / 16 - 0.022,
      1,
    );
  b.arc(gilt, r * 0.72, r * 0.77, 0.61, 0.05, 0, tau, 16);
}

export function building(team: number, core: boolean, tier = 1) {
  const group = new T.Group(),
    b = new Sculpt();
  const { velvet, cloth, gem, edge, spark } = liveries[team];
  plinth(b, core ? 1.88 : 1.65);
  if (core) {
    // Swept ivory fins form a crown, with the tallest spires at the back.
    b.column(
      iron,
      0,
      0,
      [
        [0.5, 1.49],
        [0.82, 1.23],
        [1.04, 1.19],
        [1.24, 1.34],
      ],
      16,
    );
    well(b, team, 1.34, 1.24);
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8,
        tall = i % 2 === 1;
      const h = tall ? 2.98 : 2.05;
      b.tube(
        granite,
        [
          [...polar(a, 1.4, 0.55), 0.52, 0.4],
          [...polar(a, 1.5, 1.05), 0.43],
          [...polar(a, 1.64, h - 0.56), 0.28],
          [...polar(a, 1.75, h), 0],
        ],
        6,
      );
      b.tube(
        marble,
        [
          [...polar(a, 1.6, 0.75), 0.31, 0.6],
          [...polar(a, 1.72, 1.25), 0.33],
          [...polar(a, 1.83, h - 0.32), 0.18],
          [...polar(a, 1.77, h), 0],
        ],
        6,
      );
      b.facet(brass, polar(a, 1.96, 0.81), polar(a, 1.8, h + 0.21), 0.24, 1, 0.41, 4);
      b.facet(velvet, polar(a, 2.04, 1), polar(a, 2.03, h - 0.1), 0.21, 1, 0.37, 4);
      b.facet(light(gem), polar(a, 2.19, 1.22), polar(a, 2.09, h - 0.25), 0.089, 1, 0.34, 4);
      b.facet(gilt, polar(a, 1.74, h - 0.81), polar(a, 1.61, h + 0.3), 0.25);
      b.facet(light(edge, 1.3), polar(a, 1.72, h - 0.48), polar(a, 1.58, h + 0.56), 0.142);
      for (const s of [-1, 1]) {
        b.rod(gilt, polar(a, 1.66, h - 0.42), polar(a + s * 0.37, 1.42, 1.12), 0.045, 0.082);
      }
    }
    group.scale.setScalar(1.34);
  } else {
    // The four tower ranks share a silhouette. Narrow gilded flutes and
    // extra tines distinguish the inner defenses from the outer towers.
    b.column(
      granite,
      0,
      0,
      [
        [0.5, 1.14],
        [0.88, 1.03],
        [1.16, 0.85],
        [2.72, 0.73],
        [3.02, 1.03],
      ],
      12,
    );
    b.column(
      velvet,
      0,
      0,
      [
        [1.09, 0.92],
        [1.48, 0.84],
        [2.57, 0.84],
      ],
      12,
    );
    for (const [y, r] of [
      [0.75, 1.17],
      [1.01, 1.03],
      [2.53, 0.91],
      [2.81, 1.04],
    ])
      b.column(
        brass,
        0,
        0,
        [
          [y, r - 0.06],
          [y + 0.04, r],
          [y + 0.13, r],
          [y + 0.17, r - 0.08],
        ],
        12,
      );
    b.column(
      marble,
      0,
      0,
      [
        [2.93, 1],
        [3.14, 1.17],
        [3.26, 1.14],
      ],
      12,
    );
    well(b, team, 1.09, 3.28);
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6,
        h = i % 2 && tier >= 3 ? 4.48 : 4.09;
      b.tube(
        ashlar,
        [
          [...polar(a, 1.17, 0.46), 0.36, 0.4],
          [...polar(a, 1.06, 1.21), 0.3],
          [...polar(a, 0.84, 2.27), 0.22],
          [...polar(a, 0.91, 2.91), 0.34],
        ],
        6,
      );
      b.facet(marble, polar(a, 1.43, 0.59), polar(a, 1.03, 2.93), 0.255, 1, 0.23, 5);
      b.facet(brass, polar(a, 1.53, 0.72), polar(a, 1.09, 2.86), 0.165, 1, 0.28, 4);
      b.facet(cloth, polar(a, 1.16, 1.02), polar(a, 1.2, 2.91), 0.255, 1, 0.7, 5);
      b.facet(light(gem), polar(a, 1.38, 1.54), polar(a, 1.29, 2.92), 0.109);
      b.tube(
        gilt,
        [
          [...polar(a, 0.94, 2.67), 0.12],
          [...polar(a, 1.13, 3.17), 0.3],
          [...polar(a, 1.08, 3.46), 0.2],
          [...polar(a, 0.94, h), 0],
        ],
        5,
      );
      b.facet(marble, polar(a, 1.32, 3.04), polar(a, 1.02, h + 0.12), 0.185);
      b.facet(light(spark), polar(a, 1.43, 3.24), polar(a, 1.17, h - 0.18), 0.069);
      const mid = a + tau / 12;
      b.facet(light(gem, 0.65), polar(mid, 0.84, 1.12), polar(mid, 0.82, 2.53), 0.09);
      if (tier >= 2) b.facet(gilt, polar(mid, 1.18, 2.91), polar(mid, 1.13, 3.67), 0.14);
    }
    if (tier === 4) group.scale.setScalar(0.86);
  }
  const gemMesh = crystal(team, core ? 1.03 : 0.63, core ? 1.87 : 1.05);
  const ring = orrery(team, core ? 1.49 : 0.94, core);
  gemMesh.position.y = ring.position.y = core ? 3.77 : 4.52;
  group.add(b.mesh(), gemMesh, ring);
  return group;
}

export function inhibitor(team: number) {
  const group = new T.Group(),
    b = new Sculpt();
  const { gem, cloth, edge } = liveries[team];
  plinth(b, 1.51);
  well(b, team, 0.93, 0.73);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    const h = i % 2 === 0 ? 1.44 : 2.14;
    b.tube(
      iron,
      [
        [...polar(a, 1.1, 0.47), 0.4, 0.43],
        [...polar(a, 1.29, 0.92), 0.31],
        [...polar(a, 1.4, h), 0],
      ],
      5,
    );
    b.facet(brass, polar(a, 1.42, 0.49), polar(a, 1.45, h + 0.13), 0.23, 1, 0.38);
    b.facet(cloth, polar(a, 1.54, 0.64), polar(a, 1.51, h), 0.185);
    b.facet(light(gem), polar(a, 1.46, 0.88), polar(a, 1.44, h + 0.24), 0.14);
    b.facet(light(edge), polar(a, 1.06, 0.66), polar(a, 1.13, h + 0.07), 0.16);
  }
  const cut = crystal(team, 0.73, 1.24);
  const ring = orrery(team, 1.05, false);
  cut.position.y = ring.position.y = 2.12;
  group.add(b.mesh(), cut, ring);
  return group;
}
