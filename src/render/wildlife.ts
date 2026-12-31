import * as T from 'three';
import type { DrakeElement, MonsterKind } from '../game/jungle';
import { Sculpt, light, type Point3, type Paint } from './sculpt';
import { drake, herald, serpent } from './epics';

const ink = '#17142a',
  bone = '#fff0b8',
  amber = light('#ffbe37'),
  frost = light('#5beaff');
const sides = [-1, 1];

function creature(body: Sculpt, size = 1) {
  const root = new T.Group();
  root.add(body.mesh());
  root.scale.setScalar(size);
  return root;
}

function stride(part: Sculpt, s: number, pivot: Point3) {
  return part.mesh(s === -1 ? 'left' : 'right', pivot);
}

function eye(b: Sculpt, x: number, y: number, z: number, r: number, color: Paint) {
  b.oval(ink, x, y, z, r * 1.3, r * 1.36, r);
  b.oval(color, x, y + r * 0.25, z + 0.36 * r, r, r, r * 0.87);
  b.oval(ink, x, y + 0.55 * r, z + 0.93 * r, r * 0.32, r * 0.5, r * 0.22);
  b.oval(light('#fff6dd'), x - r * 0.28, y + r * 0.88, z + r, r * 0.2, r * 0.2, r * 0.12, true);
}

function toad() {
  const b = new Sculpt(),
    skin = '#308573',
    chin = '#ddc06f',
    bumps = '#9953bc';
  b.oval(skin, 0, 0.82, -0.19, 1.08, 0.86, 1.11);
  b.oval(chin, 0, 0.58, 0.39, 0.91, 0.5, 0.78);
  b.oval(ink, 0, 0.82, 0.61, 0.947, 0.19, 0.66);
  b.oval(skin, 0, 1.08, 0.48, 1.02, 0.45, 0.84);
  for (const s of sides) {
    b.oval('#276358', s * 0.91, 0.53, -0.52, 0.42, 0.53, 0.68);
    b.oval(skin, s * 0.77, 0.38, -0.2, 0.4, 0.39, 0.59);
    b.oval(skin, s * 0.574, 1.37, 0.67, 0.409, 0.496, 0.4);
    eye(b, s * 0.564, 1.52, 0.865, 0.247, amber);
    b.oval('#144244', s * 0.145, 1.275, 1.176, 0.071, 0.062, 0.082, true);
    b.rod(bone, [s * 0.56, 0.76, 1.099], [s * 0.55, 1.08, 1.12], 0.057, 0);
    b.rod(skin, [s * 0.8, 0.82, 0.35], [s * 0.88, 0.18, 0.76], 0.22, 0.146);
    for (const k of [-1, 0, 1]) {
      const x = s * (0.87 + k * 0.167);
      b.rod('#6ac57d', [s * 0.87, 0.165, 0.73], [x, 0.085, 1.09], 0.074, 0.044, 5);
      b.oval(chin, x, 0.08, 1.09, 0.076, 0.051, 0.091, true);
    }
    for (const [x, y, z, r] of [
      [0.43, 1.51, -0.34, 0.21],
      [0.24, 1.42, -0.78, 0.15],
      [0.765, 1.29, -0.59, 0.17],
      [0.89, 1.13, 0, 0.105],
      [0.65, 1.43, 0, 0.145],
    ]) {
      b.oval('#48305d', x * s, y, z, r * 1.27, r * 0.84, r * 1.26);
      b.oval(bumps, x * s, y + r * 0.38, z, r, r * 0.82, r);
      b.oval(light('#ff97f5', 0.68), x * s, y + r * 1.12, z, r * 0.42, r * 0.16, r * 0.43, true);
    }
  }
  b.oval(bumps, 0, 1.62, -0.28, 0.24, 0.16, 0.29);
  return creature(b);
}

