import * as T from 'three';
import type { DrakeElement } from '../game/jungle';
import { Sculpt, light, liveries, type Point3 } from './sculpt';

const ivory = '#f3dba5',
  abyss = '#191530',
  sides = [-1, 1];

// The summoned beetle carries the summoning side's enamel on its wing cases.
export function herald(team?: number) {
  const root = new T.Group(),
    b = new Sculpt();
  const shell = team === undefined ? '#663da3' : liveries[team].cloth,
    rim = team === undefined ? '#b679e0' : liveries[team].edge,
    eye = light(team === undefined ? '#ff53cf' : liveries[team].gem);
  b.oval(abyss, 0, 1, 0, 1.32, 0.91, 1.469);
  b.oval(shell, 0, 1.179, 0.966, 0.813, 0.706, 0.82);
  b.oval(abyss, 0, 1.332, 1.301, 0.614, 0.442, 0.502);
  for (const s of sides) {
    const legs = new Sculpt();
    for (let i = 0; i < 3; i++) {
      const z = 0.61 - i * 0.743;
      legs.tube(abyss, [
        [s * 0.8, 1.11, z, 0.241],
        [s * 1.351, 0.86, z - 0.136, 0.226],
        [s * 1.549, 0.03, z + 0.098, 0.044],
      ]);
      legs.facet(shell, [s * 0.816, 1.191, z], [s * 1.519, 0.373, z - 0.043], 0.325);
      legs.facet(rim, [s * 0.897, 1.28, z], [s * 1.421, 0.791, z], 0.149);
    }
    root.add(legs.mesh(s < 0 ? 'left' : 'right', [s, 1, 0]));
    b.oval(shell, s * 0.503, 1.514, -0.31, 0.814, 0.776, 1.353);
    for (let i = 0; i < 3; i++) {
      const z = 0.56 - i * 0.659;
      b.facet(rim, [s * 0.193, 2.104, z], [s * 1.3, 1.79, z - 0.39], 0.221, 0.69);
      b.facet(shell, [s * 0.581, 1.713, z], [s * 1.49, 2.105 - i * 0.202, z - 0.45], 0.223);
    }
    b.facet(eye, [s * 0.133, 1.361, 1.796], [s * 0.602, 1.548, 1.51], 0.121);
    b.tube(ivory, [
      [s * 0.67, 0.85, 0.927, 0.228],
      [s * 0.763, 0.806, 1.602, 0.221],
      [s * 0.644, 1.034, 2.058, 0.117],
      [s * 0.394, 1.388, 2.172, 0],
    ]);
    b.tube(shell, [
      [s * 0.544, 1.086, 0.92, 0.287],
      [s * 0.933, 1.706, 1.297, 0.249],
      [s * 1.151, 2.197, 1.256, 0.162],
      [s * 1.13, 2.604, 1.476, 0],
    ]);
  }
  b.tube(abyss, [
    [0, 1.22, 1.01, 0.33],
    [0, 1.95, 1.68, 0.249],
    [0, 2.4, 1.799, 0.143],
    [0, 2.86, 1.589, 0],
  ]);
  b.facet(rim, [0, 1.74, 1.837], [0, 2.865, 1.591], 0.127);
  b.oval(abyss, 0, 2.136, -0.238, 0.489, 0.288, 0.717);
  b.oval(eye, 0, 2.295, -0.238, 0.357, 0.229, 0.549);
  b.oval(abyss, 0, 2.451, -0.238, 0.092, 0.119, 0.432);
  root.add(b.mesh());
  if (team !== undefined) root.scale.setScalar(0.85);
  return root;
}

