import * as T from 'three';
import { Sculpt, brass, iron, light, polar, tau, type Point3, type Paint } from './sculpt';
import { sites } from './woodland';

const oak = '#824528',
  beam = '#532f23',
  honey = '#bd7040',
  lime = '#ffe2ac',
  rock = '#797969';
const glow = light('#ffb939', 0.49);

function panel(b: Sculpt, paint: Paint, a: Point3, c: Point3, d: Point3, e: Point3) {
  b.triangle(paint, a, c, d, 0.81, 0.93, 1.15);
  b.triangle(paint, d, e, a, 1.15, 1, 0.81);
}

function fence(b: Sculpt, x: number, z: number, dx: number, dz: number, count: number) {
  for (let i = 0; i <= count; i++) {
    const px = x + i * dx,
      pz = z + i * dz;
    const h = 0.87 + 0.086 * Math.cos(i * 7.4);
    b.column(
      i % 2 ? oak : honey,
      px,
      pz,
      [
        [0, 0.145, 0.42],
        [h, 0.143],
        [h + 0.144, 0.047, 1.35],
      ],
      4,
      1,
      0.72,
    );
    if (i === count) break;
    for (const y of [0.264, 0.646])
      b.rod(honey, [px, y, pz], [px + dx, y + 0.032, pz + dz], 0.086, 0.095, 4);
  }
}

function barrel(b: Sculpt, x: number, z: number) {
  b.column(
    oak,
    x,
    z,
    [
      [0, 0.281],
      [0.43, 0.346],
      [0.859, 0.279],
    ],
    10,
  );
  for (const y of [0.154, 0.629])
    b.column(
      iron,
      x,
      z,
      [
        [y, 0.317],
        [y + 0.081, 0.328],
      ],
      10,
    );
  b.column(
    honey,
    x,
    z,
    [
      [0.857, 0.245],
      [0.868, 0.245],
    ],
    10,
  );
}

function door(b: Sculpt, z: number) {
  b.rod(beam, [0, 1.025, z - 0.09], [0, 1.025, z + 0.04], 0.54, 0.54, 12);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.197;
    b.rod(i % 2 ? oak : honey, [x, 0.02, z], [x, 1.47 - 0.063 * i * i, z], 0.143, 0.143, 4);
  }
  for (const s of [-1, 1]) b.rod(beam, [s * 0.522, 0, z], [s * 0.522, 1.09, z], 0.106, 0.105, 5);
  for (const y of [0.268, 0.995])
    b.rod(beam, [-0.446, y, z + 0.127], [-0.113, y, z + 0.127], 0.051, 0.036, 4);
  b.oval(brass, 0.267, 0.68, z + 0.164, 0.084, 0.084, 0.074, true);
  b.oval(rock, 0, 0.03, z + 0.264, 0.7, 0.117, 0.457, true);
}

// Sewn canvas panels stretched between the wooden spars. The wheel has
// its own local axle so only the sails turn, even when the mill is angled.
function sails() {
  const b = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    const at = (x: number, y: number, z = 0): Point3 => [x * c - y * s, x * s + y * c, z];
    b.rod(beam, at(0, 0), at(3.113, 0), 0.111, 0.064, 6);
    const seam = (x: number) => 0.173 + 0.218 * x;
    const cuts = [0.665, 1.13, 1.68, 2.28, 2.73, 2.91, 3.052];
    for (let j = 0; j < cuts.length - 1; j++) {
      const lo = cuts[j],
        hi = cuts[j + 1];
      const fabric = j === 4 ? '#c65526' : j % 2 ? '#fcd88f' : '#fff1be';
      panel(b, fabric, at(lo, 0), at(hi, 0), at(hi, seam(hi), 0.14), at(lo, seam(lo), 0.14));
      b.rod(oak, at(lo, 0), at(lo, seam(lo) + 0.048, 0.17), 0.03, 0.028, 4);
    }
    b.rod(honey, at(0.65, seam(0.65), 0.144), at(3.08, seam(3.08), 0.144), 0.042, 0.04, 4);
    b.rod(oak, at(3.045, -0.046), at(3.045, seam(3.045) + 0.05, 0.174), 0.048, 0.039, 4);
  }
  b.rod(beam, [0, 0, -0.35], [0, 0, 0.162], 0.306, 0.331, 10);
  b.rod(brass, [0, 0, 0.161], [0, 0, 0.256], 0.291, 0.252, 10);
  b.oval(iron, 0, 0, 0.245, 0.134, 0.134, 0.124, true);
  const rotor = b.mesh('sails');
  rotor.rotation.x = -0.326;
  rotor.position.set(0, 3.94, 1.977);
  return rotor;
}