function wolf(large: boolean) {
  const b = new Sculpt(),
    tail = new Sculpt(),
    fur = large ? '#45496a' : '#71688a',
    mane = large ? '#8784c4' : '#aba2cf',
    chin = '#e4d7c1';
  b.tube(
    fur,
    [
      [0, 0.76, -0.91, 0.17],
      [0, 0.72, -0.47, 0.42],
      [0, 0.75, 0.04, 0.33],
      [0, 0.85, 0.49, 0.45],
      [0, 1.13, 0.82, 0.3],
    ],
    9,
    1.12,
  );
  for (const s of sides) {
    for (let i = 0; i < 4; i++)
      b.facet(
        i % 2 ? mane : fur,
        [s * 0.09, 0.73, 0.68],
        [s * (0.64 - i * 0.115), 1.02 + i * 0.135, 0.09 - i * 0.12],
        0.26,
        0.76,
      );
    b.facet(mane, [s * 0.09, 0.77, 0.98], [s * 0.55, 1.18, 0.69], 0.19);
    b.facet(fur, [s * 0.147, 1, 0.81], [s * 0.326, 1.72, 0.59], 0.183, 0.76);
    b.facet('#d78d98', [s * 0.187, 1.31, 0.919], [s * 0.315, 1.66, 0.656], 0.078, 0.74);
  }
  b.oval(fur, 0, 1.139, 0.91, 0.368, 0.34, 0.38);
  b.tube(
    chin,
    [
      [0, 0.98, 1.02, 0.27],
      [0, 0.917, 1.34, 0.162],
      [0, 0.96, 1.49, 0.077],
    ],
    8,
    0.59,
  );
  b.rod(fur, [0, 1.18, 1.1], [0, 1.07, 1.494], 0.208, 0.112);
  b.oval(ink, 0, 1.084, 1.495, 0.127, 0.105, 0.085, true);
  for (const s of sides) {
    b.facet(frost, [s * 0.12, 1.21, 1.29], [s * 0.34, 1.24, 1.04], 0.069);
    b.facet(mane, [s * 0.101, 1.26, 1.259], [s * 0.36, 1.35, 0.97], 0.087);
    b.rod(bone, [s * 0.149, 1.034, 1.323], [s * 0.144, 0.87, 1.349], 0.034, 0, 5);
  }
  tail.tube(fur, [
    [0, 0.821, -0.61, 0.139],
    [0.14, 0.85, -1.03, 0.196],
    [0.295, 1, -1.34, 0.205],
    [0.285, 1.16, -1.65, 0],
  ]);
  tail.facet(mane, [0.2, 0.86, -1.1], [0.18, 1.32, -1.81], 0.171, 1, 0.36);
  const root = creature(b, large ? 1.02 : 0.64);
  root.add(tail.mesh('tail', [0, 0.82, -0.62]));
  for (const s of sides) {
    const legs = new Sculpt();
    for (const end of sides) {
      const x = 0.254 * s * end,
        z = 0.496 * end;
      legs.tube(
        fur,
        [
          [x, 0.77, z, 0.192],
          [x, 0.49, z + 0.082, 0.146],
          [x, 0.28, z - 0.064, 0.087],
          [x, 0.09, z, 0.082],
        ],
        6,
      );
      legs.oval(chin, x, 0.106, z + 0.081, 0.113, 0.108, 0.177, true);
    }
    root.add(stride(legs, s, [0, 0.61, 0]));
  }
  return root;
}

function raptor(large: boolean) {
  const b = new Sculpt(),
    plume = large ? '#bb244b' : '#d75b37',
    wing = '#683051',
    gold = '#ffae3f';
  b.oval(plume, 0, 0.77, -0.06, 0.49, 0.51, 0.62);
  b.oval('#ec833b', 0, 0.84, 0.265, 0.359, 0.38, 0.35);
  b.oval(plume, 0, 1.18, 0.345, 0.421, 0.403, 0.424);
  b.tube(
    gold,
    [
      [0, 1.09, 0.59, 0.193],
      [0, 1.084, 0.89, 0.142],
      [0, 0.898, 1.025, 0],
    ],
    6,
  );
  b.facet('#ffcb60', [0, 1.27, 0.45], [0, 1.79, -0.29], 0.19, 0.79);
  for (const s of sides) {
    b.facet(wing, [s * 0.087, 1.21, 0.67], [s * 0.446, 1.3, 0.31], 0.138);
    b.oval(amber, s * 0.222, 1.263, 0.675, 0.083, 0.082, 0.08);
    b.facet(plume, [s * 0.041, 1.31, 0.32], [s * 0.298, 1.68, -0.294], 0.166);
    b.facet(wing, [0, 0.64, -0.186], [s * 0.244, 1.06, -1.18], 0.181, 0.57);
    b.rod('#693645', [s * 0.171, 0.49, 0], [s * 0.171, 0.12, 0.036], 0.096, 0.069);
    for (const j of sides)
      b.rod(gold, [s * 0.17, 0.1, 0], [s * 0.17 + j * 0.123, 0.076, 0.33], 0.066, 0, 5);
  }
  const root = creature(b, large ? 1.01 : 0.61);
  for (const s of sides) {
    const feathers = new Sculpt();
    for (let j = 0; j < 5; j++)
      feathers.facet(
        j % 2 ? wing : plume,
        [s * 0.29, 0.89, 0.28],
        [s * (0.6 + j * 0.066), 0.91 + j * 0.046, -0.94 + j * 0.24],
        0.152,
        0.53,
      );
    feathers.facet(gold, [s * 0.334, 0.84, 0.395], [s * 0.72, 1.066, -0.24], 0.147, 0.62);
    root.add(feathers.mesh(s < 0 ? 'wingL' : 'wingR', [s * 0.32, 0.916, 0.074]));
  }
  return root;
}