export function serpent() {
  const root = new T.Group(),
    b = new Sculpt(),
    jaw = new Sculpt();
  const body = '#51317f',
    crest = '#9f51d6',
    fin = '#6732a1',
    acid = light('#75ff9d');
  // A heavy coil supports the raised hood. Offset the neck to give it an
  // S-curve even from the steep overhead camera.
  b.tube(
    body,
    [
      [1.62, 0.34, 1.14, 0.05],
      [1.86, 0.497, 0.083, 0.36],
      [1.013, 0.611, -1.12, 0.534],
      [-0.487, 0.66, -1.164, 0.65],
      [-1.371, 0.63, -0.016, 0.716],
      [-0.811, 0.898, 1.031, 0.663],
      [0.344, 1.41, 0.54, 0.904],
      [0.224, 2.627, -0.321, 0.793],
      [-0.092, 3.871, 0.137, 0.87],
      [0, 4.226, 0.74, 0.81],
    ],
    10,
  );
  for (let i = 0; i < 5; i++) {
    const y = 1.485 + i * 0.471,
      x = 0.318 - i * 0.076,
      z = 0.59 + 0.17 * (i - 2) ** 2;
    b.facet(
      '#b980bf',
      [x - 0.727, y + 0.134, z - 0.3],
      [x + 0.701, y + 0.134, z - 0.3],
      0.349,
      0.816,
    );
    b.oval(acid, x, y + 0.159, z + 0.015, 0.121, 0.152, 0.092, true);
  }
  for (const [x, y, z] of [
    [-1.34, 0.984, 0.47],
    [-1.29, 0.904, -0.038],
    [-0.91, 0.898, -0.67],
    [1.81, 0.57, 0.039],
    [1.619, 0.755, -0.49],
    [1.245, 0.764, -0.951],
  ]) {
    b.facet(crest, [x * 0.78, y - 0.28, z], [x * 1.39, y + 0.64, z - 0.031], 0.301);
    b.facet(acid, [x * 1.09, y + 0.141, z], [x * 1.435, y + 0.658, z], 0.073);
  }
  b.oval(body, 0, 4.291, 0.717, 0.981, 0.895, 1.04);
  b.oval(fin, 0, 4.151, 1.485, 0.728, 0.406, 0.813);
  jaw.oval(crest, 0, 3.699, 1.451, 0.69, 0.234, 0.894);
  jaw.oval(abyss, 0, 3.838, 1.45, 0.611, 0.146, 0.856);
  jaw.tube(
    acid,
    [
      [0, 3.852, 1.828, 0.137],
      [0.04, 3.815, 2.349, 0.134],
      [-0.15, 3.526, 2.726, 0],
    ],
    6,
    0.42,
  );
  for (const s of sides) {
    for (let i = 0; i < 5; i++) {
      const x = 1.18 + Math.sin(i * 0.66) * 0.84,
        y = 2.07 + i * 0.57;
      b.facet(i % 2 ? crest : fin, [0, 1.681 + i * 0.454, -0.023], [s * x, y, -1.056], 0.612, 0.64);
      b.facet(crest, [s * 0.451, y - 0.373, 0.202], [s * (x + 0.412), y + 0.399, -0.958], 0.226);
      b.facet(acid, [s * x * 0.504, y - 0.148, -0.152], [s * x * 0.965, y + 0.213, -0.677], 0.074);
    }
    b.tube(crest, [
      [s * 0.45, 4.54, 0.57, 0.311],
      [s * 1.03, 4.956, 0.32, 0.229],
      [s * 1.405, 5.33, -0.178, 0.168],
      [s * 1.33, 5.88, -0.533, 0],
    ]);
    b.facet(ivory, [s * 1.328, 5.233, -0.118], [s * 1.316, 6.079, -0.54], 0.147, 1, 0.266);
    b.facet(crest, [s * 0.134, 4.518, 1.692], [s * 1.184, 4.849, 0.745], 0.256);
    b.facet(acid, [s * 0.181, 4.42, 1.844], [s * 0.93, 4.604, 1.06], 0.136);
    for (let i = 0; i < 3; i++) {
      b.rod(
        ivory,
        [s * (0.344 + i * 0.111), 4.106, 2.088 - i * 0.221],
        [s * (0.378 + i * 0.124), 3.478 + i * 0.123, 2.277 - i * 0.222],
        0.117,
        0,
      );
      jaw.rod(
        ivory,
        [s * (0.242 + i * 0.145), 3.737, 2.195 - i * 0.188],
        [s * (0.292 + i * 0.15), 4.117, 2.303 - i * 0.198],
        0.077,
        0,
      );
    }
    b.tube(crest, [
      [s * 0.599, 4.171, 1.34, 0.103],
      [s * 1.25, 4.04, 1.79, 0.093],
      [s * 1.747, 3.388, 1.91, 0.064],
      [s * 1.354, 3.061, 2.423, 0],
    ]);
  }
  b.facet(abyss, [0, 4.693, 1.588], [0, 5.338, 0.141], 0.361);
  b.facet(acid, [0, 4.829, 1.67], [0, 5.481, 0.183], 0.23);
  b.facet(abyss, [0, 5.066, 1.365], [0, 5.472, 0.485], 0.118);
  for (const s of sides) {
    b.tube(crest, [
      [s * 0.18, 4.828, 1.481, 0.103],
      [s * 0.491, 5.033, 0.842, 0.159],
      [s * 0.364, 5.37, -0.183, 0],
    ]);
    b.oval(abyss, s * 0.29, 4.431, 1.935, 0.088, 0.053, 0.149);
    b.facet(acid, [s * 0.361, 4.274, 2.027], [s * 0.59, 4.427, 1.607], 0.045);
  }
  root.add(b.mesh(), jaw.mesh('jaw', [0, 3.868, 0.897]));
  return root;
}