function windmill() {
  const b = new Sculpt();
  b.column(
    rock,
    0,
    0,
    [
      [0, 1.805, 0.51],
      [0.523, 1.681],
      [0.632, 1.573],
    ],
    14,
  );
  b.column(
    lime,
    0,
    0,
    [
      [0.38, 1.566, 0.61],
      [2.36, 1.325],
      [4.065, 1.106],
    ],
    14,
  );
  for (let i = 0; i < 14; i++) {
    const a = (i * tau) / 14;
    b.arc(i % 3 ? rock : '#b2a083', 1.49, 1.75, 0.12, 0.433, a + 0.012, tau / 14 - 0.024, 2);
    if (i % 2 === 0) b.rod(oak, polar(a, 1.335, 2.43), polar(a, 1.105, 4.05), 0.078, 0.084, 5);
    if (i % 2 === 1) {
      const slit = (da: number, y: number): Point3 => polar(a + da, 1.666 - y * 0.111, y);
      b.rod(beam, slit(0, 2.72), slit(0, 3.49), 0.198, 0.2, 6);
      b.rod(glow, polar(a, 1.46, 2.813), polar(a, 1.381, 3.384), 0.104, 0.107, 5);
    }
  }
  door(b, 1.645);
  for (const [y, r] of [
    [0.57, 1.65],
    [2.24, 1.452],
    [2.47, 1.423],
    [3.85, 1.224],
  ]) {
    b.column(
      beam,
      0,
      0,
      [
        [y, r],
        [y + 0.11, r],
        [y + 0.154, r - 0.044],
      ],
      14,
    );
  }
  // Overlapping courses of red clay shingles and a brass spindle.
  b.column(
    beam,
    0,
    0,
    [
      [3.976, 1.265],
      [4.146, 1.583],
    ],
    14,
  );
  for (let j = 0; j < 4; j++) {
    const h = 4.1 + 0.354 * j,
      radius = 1.617 - 0.391 * j;
    b.column(
      ['#9c3524', '#c94c27', '#df5e28', '#ea7634'][j],
      0,
      0,
      [
        [h, radius - 0.049, 0.54],
        [h + 0.104, radius],
        [h + 0.496, radius - 0.48, 0.93],
      ],
      14,
    );
    for (let i = 0; i < 14; i += 2) {
      const a = ((i + j) * tau) / 14;
      b.rod(
        '#ec7134',
        polar(a, radius, h + 0.104),
        polar(a, radius - 0.47, h + 0.486),
        0.039,
        0.023,
        4,
      );
    }
  }
  b.column(
    brass,
    0,
    0,
    [
      [5.472, 0.237],
      [5.869, 0.1],
      [6.17, 0],
    ],
    7,
  );
  b.rod(beam, [0, 3.635, 1], [0, 3.94, 1.954], 0.24, 0.18, 8);
  barrel(b, -1.63, 1.13);
  barrel(b, -1.96, 0.634);
  fence(b, -2.294, 0.28, -0.103, 0.806, 3);
  fence(b, -2.603, 2.698, 0.796, 0.091, 2);
  // Stooks of wheat bound at the waist.
  for (const [x, z, h] of [
    [-2.03, 2.123, 0.834],
    [-1.5, 2.086, 0.735],
    [1.78, 0.585, 1],
  ]) {
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7;
      const dx = 0.24 * Math.cos(a),
        dz = 0.24 * Math.sin(a);
      b.tube(
        i % 2 ? '#d69934' : '#f6ba42',
        [
          [x + dx, 0, z + dz, 0.136, 0.55],
          [x + dx * 0.439, 0.59 * h, z + dz * 0.439, 0.074],
          [x + dx * 0.688, h, z + dz * 0.688, 0.084],
          [x + dx * 0.827, h + 0.128, z + dz * 0.827, 0, 1.36],
        ],
        4,
      );
    }
    b.column(
      oak,
      x,
      z,
      [
        [h * 0.484, 0.221],
        [h * 0.625, 0.201],
      ],
      7,
    );
  }
  const mill = b.mesh('mill');
  mill.add(sails());
  return mill;
}