function sentinel(tree: boolean) {
  const b = new Sculpt(),
    dark = tree ? '#472135' : '#203553',
    hide = tree ? '#843831' : '#47629a',
    armor = tree ? '#c64b2c' : '#658ab4',
    crest = tree ? '#ee5833' : '#4fb4e5',
    rune = tree ? light('#ff8b20') : frost,
    hot = light(tree ? '#ffea71' : '#bcffff');
  b.oval(dark, 0, 1.23, 0, 0.88, 1.09, 0.71, true);
  b.oval(hide, 0, 1.68, -0.031, 1, 0.896, 0.815, true);
  b.oval(dark, 0, 2.12, 0.383, 0.585, 0.574, 0.531, true);
  b.facet(rune, [0, 0.81, 0.61], [0, 1.97, 0.84], 0.313, 0.74);
  b.facet(hot, [0, 1.22, 0.857], [0, 1.8, 0.98], 0.142);
  for (const s of sides) {
    for (let j = 0; j < 3; j++)
      b.facet(
        j % 2 ? hide : armor,
        [s * 0.219, 0.91 + j * 0.31, 0.604],
        [s * 0.93, 1.57 + j * 0.29, 0.24],
        0.226,
        1,
        0.54,
      );
    b.facet(rune, [s * 0.055, 2.13, 0.929], [s * 0.449, 2.262, 0.643], 0.121);
    b.facet(hot, [s * 0.033, 2.173, 0.963], [s * 0.404, 2.273, 0.891], 0.067);
    b.facet(armor, [s * 0.02, 2.254, 0.873], [s * 0.64, 2.525, 0.458], 0.221);
    b.facet(hide, [s * 0.084, 1.69, 0.875], [s * 0.487, 2.124, 0.604], 0.131);
    if (tree) {
      b.tube(dark, [
        [s * 0.44, 1.47, -0.31, 0.327],
        [s * 0.64, 2.53, -0.38, 0.226],
        [s * 1.04, 2.97, -0.441, 0.131],
        [s * 1.135, 3.54, -0.352, 0],
      ]);
      b.tube(armor, [
        [s * 0.69, 2.67, -0.39, 0.167],
        [s * 0.64, 3.07, -0.42, 0.102],
        [s * 0.793, 3.535, -0.29, 0],
      ]);
      for (let i = 0; i < 4; i++)
        b.facet(
          i % 2 ? crest : armor,
          [s * 0.1, 1.894, -0.24],
          [s * (0.14 + i * 0.18), 3.12 - i * 0.1, -0.68],
          0.286,
          0.67,
        );
    } else {
      b.facet(crest, [s * 0.217, 1.84, -0.31], [s * 0.415, 3.39, -0.3], 0.343);
      b.facet(rune, [s * 0.44, 2.087, -0.21], [s * 0.937, 3.141, -0.53], 0.176);
    }
    b.oval(armor, s * 1.02, 1.864, -0.029, 0.632, 0.666, 0.704, true);
    for (let j = 0; j < 3; j++)
      b.facet(
        j % 2 ? rune : crest,
        [s * 1.04, 1.91, 0],
        [s * (1.17 + 0.26 * j), 2.861 - j * 0.148, 0.051 - j * 0.162],
        0.206,
      );
  }
  b.facet(rune, [0, 2.342, 0.8], [0, 3.21, 0.011], 0.214);
  const root = creature(b);
  for (const s of sides) {
    const part = new Sculpt(),
      x = s * 1.216;
    part.oval(dark, x, 1.345, 0.131, 0.425, 0.61, 0.489, true);
    part.oval(armor, x, 0.859, 0.377, 0.557, 0.639, 0.588, true);
    part.facet(rune, [s * 1.53, 0.73, 0.724], [s * 1.118, 1.61, 0.47], 0.081);
    part.facet(rune, [s * 1.433, 0.76, 0.881], [s * 0.952, 1.282, 0.704], 0.073);
    b.facet(rune, [s * 0.84, 2.202, 0.482], [s * 1.446, 2.189, 0.352], 0.088);
    for (let j = -1; j <= 1; j++) {
      part.oval(hide, x + j * 0.209, 0.538, 0.65, 0.196, 0.266, 0.31, true);
      part.facet(
        tree ? bone : crest,
        [x + j * 0.21, 0.532, 0.828],
        [x + j * 0.23, 0.224, 0.943],
        0.112,
      );
    }
    part.rod(dark, [s * 0.414, 0.96, -0.04], [s * 0.433, 0.234, 0], 0.384, 0.265);
    part.oval(hide, s * 0.45, 0.325, 0.086, 0.405, 0.362, 0.536, true);
    root.add(stride(part, s, [x, 1.57, 0]));
  }
  return root;
}

