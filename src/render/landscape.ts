import * as T from 'three';
import { bases, groves, lanes, routePoint } from '../game/map';
export const teamColors = ['#42deff', '#ff5867'];
export const MAP_SIZE = 144;
function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paintGround() {
  const c = canvas(3072),
    ctx = c.getContext('2d')!,
    k = c.width / MAP_SIZE,
    r = randomSource(6734);
  ctx.translate(c.width / 2, c.width / 2);
  ctx.scale(k, k);
  ctx.fillStyle = '#347963';
  ctx.fillRect(-72, -72, 144, 144);
  const circle = (x: number, y: number, radius: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const halo = (x: number, y: number, radius: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  const stroke = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  // Larger areas of cool shade under the canopy, stippled sunlit grass between.
  for (let i = 0; i < 790; i++)
    halo(
      r() * 106 - 53,
      r() * 106 - 53,
      2 + r() * 9,
      ['#b1c85880', '#083d48a1', '#bdd77675', '#1237547a'][i % 4],
    );
  for (let i = 0; i < 42000; i++) {
    const x = r() * 103 - 51.5,
      y = r() * 103 - 51.5;
    circle(x, y, 0.03 + r() ** 2 * 0.34, i % 3 ? '#e2e66b15' : '#042f4121');
  }
  // Shallow river with broken highlights and boulders.
  const river = (z: number) => z + 1.25 * Math.sin(z * 0.34);
  ctx.beginPath();
  for (let z = -55; z < 56; z += 0.25) ctx.lineTo(river(z), z);
  for (const [color, w] of [
    ['#244b3b60', 10.9],
    ['#597c54', 9.5],
    ['#84b791', 8.3],
    ['#4aa9a0', 7.9],
    ['#328f94', 6.8],
    ['#267888', 5.7],
    ['#277182', 3.4],
  ] as const)
    stroke(color, w);
  for (let i = 0; i < 1100; i++) {
    const z = r() * 94 - 47,
      x = river(z) + (r() - 0.5) * 10;
    ctx.beginPath();
    ctx.moveTo(x, z);
    ctx.lineTo(x + 0.09 + r() * 0.73, z - 0.035);
    stroke(i % 2 ? '#a7f9d55c' : '#73dddf69', 0.02 + r() * 0.065);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Overlapping rows of individually chipped flagstones, transformed along each lane.
  function stone(x: number, y: number, w: number, h: number, colors: string[]) {
    ctx.beginPath();
    ctx.moveTo(x + w * 0.12, y + r() * 0.09);
    ctx.lineTo(x + w * 0.89, y + r() * 0.1);
    ctx.lineTo(x + w, y + h * 0.15);
    ctx.lineTo(x + w - r() * 0.07, y + h * 0.86);
    ctx.lineTo(x + w * 0.88, y + h);
    ctx.lineTo(x + w * 0.13, y + h - r() * 0.12);
    ctx.lineTo(x, y + h * 0.85);
    ctx.lineTo(x + r() * 0.07, y + h * 0.15);
    ctx.closePath();
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    ctx.fill();
    stroke('#eef1b132', 0.045);
  }
  const earth = ['#9c9880', '#a4a080', '#938e75', '#a99c80', '#9f9b85', '#a6a286'];
  const paving = ['#607b80', '#708885', '#7a918a', '#748987', '#7f948a', '#6c8283'];
  for (const lane of lanes) {
    ctx.beginPath();
    for (const p of lane) ctx.lineTo(p.x / 100, p.z / 100);
    for (const [col, w] of [
      ['#9fbd5c28', 9.8],
      ['#a4b75b44', 8.6],
      ['#909f59a8', 7.8],
      ['#b0af6d8f', 7.2],
      ['#908d69', 6.4],
      ['#827e67', 5.6],
    ] as const)
      stroke(col, w);
    for (let j = 1; j < lane.length; j++) {
      const a = lane[j - 1],
        b = lane[j],
        len = Math.hypot(b.x - a.x, b.z - a.z) / 100;
      ctx.save();
      ctx.translate(a.x / 100, a.z / 100);
      ctx.rotate(Math.atan2(b.z - a.z, b.x - a.x));
      for (let row = -3; row <= 3; row++) {
        for (let x = -r(); x < len;) {
          const w = 0.54 + r() * 0.95;
          if (r() > (Math.abs(row) === 3 ? 0.52 : 0.035)) {
            stone(x, row * 0.88 - 0.42, w - 0.04, 0.83, earth);
          }
          x += w;
        }
      }
      for (let i = 0; i < len * 20; i++) {
        const x = r() * len,
          y = (2.8 + r() * 0.98) * (r() > 0.5 ? 1 : -1);
        circle(x, y, 0.07 + r() * 0.22, i % 2 ? '#68864877' : '#c3bd7766');
      }
      ctx.restore();
    }
  }
  for (const t of [-36.4, 0, 36.4]) {
    ctx.save();
    ctx.translate(t, t);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#455b5b';
    ctx.fillRect(-5, -3.91, 10, 7.82);
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 6; i++) stone(j - 5, -3.86 + 1.29 * i, 0.965, 1.24, paving);
    for (const z of [-3.9, -3.55, 3.55, 3.9]) {
      ctx.beginPath();
      ctx.moveTo(-5, z);
      ctx.lineTo(5, z);
      stroke('#c9b16a', 0.085);
    }
    ctx.restore();
  }
  for (const base of bases) {
    const team = base.x > 0 ? 1 : 0,
      x = base.x / 100,
      z = base.z / 100;
    halo(x, z, 14, '#051a30c4');
    circle(x, z, 9.6, '#495f65');
    ctx.save();
    ctx.translate(x, z);
    for (let ring = 1; ring <= 9; ring++) {
      const count = ring * 5,
        step = (Math.PI * 2) / count;
      for (let i = 0; i < count; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, ring + 0.48, i * step + 0.006, (i + 1) * step - 0.006);
        ctx.arc(0, 0, ring - 0.43, (i + 1) * step - 0.006, i * step + 0.006, true);
        ctx.closePath();
        ctx.fillStyle = paving[Math.floor(r() * paving.length)];
        ctx.fill();
      }
      ctx.rotate(0.37);
    }
    for (const radius of [3.4, 3.6, 5.47, 8.48, 9.45]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 7);
      stroke('#384c59', 0.22);
      stroke('#e8c789', 0.084);
    }
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath();
      ctx.moveTo(0, 6.15);
      ctx.lineTo(0.42, 7.24);
      ctx.lineTo(0, 8.4);
      ctx.lineTo(-0.42, 7.24);
      ctx.closePath();
      ctx.fillStyle = team ? '#783e55' : '#165274';
      ctx.fill();
      stroke('#ebce8b', 0.075);
      circle(0, 7.24, 0.14, teamColors[team]);
    }
    halo(0, 0, 7, team ? '#f05c7c60' : '#5de8ff77');
    ctx.restore();
    for (let l = 0; l < 3; l++)
      for (const j of [1, 2]) {
        const p = routePoint(team, l, j);
        circle(p.x / 100, p.z / 100, 2.28, '#546368');
        circle(p.x / 100, p.z / 100, 2.2, '#b7a67d');
        circle(p.x / 100, p.z / 100, 2.11, '#738178');
        halo(p.x / 100, p.z / 100, 2.16, '#192e3d');
      }
  }
  for (let i = 0; i < 24000; i++) {
    const x = r() * 101 - 50.5,
      z = r() * 101 - 50.5;
    circle(x, z, 0.018 + r() * 0.09, i % 2 ? '#f6eaad54' : '#0817202c');
  }
  for (const g of groves) halo(g.x / 100, g.z / 100, g.r / 100 + 2, '#052534ed');
  const noise = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < noise.data.length; i += 4) {
    const n = r() * 10 - 5;
    noise.data[i] += n;
    noise.data[i + 1] += n;
    noise.data[i + 2] += n;
  }
  ctx.putImageData(noise, 0, 0);
  return { c, halo };
}