function cottage() {
  const b = new Sculpt();
  for (const s of [-1, 1]) {
    const x = s * 1.612,
      z = s * 1.29;
    panel(b, lime, [-x, 0, z], [x, 0, z], [x, 1.86, z], [-x, 1.86, z]);
    b.triangle(lime, [-x, 1.855, z], [x, 1.855, z], [0, 3.31, z]);
    panel(b, lime, [x, 0, z], [x, 0, -z], [x, 1.86, -z], [x, 1.86, z]);
    for (const h of [0.13, 1.699]) {
      b.rod(beam, [-x, h, z], [x, h, z], 0.151, 0.151, 4);
      b.rod(beam, [x, h, -z], [x, h, z], 0.153, 0.153, 4);
    }
    for (const t of [-1, 1]) {
      b.rod(beam, [x, 0, z * t], [x, 1.9, z * t], 0.14, 0.14, 4);
      b.rod(oak, [x, 0.197, z * t], [x, 1.788, 0], 0.074, 0.074, 4);
    }
    // Warm windows with split shutters under the forward gable.
    const wx = s * 1.042;
    panel(
      b,
      glow,
      [wx - 0.274, 0.669, 1.31],
      [wx + 0.274, 0.669, 1.31],
      [wx + 0.274, 1.379, 1.31],
      [wx - 0.274, 1.379, 1.31],
    );
    for (const t of [-1, 1]) {
      b.rod(beam, [wx + t * 0.286, 0.62, 1.34], [wx + t * 0.286, 1.446, 1.34], 0.057, 0.057, 4);
      b.rod(oak, [wx - 0.37, 1 + t * 0.4, 1.35], [wx + 0.37, 1 + t * 0.4, 1.35], 0.084, 0.084, 4);
    }
    b.rod(oak, [wx, 0.69, 1.36], [wx, 1.37, 1.36], 0.036, 0.036, 4);
    b.rod(beam, [0, 1.742, z], [0, 3.287, z], 0.094, 0.094, 4);
    // Uneven, overlapping bundles of thatch.
    for (let i = 0; i < 11; i++) {
      const v = (i - 5) * 0.314;
      const eave = 1.951 + 0.056 * Math.sin(i * 2.336);
      b.tube(
        ['#ca873e', '#db9c4b', '#e5a34b', '#c78946'][i % 4],
        [
          [0, 3.478, v, 0.183, 1.12],
          [1.14 * s, 2.221, v, 0.215, 1.02],
          [s * eave, 1.801, v, 0.231, 0.87],
          [s * (eave + 0.021), 1.638, v, 0.174, 0.5],
        ],
        6,
      );
    }
    b.rod(beam, [0, 3.54, s * 1.708], [1.15 * s, 2.266, s * 1.708], 0.111, 0.117, 5);
    b.rod(beam, [1.15 * s, 2.266, s * 1.708], [2.107 * s, 1.745, s * 1.708], 0.118, 0.106, 5);
    b.rod(beam, [0, 3.54, s * 1.708], [-1.15 * s, 2.266, s * 1.708], 0.111, 0.117, 5);
    b.rod(beam, [-1.15 * s, 2.266, s * 1.708], [-2.107 * s, 1.745, s * 1.708], 0.118, 0.106, 5);
  }
  b.rod(oak, [0, 3.527, -1.806], [0, 3.527, 1.806], 0.167, 0.17, 6);
  for (let i = 0; i < 5; i++) {
    const h = 2.515 + 0.229 * i;
    b.column(
      i % 2 ? '#ae6140' : '#874638',
      0.887,
      -0.552,
      [
        [h, 0.405],
        [h + 0.198, 0.401],
        [h + 0.239, 0.357],
      ],
      4,
      1,
      Math.PI / 4,
    );
  }
  b.column(
    rock,
    0.887,
    -0.552,
    [
      [3.638, 0.49],
      [3.818, 0.493],
    ],
    4,
    1,
    Math.PI / 4,
  );
  b.column(
    '#30271f',
    0.887,
    -0.552,
    [
      [3.816, 0.318],
      [3.825, 0.316],
    ],
    4,
    1,
    Math.PI / 4,
  );
  door(b, 1.349);
  fence(b, -2.275, 1.11, 0.047, 0.748, 2);
  fence(b, -2.18, 2.604, 0.786, -0.045, 2);
  barrel(b, 1.674, 1.642);
  for (const [x, z, d] of [
    [-1.723, 1.88, 0.321],
    [-1.093, 2.048, 0.226],
    [1.119, 1.903, 0.271],
  ]) {
    b.oval('#e17e1d', x, d * 0.69, z, d * 1.1, d * 0.852, d, true);
    b.rod('#47723a', [x, d, z], [x + 0.073, 1.93 * d, z], 0.059, 0.036, 4);
  }
  return b.mesh('cottage');
}

