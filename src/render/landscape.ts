import { motes } from './aura';
import { campDefs } from '../game/jungle';
import * as T from 'three';
import { bases, fountains, groves, lanes, LIMIT, nexusTurrets, routePoint } from '../game/map';
import { Scenery } from './forest';
import { inCamp, inBase, nearSite, sites, woodland } from './woodland';
import { MAP_SIZE, terrainMaterials } from './surface';
import { landmarks } from './landmarks';
import { randomSource } from './pattern';
export function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paintGround(size: number) {
  const c = canvas(size),
    mask = canvas(1024),
    water = mask.getContext('2d')!,
    ctx = c.getContext('2d')!,
    k = c.width / MAP_SIZE,
    r = randomSource(6734);
  water.translate(mask.width / 2, mask.height / 2);
  water.scale(mask.width / MAP_SIZE, mask.height / MAP_SIZE);
  ctx.translate(c.width / 2, c.width / 2);
  ctx.scale(k, k);
  ctx.fillStyle = '#619c49';
  ctx.fillRect(-108, -108, 216, 216);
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
  for (let i = 0; i < 1150; i++)
    halo(
      r() * 164 - 82,
      r() * 164 - 82,
      2.5 + r() * 11,
      ['#b6cd5894', '#207253ab', '#bed86483', '#245e5294'][i % 4],
    );
  for (let i = 0; i < 31000; i++) {
    const x = r() * 158 - 79,
      y = r() * 158 - 79;
    circle(x, y, 0.04 + r() ** 2 * 0.17, i % 3 ? '#e2e66b17' : '#042f4118');
  }
  const river = new Path2D();
  for (let z = -85; z < 86; z += 0.3) river.lineTo(bank(z), z);
  water.strokeStyle = 'white';
  water.lineWidth = 9.3;
  water.stroke(river);
  for (const [color, width] of [
    ['#183a4377', 12.2],
    ['#627b53', 10.8],
    ['#abb887', 9.84],
    ['#73c0a4', 9.47],
    ['#44b09d', 8.96],
    ['#329d99', 8.24],
    ['#1d878c', 7.51],
    ['#167480', 6.64],
    ['#146679', 5.48],
    ['#155e75', 4.35],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(river);
  }
  for (let i = 0; i < 470; i++) {
    const z = r() * 146 - 73;
    halo(bank(z) + (r() - 0.5) * 10, z, 0.5 + r() * 2, i % 2 ? '#2ecfbb4c' : '#12305243');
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
    stroke('#1b383a52', 0.052);
    ctx.beginPath();
    ctx.moveTo(x + 0.026, y + h * 0.69);
    ctx.lineTo(x + 0.045, y + h * 0.21);
    ctx.lineTo(x + w * 0.15, y + 0.097);
    ctx.lineTo(x + w * 0.86, y + 0.073);
    stroke('#fff7ce62', 0.051);
    if (r() < 0.22) {
      const p = x + w * (0.35 + r() * 0.46);
      ctx.beginPath();
      ctx.moveTo(p, y + h);
      ctx.lineTo(p - 0.13, y + h * 0.74);
      ctx.lineTo(p - 0.09, y + h * 0.71);
      ctx.lineTo(p - 0.171, y + h * 0.54);
      stroke('#25363759', 0.032);
    }
  }
  const paving = ['#687984', '#7b8a91', '#859391', '#788894', '#86949a', '#6e8184'];
  for (const lane of lanes) {
    // The road meanders between landmarks, meeting the movement line at
    // every tower and crossing. Only the painted shoulders change shape.
    const road = new Path2D();
    const segments = lane.slice(1).map((p, i) => {
      const prev = lane[i];
      const x = prev.x / 100,
        z = prev.z / 100;
      const length = Math.hypot(p.x - prev.x, p.z - prev.z) / 100;
      const a = Math.atan2(p.z - prev.z, p.x - prev.x);
      const bend = (r() < 0.5 ? -1 : 1) * Math.min(0.87, length * 0.044);
      const offset = (d: number) => {
        const f = d / length;
        return bend * Math.sin(f * Math.PI) ** 2 * Math.cos((d - length * 0.5) * 0.267);
      };
      for (let n = 0; n <= Math.ceil(length * 4); n++) {
        const d = (length * n) / Math.ceil(length * 4),
          y = offset(d);
        road.lineTo(x + d * Math.cos(a) - y * Math.sin(a), z + d * Math.sin(a) + y * Math.cos(a));
      }
      return { x, z, a, length, offset };
    });
    ctx.strokeStyle = '#bada5213';
    for (let i = 0; i < 12; i++) {
      ctx.lineWidth = 9.46 - 0.3 * i;
      ctx.stroke(road);
    }
    for (const [color, width] of [
      ['#52753294', 5.95],
      ['#6c703d', 5.71],
      ['#ba894f', 5.55],
      ['#dfae68', 5.42],
      ['#dfb775', 5.14],
      ['#e7c486', 4.57],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(road);
    }
    for (const { x, z, a, length, offset } of segments) {
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(a);
      for (let i = 0; i < length * 8; i++) {
        const d = r() * length,
          y = offset(d) + (r() - 0.5) * 4.94;
        halo(d, y, 0.18 + r() ** 2 * 0.82, i % 2 ? '#fff1b974' : '#a5693a47');
      }
      // Pairs of ruts with breaks where the soil is packed hard.
      for (let i = 0; i < length * 1.4; i++) {
        const d = r() * length;
        const y = (r() < 0.5 ? -1 : 1) * (1.1 + r() * 0.185);
        ctx.beginPath();
        ctx.moveTo(d, offset(d) + y);
        const end = Math.min(length, d + 0.43 + r() * 1.8);
        ctx.lineTo(end, offset(end) + y);
        stroke('#a26f3827', 0.046 + r() * 0.088);
      }
      for (let i = 0; i < length * 10; i++) {
        const d = r() * length,
          y = offset(d) + (r() - 0.5) * 5.27,
          h = 0.036 + 0.109 * r() ** 2;
        ctx.fillStyle = i % 3 ? '#b9825061' : '#f8e9b773';
        ctx.beginPath();
        ctx.ellipse(d, y, 1.47 * h, h * 0.68, r() * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Overhanging blades and little pockets of turf cut into the dirt.
      for (let i = 0; i < length * 7; i++) {
        const d = r() * length,
          side = r() > 0.5 ? 1 : -1;
        const y = offset(d) + side * (2.82 + r() ** 2 * 0.57);
        const h = 0.1 + r() ** 2 * 0.32;
        halo(d, y, 0.36 + r() * 0.64, i % 2 ? '#679631a1' : '#b4cf579e');
        for (const k of [-1, 0, 1]) {
          ctx.beginPath();
          ctx.moveTo(d - 0.058, y);
          ctx.lineTo(d + k * h * 0.64, y - side * h * (k === 0 ? 1 : 0.67));
          ctx.lineTo(d + 0.086, y + side * 0.044);
          ctx.fillStyle = k === 0 ? '#a8c646' : k === 1 ? '#638639' : '#739e3b';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
  for (const t of [-58.6, 0, 58.6]) {
    ctx.save();
    water.save();
    water.translate(t, t);
    water.rotate(-Math.PI / 4);
    water.clearRect(-5.85, -4.45, 11.7, 8.9);
    water.restore();
    ctx.translate(t, t);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#455b5b';
    ctx.fillRect(-5.8, -4.4, 11.6, 8.8);
    for (let j = 0; j < 11; j++)
      for (let i = 0; i < 6; i++) stone(j - 5.5, -4.3 + 1.44 * i, 1.0, 1.38, paving);
    for (const z of [-4.4, -4.0, 4.0, 4.4]) {
      ctx.beginPath();
      ctx.moveTo(-5.8, z);
      ctx.lineTo(5.8, z);
      stroke('#c9b16a', 0.095);
    }
    ctx.restore();
  }
  for (const base of bases) {
    const team = base.x > 0 ? 1 : 0,
      x = base.x / 100,
      z = base.z / 100;
    halo(x, z, 22, '#051a30c4');
    circle(x, z, 15.8, '#495f65');
    ctx.save();
    ctx.translate(x, z);
    for (let ring = 1; ring <= 14; ring++) {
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
    for (const radius of [3.8, 4.1, 8.4, 13.8]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, 7);
      stroke('#384c59', 0.25);
      stroke('#e8c789', 0.095);
    }
    halo(0, 0, 8, '#88ede342');
    ctx.restore();
    for (let l = 0; l < 3; l++)
      for (const j of [1, 2, 3, 4]) {
        const p = routePoint(team, l, j);
        const rad = j === 1 ? 1.85 : 2.15;
        circle(p.x / 100, p.z / 100, rad + 0.14, '#546368');
        circle(p.x / 100, p.z / 100, rad + 0.06, j === 1 ? '#5ea2b8' : '#b7a67d');
        circle(p.x / 100, p.z / 100, rad, '#738178');
        halo(p.x / 100, p.z / 100, rad + 0.05, '#192e3d');
      }
    for (const p of nexusTurrets[team]) {
      circle(p.x / 100, p.z / 100, 1.9, '#546368');
      circle(p.x / 100, p.z / 100, 1.8, '#b7a67d');
      circle(p.x / 100, p.z / 100, 1.7, '#738178');
    }
    const f = fountains[team];
    circle(f.x / 100, f.z / 100, 6.2, '#2e4959');
    circle(f.x / 100, f.z / 100, 5.62, '#184561');
    water.fillStyle = 'white';
    water.beginPath();
    water.arc(f.x / 100, f.z / 100, 5.4, 0, 7);
    water.fill();
    for (const r of [1.55, 2.9, 3.1, 4.27, 4.37, 4.47, 5.34]) {
      ctx.beginPath();
      ctx.arc(f.x / 100, f.z / 100, r, 0, 7);
      stroke('#82cbe19d', 0.046);
    }
    halo(f.x / 100, f.z / 100, 6.1, '#5de8ff66');
  }
  for (let i = 0; i < 16000; i++) {
    const x = r() * 154 - 77,
      z = r() * 154 - 77;
    circle(x, z, 0.02 + r() * 0.067, i % 2 ? '#f6eaad54' : '#0817202c');
  }
  // Moss, fallen needles and handfuls of sunlit leaves fade into the grass.
  const litter = randomSource(9402);
  function leaves(x: number, z: number, radius: number, color: string) {
    for (let i = 0; i < 7; i++) {
      const px = x + (litter() - 0.5) * radius * 2,
        pz = z + (litter() - 0.5) * radius;
      const a = litter() * Math.PI,
        d = 0.051 + litter() * 0.144;
      ctx.beginPath();
      ctx.moveTo(px, pz);
      ctx.lineTo(px + Math.sin(a) * d, pz + Math.cos(a) * d);
      stroke(color, d * 0.41);
    }
  }
  for (const g of groves) {
    const radius = g.r / 100;
    halo(g.x / 100, g.z / 100, radius * 1.33, '#153c35d8');
    for (let i = 0; i < radius ** 2 * 2; i++) {
      const a = litter() * Math.PI * 2,
        d = Math.sqrt(litter()) * (radius + 0.82);
      const x = g.x / 100 + Math.cos(a) * d,
        z = g.z / 100 + Math.sin(a) * d;
      if (inCamp(x, z)) continue;
      halo(x, z, 0.39 + litter() * 1.29, i % 4 ? '#284727ab' : '#89a93d9e');
      leaves(x, z, 0.92, ['#eaac447c', '#bfdf5784', '#c6c65b62', '#1e3929a7'][i % 4]);
    }
  }
  // The two epic clearings break into the river bank.
  for (const camp of campDefs) {
    const cx = camp.x / 100,
      cz = camp.z / 100;
    if (camp.type === 'dragon' || camp.type === 'baron') {
      water.beginPath();
      water.arc(cx, cz, 5.11, 0, 7);
      water.fillStyle = 'black';
      water.fill();
      const pitCol = camp.type === 'baron' ? '#2c1e42' : '#4a3225';
      const rimCol = camp.type === 'baron' ? '#7b49b8' : '#d48d46';
      halo(cx, cz, 6.2, camp.type === 'baron' ? '#1c0c30cc' : '#2a160acc');
      circle(cx, cz, 4.9, pitCol);
      for (let i = 0; i < 260; i++) {
        const a = r() * Math.PI * 2,
          d = Math.sqrt(r()) * 4.8;
        halo(
          cx + Math.cos(a) * d,
          cz + Math.sin(a) * d,
          0.12 + r() * 0.79,
          i % 2 ? rimCol + '60' : '#0c1524b0',
        );
      }
      ctx.beginPath();
      ctx.arc(cx, cz, 4.9, 0, Math.PI * 2);
      stroke(rimCol, 0.24);
      ctx.beginPath();
      ctx.arc(cx, cz, 2.7, 0, Math.PI * 2);
      stroke(rimCol + '66', 0.12);
    } else if (camp.type !== 'scuttle') {
      // Trampled soil at minor camps, with broken edges and exposed gravel.
      const radius = camp.buff ? 3.2 : 2.5;
      const soil = camp.type === 'blue' ? '#537a7b' : camp.type === 'red' ? '#986447' : '#877452';
      halo(cx, cz, radius * 1.66, '#203624da');
      halo(cx, cz, radius * 1.24, soil);
      for (let i = 0; i < 102; i++) {
        const a = litter() * Math.PI * 2,
          d = Math.sqrt(litter()) * radius;
        const x = cx + Math.cos(a) * d * 1.12,
          z = cz + Math.sin(a) * d * 0.88;
        halo(x, z, 0.27 + litter() * 0.97, i % 6 ? soil + 'bd' : '#c5ac727c');
        if (d > radius * 0.8) leaves(x, z, 0.73, i % 2 ? '#c6b66379' : '#27402c88');
        circle(x, z, 0.028 + litter() * 0.063, i % 2 ? '#251e1642' : '#f5daa665');
      }
    }
  }
  return { c, mask, halo };
}

function bank(z: number) {
  return z + 1.65 * Math.sin(z * 0.22) + 0.38 * Math.sin(z * 0.84);
}

export function terrain(fog: T.Texture, size: number) {
  const { c, mask, halo } = paintGround(size),
    batch = new Scenery(randomSource(3002));
  let r = randomSource(7355);
  const pick = (colors: string[]) => colors[Math.floor(r() * colors.length)];
  const foliage = ['#a7cc98', '#b5dbba', '#87b9bd', '#d1cf77', '#9fc080', '#94a997'];
  function stone(x: number, z: number, h: number) {
    batch.place(
      'stone',
      pick(['#b9ccdf', '#dacdc1', '#bdc4c8', '#a9bccc']),
      x,
      z,
      h,
      r() * 6,
      0.68 + r() * 0.71,
      0.71 + r() * 0.33,
    );
    halo(x - h * 0.14, z, h * 1.68, '#061826d5');
  }
  function shrub(x: number, z: number, h: number) {
    batch.place('fern', pick(foliage), x, z, h, r() * 6);
    halo(x, z, h * 0.85, '#173522ae');
  }
  function flower(x: number, z: number, h: number) {
    batch.place(
      'flowers',
      pick(['#ffcf49', '#ffe68f', '#fffceb', '#fffac9', '#fff9f1']),
      x,
      z,
      h,
      r() * 6,
    );
  }
  // Grow understory in drifts, extending into the gaps between crowns.
  // Keep the dense cover just inside the movement boundary.
  function thicket(x: number, z: number, size: number) {
    if (inCamp(x, z, size * 0.72) || inBase(x, z, size * 0.7) || nearSite(x, z, size * 0.25, 0))
      return;
    halo(x, z, 1.84 * size, '#173a28b7');
    shrub(x, z, size);
    const blooming = r() < 0.23;
    if (r() < 0.17) stone(x - size * 0.43, z - size * 0.24, size * 0.54);
    for (let i = 0; i < 3; i++) {
      const dx = x + (r() - 0.5) * size * 1.66,
        dz = z + (r() - 0.5) * size * 1.13;
      if (blooming && i !== 0) flower(dx, dz, size * (0.29 + r() * 0.47));
      else shrub(dx, dz, size * (0.32 + r() * 0.45));
    }
  }
  for (const g of groves) {
    const radius = g.r / 100;
    for (let i = 0; i < radius ** 2 * 0.73; i++) {
      const a = r() * Math.PI * 2,
        d = (radius + 0.55) * Math.pow(r(), 0.36);
      thicket(
        g.x / 100 + Math.cos(a) * d,
        g.z / 100 + Math.sin(a) * d,
        (0.77 + 1.24 * r()) * (d > radius - 0.13 ? 0.52 : 1),
      );
    }
  }
  const tint = {
    fir: ['#acdfbb', '#a0cedc', '#8abcd3', '#daf6bb', '#addeb8', '#cfe297'],
    rowan: ['#9bcf95', '#98e3be', '#ffdf92', '#bcf3be', '#8edad4', '#f9af72'],
    oak: ['#9edd96', '#b6edad', '#9cd5bf', '#ffe684', '#a6cd97', '#efd678'],
  };
  const trees = woodland();
  for (const { x, z, height, width, species } of trees) {
    batch.place(
      species,
      pick(tint[species]),
      x,
      z,
      height,
      r() * Math.PI * 2,
      width,
      width * (0.78 + 0.38 * r()),
    );
    halo(x - height * 0.085, z + height * 0.048, height * 0.49, '#071c2aa9');
    halo(x, z, height * 0.152, '#091b18d7');
    if (Math.max(Math.abs(x), Math.abs(z)) > LIMIT / 100) {
      const d = Math.min(...fountains.map((f) => Math.hypot(f.x / 100 - x, f.z / 100 - z)));
      if (d > 8 && r() < 0.58) thicket(x + r() * 3 - 1.5, z + r() * 3 - 1.5, 1.15 + r() * 1.16);
    }
  }
  // Scatter the meadow separately so a new tree doesn't move every flower.
  r = randomSource(7051);
  // Grow in small drifts along verges. Keep the running line clear.
  for (let i = 0; i < 3200; i++) {
    const x = r() * 144 - 72,
      z = r() * 144 - 72;
    if (
      Math.abs(x - bank(z)) < 6.68 ||
      inCamp(x, z, 0.44) ||
      inBase(x, z, 0.42) ||
      nearSite(x, z, 0, 0)
    )
      continue;
    const d = Math.min(
      Math.abs(Math.abs(x) - 62),
      Math.abs(Math.abs(z) - 62),
      Math.abs(x + z) * 0.707,
    );
    if (d < 3.52) continue;
    const h = r() ** 2 * 0.78 + 0.307;
    if (i % 11 === 0) stone(x - 0.43 * h, z - 0.36 * h, h * 0.56);
    shrub(x, z, h);
    if (i % 4 === 0) flower(x, z, h * 1.17);
    for (let j = 0; j < 2; j++)
      shrub(x + r() * 1.21 - 0.62, z + r() * 1.21 - 0.62, h * (0.53 + r() * 0.33));
  }
  for (let i = 0; i < 620; i++) {
    const z = r() * 142 - 71,
      side = r() > 0.5 ? 1 : -1;
    const x = bank(z) + side * (6.22 + r() * 1.6);
    if (Math.abs(x + z) < 14 || Math.abs(z) > 50 || inCamp(x, z, 0.68)) continue;
    if (i % 3 === 0) stone(x, z, 0.3 + r() * 0.77);
    else if (i % 7 === 0)
      batch.place('lily', '#ffffff', x - side * 2.23, z, 0.56 + r() * 0.69, r() * 6);
    else batch.place('reeds', pick(foliage), x, z, 0.52 + r() * 0.65, r() * 6);
  }
  for (const { kind, x, z, scale } of sites) {
    const radius = (kind === 'mill' ? 2.15 : kind === 'cottage' ? 2.51 : 1.51) * scale;
    if (kind !== 'warden') halo(x, z + radius * 0.62, radius * 1.92, '#d9b570ec');
    halo(x, z, radius * 1.45, '#2b2515f2');
    halo(x, z, radius * 1.09, '#291d18fd');
    // Wildflowers follow the sunlit edge of each yard.
    for (let j = 0; j < 6; j++) {
      const a = (j % 2 === 0 ? 1 : -1) * (0.64 + r() * 1.29);
      const d = radius * (1.06 + r() * 0.29);
      const px = x + Math.sin(a) * d,
        pz = z + Math.cos(a) * d;
      if (inBase(px, pz, 0.63) || inCamp(px, pz, 0.4)) continue;
      shrub(px, pz, 0.52 + r() * 0.47);
      if (j % 3 !== 0) flower(px + 0.14, pz + 0.28, 0.62 + r() * 0.38);
    }
  }
  const atlas = new T.CanvasTexture(c);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 4;
  const props = landmarks();
  const { scenery, ground, clock, depth } = terrainMaterials(
    fog,
    atlas,
    new T.CanvasTexture(mask),
    props.land,
  );
  const land = batch.build(scenery, depth);
  const floor = new T.Mesh(new T.PlaneGeometry(MAP_SIZE, MAP_SIZE), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  land.add(floor, props.land, motes(fog, clock, MAP_SIZE));
  function update(seconds: number) {
    clock.value = seconds;
    props.turnSails(seconds);
  }
  return { land, update, factions: props.factions, atlas: c, trees };
}