function boulder(scale: number) {
  const b = new Sculpt(),
    rock = '#777283',
    gold = '#e7913c';
  b.oval('#3e364c', 0, 0.697, 0, 0.84, 0.686, 0.73, true);
  b.oval(rock, 0, 1.03, -0.146, 0.861, 0.67, 0.746, true);
  b.oval('#689543', 0, 1.348, -0.164, 0.675, 0.302, 0.65, true);
  for (const s of sides) {
    b.oval(rock, s * 0.721, 0.47, 0.055, 0.404, 0.526, 0.49, true);
    b.facet(amber, [s * 0.067, 0.817, 0.669], [s * 0.504, 0.95, 0.52], 0.112);
    b.facet('#aba387', [s * 0.005, 0.953, 0.681], [s * 0.735, 1.255, 0.256], 0.23);
    b.oval('#544958', s * 0.323, 0.199, 0.29, 0.309, 0.223, 0.306, true);
    b.facet(gold, [s * 0.239, 1.204, -0.063], [s * 0.534, 1.804, -0.214], 0.213);
    b.facet(amber, [s * 0.452, 1.484, -0.12], [s * 0.777, 1.606, 0.017], 0.094);
  }
  b.facet(amber, [0, 1.16, 0.06], [0.123, 1.982, -0.069], 0.236);
  return creature(b, scale);
}

function crab() {
  const b = new Sculpt(),
    armor = '#1ba499',
    shell = '#15636d',
    pearl = light('#7df9c6', 0.54);
  b.oval(shell, 0, 0.471, 0, 0.81, 0.446, 0.933);
  for (const s of sides) {
    for (let i = 0; i < 3; i++) {
      const z = 0.26 - i * 0.391;
      b.tube(
        shell,
        [
          [s * 0.449, 0.34, z, 0.117],
          [s * 0.99, 0.478, z - 0.22, 0.094],
          [s * 1.184, 0.012, z - 0.4, 0],
        ],
        5,
      );
      b.facet(armor, [s * 0.04, 0.788, z + 0.161], [s * 0.826, 0.543, z - 0.206], 0.291, 0.62);
    }
    eye(b, s * 0.236, 0.604, 0.711, 0.118, amber);
    b.rod(shell, [s * 0.626, 0.311, 0.36], [s * 0.892, 0.382, 0.735], 0.14);
    b.oval(armor, s * 0.805, 0.48, 0.892, 0.259, 0.22, 0.281);
    for (const j of sides)
      b.facet(pearl, [s * 0.827, 0.419, 0.804], [s * 0.64 + j * 0.108, 0.593, 1.329], 0.14);
  }
  b.facet(pearl, [0, 0.742, 0.571], [0, 0.871, -0.96], 0.301, 0.62);
  return creature(b, 0.88);
}

export function monster(kind: MonsterKind, element: DrakeElement | '' = '') {
  switch (kind) {
    case 'red':
    case 'blue':
      return sentinel(kind === 'red');
    case 'wolf':
    case 'wolfLarge':
      return wolf(kind === 'wolfLarge');
    case 'raptor':
    case 'raptorLarge':
      return raptor(kind === 'raptorLarge');
    case 'krugLarge':
      return boulder(1);
    case 'krugMed':
      return boulder(0.71);
    case 'krugMini':
      return boulder(0.47);
    case 'gromp':
      return toad();
    case 'scuttle':
      return crab();
    case 'herald':
      return herald();
    case 'baron':
      return serpent();
    case 'drake':
    case 'elder':
      return drake(kind === 'elder', element || 'cloud');
  }
}