function warden() {
  const b = new Sculpt(),
    slate = '#627264',
    stone = '#a3af8b',
    moss = '#75993d';
  // A weathered carving. Taper the hem into the earth between old roots.
  b.column(
    slate,
    0,
    0,
    [
      [0, 1.059, 0.54],
      [0.31, 0.951],
      [1.83, 0.681],
      [2.394, 0.894],
    ],
    9,
    0.817,
  );
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.66;
    b.facet(
      i % 2 ? stone : '#7f926c',
      polar(a, 1.034, 0.075),
      polar(a, 0.646, 2.331),
      0.239,
      0.71,
      0.17,
      5,
    );
  }
  b.column(
    stone,
    0,
    0,
    [
      [1.904, 0.84, 0.64],
      [2.209, 1.133],
      [2.546, 1.04],
      [2.924, 0.582],
    ],
    10,
    0.801,
  );
  b.column(
    slate,
    0,
    0,
    [
      [2.468, 0.892],
      [2.731, 0.97],
      [3.287, 0.813],
      [3.956, 0.427],
      [4.085, 0.093],
    ],
    9,
  );
  // Recessed mask surrounded by the hood and a leaf clasp.
  b.oval('#2e4037', 0, 3.032, 0.681, 0.57, 0.667, 0.38);
  for (const s of [-1, 1]) {
    b.tube(
      stone,
      [
        [s * 0.411, 2.624, 0.647, 0.166],
        [s * 0.652, 3.065, 0.809, 0.205],
        [s * 0.35, 3.742, 0.595, 0.246],
        [0, 4.091, 0.191, 0.105],
      ],
      6,
    );
    b.facet('#d0d59a', [s * 0.078, 3.06, 1.049], [s * 0.33, 3.147, 0.982], 0.062, 0.68);
    b.rod(slate, [s * 0.874, 2.226, 0.14], [s * 0.998, 1.684, 0.515], 0.324, 0.269, 6);
  }
  b.facet(moss, [0, 2.08, 0.881], [0, 2.767, 0.747], 0.208, 0.47);
  b.rod(stone, [-0.998, 1.69, 0.506], [-0.164, 1.899, 1.095], 0.267, 0.185, 6);
  b.rod(stone, [0.998, 1.69, 0.506], [1.116, 1.938, 1.025], 0.267, 0.185, 6);
  // Curved stone bow, string and a single leaf-tipped arrow.
  b.tube(
    stone,
    [
      [0.715, 0.441, 1.072, 0.04],
      [1.413, 1.098, 1.059, 0.158],
      [1.151, 1.934, 1.031, 0.102],
      [1.448, 2.758, 1.01, 0.159],
      [0.764, 3.571, 0.97, 0.045],
    ],
    6,
  );
  b.rod(slate, [0.715, 0.441, 1.072], [0.764, 3.571, 0.97], 0.031, 0.031, 4);
  b.rod(slate, [-0.47, 1.881, 1.173], [1.568, 2.058, 1.12], 0.068, 0.062, 5);
  b.facet(stone, [1.344, 2.046, 1.12], [1.938, 2.102, 1.09], 0.181, 0.58, 0.2);
  for (const [x, y, z, d] of [
    [-0.692, 2.668, 0.111, 0.341],
    [-0.368, 3.745, -0.289, 0.322],
    [0.532, 0.236, 0.578, 0.382],
  ]) {
    b.oval(moss, x, y, z, d, d * 0.71, d, true);
  }
  return b.mesh('warden');
}

// Neutral scenery stays in world space when player colors change sides.
export function countryside(land: T.Group) {
  const forms = { mill: windmill(), cottage: cottage(), warden: warden() };
  const wheels: T.Object3D[] = [];
  for (const site of sites) {
    const model = forms[site.kind].clone();
    model.position.set(site.x, 0, site.z);
    model.rotation.y = site.yaw;
    model.scale.setScalar(site.scale);
    land.add(model);
    if (site.kind === 'mill') wheels.push(model.getObjectByName('sails')!);
  }
  return (seconds: number) => {
    wheels.forEach((wheel, i) => {
      wheel.rotation.z = i * 0.812 - seconds * (0.357 + 0.014 * i);
    });
  };
}