const scales = {
  infernal: ['#b8392e', '#761d36', '#ff7540', '#ffcb4d'],
  mountain: ['#996039', '#51304b', '#d7955b', '#ffe783'],
  ocean: ['#117d93', '#263b7d', '#4ec4ae', '#65ffff'],
  cloud: ['#96c3d0', '#536693', '#dae8f1', '#f6feff'],
  elder: ['#453867', '#211836', '#9a78bf', '#ffe476'],
};

export function drake(elder: boolean, element: DrakeElement) {
  const breed = elder ? 'elder' : element;
  const [skin, shadow, web, flame] = scales[breed],
    fire = light(flame);
  const horn = elder ? light('#ffdc82', 0.48) : ivory;
  const root = new T.Group(),
    b = new Sculpt(),
    tail = new Sculpt(),
    jaw = new Sculpt();
  b.tube(
    skin,
    [
      [0, 1.07, -1.46, 0.351],
      [0, 1.248, -0.781, 0.678],
      [0, 1.387, 0.023, 0.871],
      [0, 1.723, 0.694, 0.69],
      [0, 2.29, 0.954, 0.452],
      [0, 2.507, 1.497, 0.503],
    ],
    10,
  );
  for (let i = 0; i < 5; i++) {
    const z = 0.717 - i * 0.464,
      y = 2.24 - i * 0.147;
    b.facet(shadow, [0, y - 0.546, z], [0, y + 0.482, z - 0.272], 0.212);
    b.facet(fire, [0, y + 0.038, z - 0.103], [0, y + 0.561, z - 0.268], 0.097);
  }
  tail.tube(skin, [
    [0, 1.16, -0.921, 0.524],
    [0.172, 0.908, -1.601, 0.354],
    [0.586, 0.617, -2.266, 0.243],
    [0.38, 0.432, -2.984, 0.162],
    [-0.24, 0.45, -3.246, 0.089],
    [-0.977, 0.653, -3.28, 0],
  ]);
  tail.facet(fire, [-0.289, 0.495, -3.23], [-1.308, 0.731, -3.184], 0.221, 0.65);
  b.oval(skin, 0, 2.461, 1.545, 0.629, 0.564, 0.734);
  b.tube(
    skin,
    [
      [0, 2.413, 1.652, 0.539],
      [0, 2.319, 2.291, 0.347],
      [0, 2.291, 2.571, 0.281],
    ],
    8,
    0.68,
  );
  jaw.oval(abyss, 0, 2.102, 2.044, 0.379, 0.156, 0.606);
  jaw.oval(web, 0, 2.033, 2.013, 0.402, 0.135, 0.629);
  b.facet(fire, [0, 2.669, 2.033], [0, 3.274, 1.25], 0.151);
  for (const s of sides) {
    b.facet(shadow, [s * 0.126, 2.646, 2.065], [s * 0.824, 2.882, 1.183], 0.188);
    b.facet(fire, [s * 0.2, 2.56, 2.154], [s * 0.625, 2.629, 1.652], 0.097);
    b.oval(abyss, s * 0.132, 2.463, 2.517, 0.069, 0.046, 0.092, true);
    for (let i = 0; i < 3; i++)
      b.rod(
        ivory,
        [s * (0.253 + i * 0.076), 2.244, 2.466 - i * 0.248],
        [s * (0.273 + i * 0.078), 1.943, 2.511 - i * 0.24],
        0.067,
        0,
        5,
      );
    b.tube(horn, [
      [s * 0.334, 2.714, 1.48, 0.209],
      [s * 0.591, 3.031, 1.187, 0.153],
      [s * 0.723, 3.283, 0.594, 0.104],
      [s * 0.622, 3.533, 0.33, 0],
    ]);
    for (let i = 0; i < 3; i++)
      b.facet(
        i % 2 ? web : skin,
        [s * 0.359, 2.344, 1.421],
        [s * (1.051 - i * 0.08), 2.27 + i * 0.24, 0.992],
        0.173,
      );
    // Scutes run down the back into a fin or ridge along the tail.
    for (let i = 0; i < 4; i++) {
      const z = 0.576 - i * 0.391,
        y = 2.293 - i * 0.122;
      b.facet(
        i % 2 ? shadow : skin,
        [s * 0.032, y, z],
        [s * (0.71 - i * 0.036), y - 0.382, z - 0.269],
        0.186,
        0.64,
      );
      b.rod(
        web,
        [s * 0.083, y + 0.056, z],
        [s * (0.527 - i * 0.027), y - 0.143, z - 0.19],
        0.049,
        0.023,
        4,
      );
    }
    if (breed === 'ocean') {
      b.facet(fire, [s * 0.121, 2.411, 1.44], [s * 1.123, 2.931, 0.371], 0.159, 0.57);
      tail.facet(web, [-0.085, 0.451, -3.23], [-1.049, 0.782, -3.247 + s * 0.614], 0.229, 0.48);
    } else if (breed === 'mountain') {
      for (let i = 0; i < 3; i++)
        b.facet(
          web,
          [s * 0.181, 1.553, 0.586 - i * 0.466],
          [s * 0.692, 2.591 - i * 0.177, 0.157 - i * 0.466],
          0.296,
        );
    } else if (elder) {
      b.tube(horn, [
        [s * 0.431, 2.479, 1.15, 0.12],
        [s * 0.971, 2.874, 0.817, 0.156],
        [s * 1.312, 3.281, 0.163, 0.082],
        [s * 1.149, 3.62, -0.31, 0],
      ]);
    }
    const legs = new Sculpt();
    for (const end of sides) {
      const x = s * end * 0.562,
        z = end * 0.821;
      legs.tube(skin, [
        [x, 1.32, z * 0.75, 0.304],
        [x * 1.56, 0.768, z * 0.712, 0.264],
        [x * 1.47, 0.221, z, 0.15],
      ]);
      legs.oval(shadow, x * 1.47, 0.166, z + 0.111, 0.255, 0.17, 0.291);
      for (let k = -1; k <= 1; k++)
        legs.rod(
          ivory,
          [x * 1.47 + k * 0.111, 0.183, z + 0.219],
          [x * 1.47 + k * 0.159, 0.074, z + 0.532],
          0.073,
          0,
          5,
        );
    }
    root.add(legs.mesh(s < 0 ? 'left' : 'right', [0, 1.077, 0]));
    // Each pleat sags between two wing fingers, with a raised leading edge.
    const wing = new Sculpt();
    const shoulder: Point3 = [s * 0.458, 1.92, 0.361],
      wrist: Point3 = [s * 2.163, 3.089, 0.741];
    const fingers: Point3[] = [
      [s * 3.965, 2.21, 0.18],
      [s * 3.693, 1.922, -1.141],
      [s * 2.873, 1.819, -2.08],
      [s * 1.56, 1.426, -2.236],
      [s * 0.407, 1.393, -0.961],
      shoulder,
    ];
    for (let i = 0; i < fingers.length - 1; i++) {
      const l = fingers[i],
        r = fingers[i + 1];
      const mid: Point3 = [
        (l[0] + r[0]) * 0.367 + wrist[0] * 0.266,
        (l[1] + r[1]) * 0.51 + 0.116,
        (l[2] + r[2]) * 0.367 + wrist[2] * 0.266,
      ];
      const left = s === 1 ? l : r,
        right = s === 1 ? r : l;
      wing.triangle(web, wrist, left, mid, 0.31, 1.41, 0.856);
      wing.triangle(web, wrist, mid, right, 0.362, 0.858, 1.01);
      wing.triangle(shadow, wrist, right, mid);
      wing.triangle(shadow, wrist, mid, left);
      wing.rod(shadow, wrist, l, 0.097, 0.042);
      wing.rod(elder ? fire : skin, left, mid, 0.053, 0.031, 5);
      wing.rod(elder ? fire : skin, right, mid, 0.053, 0.031, 5);
      wing.facet(
        fire,
        [l[0] * 0.9 + wrist[0] * 0.1, l[1] + 0.114, l[2] * 0.9 + wrist[2] * 0.1],
        [l[0] * 1.031, l[1] - 0.11, l[2] * 1.056],
        0.056,
      );
    }
    wing.tube(skin, [
      [...shoulder, 0.238],
      [s * 1.315, 2.659, 0.159, 0.157],
      [...wrist, 0.204],
      [s * 3.289, 2.67, 0.645, 0.113],
      [...fingers[0], 0.037],
    ]);
    wing.facet(ivory, wrist, [s * 2.301, 3.612, 0.907], 0.104);
    wing.facet(fire, [s * 1.114, 2.591, 0.211], [s * 2.208, 3.271, 0.811], 0.153, 0.69);
    if (breed === 'cloud') {
      for (let i = 0; i < 7; i++) {
        const x = 1.284 + 0.361 * i,
          f = Math.sin(0.415 * i);
        wing.facet(
          i % 2 ? web : ivory,
          [s * x, 2.451, 0.094],
          [s * (x + 0.43), 1.512 + 0.079 * i, -1.546 - f * 0.927],
          0.207,
          0.544,
        );
      }
    } else if (breed === 'infernal' || elder) {
      for (let i = 0; i < 3; i++) {
        const x = s * (2.153 + i * 0.461),
          y = 3.031 - i * 0.178;
        wing.facet(shadow, [x, y, 0.635], [x + s * 0.397, y + 0.41, 0.267], 0.13);
        wing.facet(
          fire,
          [x + s * 0.152, y + 0.203, 0.511],
          [x + s * 0.438, y + 0.489, 0.203],
          0.056,
        );
      }
    }
    root.add(wing.mesh(s < 0 ? 'wingL' : 'wingR', shoulder));
  }
  root.add(b.mesh(), tail.mesh('tail', [0, 1.135, -1.024]), jaw.mesh('jaw', [0, 2.051, 1.547]));
  if (elder) root.scale.setScalar(1.17);
  return root;
}