// Instanced scenery uses one batch per shape. Hero meshes keep their original rigs.
const forms = {
  rock: new T.DodecahedronGeometry(1, 0),
  pine: new T.ConeGeometry(1, 1, 7),
  block: new T.BoxGeometry(),
  disc: new T.CylinderGeometry(1, 1, 1, 10),
  jewel: new T.OctahedronGeometry(1),
};
type Shape = keyof typeof forms;
const mat = new T.MeshStandardMaterial({ roughness: 0.89, flatShading: true });
const glow = new T.MeshBasicMaterial();
class Batch {
  lists = new Map<string, { form: Shape; lit: boolean; parts: [T.Matrix4, T.Color][] }>();
  put(
    form: Shape,
    color: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    yaw = 0,
    tilt = 0,
    lit = false,
  ) {
    const key = form + lit;
    if (!this.lists.has(key)) this.lists.set(key, { form, lit, parts: [] });
    const transform = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(0, yaw, tilt)),
      new T.Vector3(rx, ry, rz),
    );
    this.lists.get(key)!.parts.push([transform, new T.Color(color)]);
  }
  build() {
    const root = new T.Group();
    for (const { form, lit, parts } of this.lists.values()) {
      const m = new T.InstancedMesh(forms[form], lit ? glow : mat, parts.length);
      parts.forEach(([a, b], i) => {
        m.setMatrixAt(i, a);
        m.setColorAt(i, b);
      });
      root.add(m);
    }
    return root;
  }
}
export function terrain() {
  const { c, halo } = paintGround(),
    r = randomSource(3002),
    b = new Batch();
  const pick = (colors: string[]) => colors[Math.floor(r() * colors.length)];
  function stone(x: number, z: number, h: number) {
    b.put(
      'rock',
      pick(['#516b74', '#506164', '#617677', '#58716f']),
      x,
      h * 0.31,
      z,
      h * 0.87,
      h * 0.76,
      h * 0.88,
      r() * 3,
      0.25 * r(),
    );
    if (h > 0.58)
      b.put(
        'rock',
        pick(['#527e50', '#598b46']),
        x,
        h * 0.91,
        z,
        h * 0.59,
        h * 0.24,
        h * 0.64,
        r() * 3,
      );
    if (Math.abs(x) < 52 && Math.abs(z) < 52) halo(x - 0.3 * h, z, h * 1.7, '#001724c0');
  }
  function pine(x: number, z: number, h: number) {
    const cols = pick(['#155153', '#205c50', '#296549', '#14525c']);
    b.put('disc', '#59483a', x, h * 0.25, z, h * 0.05, h * 0.5, h * 0.05);
    for (let t = 0; t < 3; t++) {
      const rad = h * (0.31 - t * 0.056),
        col = t === 2 ? pick(['#398158', '#3c8365', '#568e50']) : t === 1 ? '#276d55' : cols;
      b.put(
        'pine',
        col,
        x,
        h * (0.4 + t * 0.19),
        z,
        rad,
        h * (0.51 - t * 0.028),
        rad,
        r() * 6,
        r() * 0.06,
      );
    }
    halo(x - h * 0.19, z + h * 0.1, h * 0.62, '#081931d0');
  }
  for (const { x: cx, z: cz, r: rad } of groves) {
    const x = cx / 100,
      z = cz / 100,
      radius = rad / 100;
    for (let i = 0; i < radius * 4; i++) {
      const a = i * 2.4,
        d = (0.61 + r() * 0.35) * radius;
      stone(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.45 + r() * 1.05);
    }
    for (let i = 0; i < radius * radius * 0.64; i++) {
      const a = i * 2.4,
        d = r() ** 0.5 * radius * 0.86;
      pine(x + Math.cos(a) * d, z + Math.sin(a) * d, 2.6 + r() * 3.85);
    }
  }
  for (const side of [-1, 1])
    for (let i = -34; i <= 34; i++) {
      const edge = 48.2 + r() * 0.75,
        v = i * 1.6;
      for (const [x, z] of [
        [v, edge * side],
        [edge * side, v],
      ]) {
        stone(x, z, 1.6 + r() * 1.7);
        pine(x + side * r() * 1.8, z + side * r() * 1.8, 3 + r() * 4);
        pine(x * 1.075, z * 1.075, 5 + r() * 5);
        if (i % 2 === 0) pine(x * 1.17, z * 1.17, 6 + r() * 6);
      }
    }
  // Wild grass, flowering shrubs and reed beds.
  for (let i = 0; i < 2760; i++) {
    const x = r() * 94 - 47,
      z = r() * 94 - 47;
    const d = Math.min(
      Math.abs(Math.abs(x) - 39),
      Math.abs(Math.abs(z) - 39),
      Math.abs(x + z) * 0.707,
    );
    if (d < 3.4 || Math.abs(x - z) < 4 || (Math.abs(x) > 31 && Math.abs(z) > 31)) continue;
    const hue = pick(['#5a893e', '#6d9a42', '#539653', '#84ad53', '#468866']),
      h = 0.16 + r() * 0.4;
    if (i % 7 === 0) {
      b.put('rock', hue, x, 0.24, z, 0.74, h + 0.1, 0.62, r());
      halo(x, z, 1.05, '#18372dcc');
    }
    for (let n = -1; n <= 1; n++) {
      b.put(
        'jewel',
        hue,
        x + n * 0.16,
        h * 0.35,
        z + r() * 0.18,
        h * 0.22,
        h * 0.77,
        h * 0.29,
        0.45,
        -n * 0.41,
      );
      if (i % 6 === 0)
        b.put(
          'rock',
          pick(['#ffc767', '#f9e399', '#bc97fa', '#fff7dd']),
          x + n * 0.25,
          h,
          z + r() * 0.34,
          0.085,
          0.082,
          0.075,
        );
    }
  }
  for (let i = 0; i < 245; i++) {
    const z = r() * 91 - 45.5,
      x = z + (r() > 0.5 ? 1 : -1) * (5.45 + r() * 1.8) + Math.sin(z * 0.34);
    if (Math.abs(x + z) < 10 || Math.abs(z) > 31) continue;
    stone(x, z, 0.18 + r() * 0.56);
  }
  for (const t of [-36.4, 0, 36.4]) {
    for (const side of [-1, 1])
      for (const j of [-1, 1]) {
        const x = t + side * 2.99 + j * 3.3,
          z = t + side * 2.99 - j * 3.3;
        b.put('block', '#596568', x, 0.51, z, 0.83, 1.28, 0.83, 0.785);
        b.put('block', '#bb995c', x, 1.15, z, 0.98, 0.19, 0.98, 0.785);
        b.put('jewel', '#ffdb86', x, 1.57, z, 0.35, 0.58, 0.35, 0, 0, true);
        halo(x, z, 1, '#0a162aca');
      }
  }
  for (const s of [-1, 1]) {
    for (const [a, d] of [
      [45, -32],
      [32, -45],
      [44, -11],
      [11, -44],
    ]) {
      const x = a * s,
        z = d * s;
      b.put('disc', '#68503e', x, 2, z, 0.082, 4, 0.082);
      b.put('jewel', '#ffc85b', x, 4.1, z, 0.2, 0.44, 0.2);
      b.put('block', s < 0 ? '#1c639b' : '#ab3643', x + 0.71, 2.99, z, 1.42, 1.5, 0.05);
      b.put('jewel', '#ffcd76', x + 0.68, 3, z, 0.36, 0.59, 0.101);
    }
  }
  const root = b.build();
  for (const batch of root.children) batch.castShadow = true;
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const ground = new T.Mesh(
    new T.PlaneGeometry(MAP_SIZE, MAP_SIZE),
    new T.MeshBasicMaterial({ map: texture }),
  );
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);
  return root;
}

// Bake repeated little props into single, vertex-coloured meshes.
function bake(b: Batch) {
  const vertices: number[] = [],
    colors: number[] = [],
    point = new T.Vector3();
  for (const { form, parts } of b.lists.values()) {
    const geo = forms[form],
      attr = geo.getAttribute('position'),
      indices = geo.getIndex();
    for (const [matrix, color] of parts) {
      for (let j = 0; j < (indices?.count ?? attr.count); j++) {
        point.fromBufferAttribute(attr, indices ? indices.getX(j) : j).applyMatrix4(matrix);
        vertices.push(...point.toArray());
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
}

export function minion(team: number, ranged: boolean) {
  const b = new Batch(),
    coat = team ? '#d73945' : '#227ac9',
    steel = '#aac2c8',
    gold = '#ffd284';
  b.put('pine', coat, 0, 0.51, 0, 0.49, 0.98, 0.49);
  for (const s of [-1, 1]) {
    b.put('rock', '#2c3442', 0.19 * s, 0.16, 0.08, 0.15, 0.18, 0.24);
    b.put('rock', gold, 0.34 * s, 0.7, 0, 0.19, 0.15, 0.24);
    b.put('rock', coat, 0.42 * s, 0.57, 0.11, 0.14, 0.17, 0.17);
  }
  b.put('rock', ranged ? coat : steel, 0, 1, 0, 0.4, 0.4, 0.39);
  b.put('rock', '#132238', 0, 0.97, 0.18, 0.35, 0.24, 0.24);
  for (const s of [-1, 1])
    b.put('block', '#f2ffff', s * 0.12, 1, 0.403, 0.106, 0.078, 0.034, 0, s * 0.18);
  b.put(
    'pine',
    ranged ? coat : gold,
    0,
    1.34,
    0,
    ranged ? 0.36 : 0.12,
    ranged ? 0.54 : 0.39,
    ranged ? 0.36 : 0.12,
  );
  if (ranged) {
    b.put('disc', gold, -0.53, 0.7, 0.28, 0.053, 1.2, 0.053);
    b.put('jewel', teamColors[team], -0.53, 1.45, 0.28, 0.19, 0.31, 0.19);
  } else {
    b.put('block', steel, -0.62, 0.93, 0.34, 0.13, 0.96, 0.1, 0, 0.22);
    b.put('block', gold, -0.55, 0.63, 0.34, 0.39, 0.11, 0.12, 0, 0.22);
    b.put('rock', gold, 0.49, 0.62, 0.35, 0.38, 0.44, 0.115);
    b.put('rock', coat, 0.49, 0.62, 0.4, 0.33, 0.39, 0.115);
  }
  return bake(b);
}
export function building(team: number, core: boolean) {
  const group = new T.Group(),
    b = new Batch();
  const color = team ? '#c13450' : '#1a6995',
    gold = '#dbb06b',
    pale = '#97a7ab',
    dark = '#3a515d';
  for (const [y, rad, h, c] of [
    [0.15, 1.74, 0.32, dark],
    [0.38, 1.52, 0.17, gold],
    [0.62, 1.4, 0.36, pale],
    [0.86, 1.12, 0.22, dark],
    [1.02, 1.13, 0.08, gold],
  ] as const)
    b.put('disc', c, 0, y, 0, rad, h, rad);
  if (!core) {
    b.put('disc', pale, 0, 1.88, 0, 0.84, 1.73, 0.84);
    b.put('disc', color, 0, 2.46, 0, 0.9, 0.48, 0.9);
    b.put('disc', gold, 0, 2.21, 0, 0.94, 0.12, 0.94);
    b.put('disc', dark, 0, 2.86, 0, 1.06, 0.44, 1.06);
    b.put('disc', gold, 0, 3.1, 0, 1.01, 0.13, 1.01);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      x = Math.cos(a),
      z = -Math.sin(a),
      f = core ? 1.35 : 1;
    b.put('block', dark, x * f, core ? 1.27 : 1.43, z * f, 0.48, core ? 1.64 : 1.87, 0.46, a, 0.15);
    b.put('jewel', gold, x * f, core ? 2.1 : 2.44, z * f, 0.32, 0.9, 0.32, a, 0.1);
    b.put('jewel', color, x * f * 1.2, core ? 1.26 : 1.56, z * f * 1.2, 0.14, 0.51, 0.24, a);
    if (!core) b.put('pine', pale, x * 0.8, 3.42, z * 0.8, 0.32, 0.94, 0.32, a, -0.25);
  }
  group.add(bake(b));
  const gem = new T.Mesh(
    forms.jewel,
    new T.MeshStandardMaterial({
      color: teamColors[team],
      emissive: teamColors[team],
      emissiveIntensity: 0.55,
      flatShading: true,
      roughness: 0.27,
    }),
  );
  gem.name = 'gem';
  gem.scale.set(core ? 1.1 : 0.64, core ? 2 : 1.06, core ? 1.1 : 0.64);
  gem.position.y = core ? 3.48 : 4.18;
  group.add(gem);
  const ring = new T.Mesh(
    new T.TorusGeometry(core ? 1.53 : 0.89, 0.054, 5, 28),
    new T.MeshBasicMaterial({ color: '#ffd881' }),
  );
  ring.name = 'orbit';
  ring.position.y = gem.position.y;
  group.add(ring);
  if (core) group.scale.setScalar(1.43);
  return group;
}
