import { motes } from './aura';
import { campDefs } from '../game/jungle';
import * as T from 'three';
import {
  baseGates,
  bases,
  brushes,
  fountains,
  inWall,
  lanes,
  LIMIT,
  nexusTurrets,
  riverBank,
  routePoint,
  walls,
} from '../game/map';
import { Scenery } from './forest';
import {
  BASE_FRONT_EDGE_COUNT,
  baseCourtyardPolygon,
  inBase,
  inBrush,
  inCamp,
  nearSite,
  rockBluffs,
  sites,
  woodland,
} from './woodland';
import { MAP_SIZE, terrainMaterials } from './surface';
import { landmarks } from './landmarks';
import { randomSource } from './pattern';

export function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function riverTaper(z: number) {
  const az = Math.abs(z);
  return az <= 38
    ? 1
    : az >= 48
      ? 0.62
      : 0.62 + 0.38 * Math.cos(((az - 38) / 10.0) * (Math.PI / 2));
}

function riverFrame(z: number) {
  const dx = (riverBank(z + 0.25) - riverBank(z - 0.25)) / 0.5;
  const len = Math.hypot(dx, 1);
  return { x: riverBank(z), z, nx: -1 / len, nz: dx / len, len, taper: riverTaper(z) };
}

function inRiver(x: number, z: number, margin = 0): boolean {
  if (Math.abs(z) <= 48) {
    const rf = riverFrame(z);
    if (Math.abs(x - rf.x) / rf.len < (5.2 + margin) * rf.taper) return true;
  }
  const endR = (5.2 + margin) * 0.62;
  for (const s of [-1, 1]) {
    const ez = s * 48;
    if (Math.hypot(x - riverBank(ez), z - ez) < endR) return true;
  }
  return false;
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
  ctx.fillStyle = '#5f9a48';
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

  // Subtle 4-quadrant Summoner's Rift alpine biome washes in Pridefall's sunlit palette:
  // Cool jade-pine glades in Blue-buff quadrants, warm golden-oak meadows in Red-buff quadrants.
  halo(-36, 0, 44, '#1f6e5c5c');
  halo(36, 0, 44, '#1f6e5c5c');
  halo(2, 34, 42, '#a7c64d4e');
  halo(-2, -34, 42, '#a7c64d4e');

  // Larger areas of cool shade under the canopy, stippled sunlit grass between.
  for (let i = 0; i < 1150; i++)
    halo(
      r() * 164 - 82,
      r() * 164 - 82,
      2.5 + r() * 11,
      ['#b6cd588c', '#207253a3', '#bed8647c', '#245e528c'][i % 4],
    );
  for (let i = 0; i < 31000; i++) {
    const x = r() * 158 - 79,
      y = r() * 158 - 79;
    circle(x, y, 0.04 + r() ** 2 * 0.17, i % 3 ? '#e2e66b17' : '#042f4118');
  }

  // Authentic Summoner's Rift S-bending diagonal River rendered as smooth filled ribbons
  // flattening naturally into shallow gravelly river-mouth ramps as it meets Top & Bot lanes.
  const riverSamples: { x: number; z: number; nx: number; nz: number; taper: number }[] = [];
  for (let z = -48.0; z <= 48.0; z += 0.5) {
    const rf = riverFrame(z);
    riverSamples.push({ x: rf.x, z: rf.z, nx: rf.nx, nz: rf.nz, taper: rf.taper });
  }
  const fillRiverRibbon = (
    target: CanvasRenderingContext2D,
    color: string,
    baseWidth: number,
  ) => {
    const half = baseWidth * 0.5;
    const p = new Path2D();
    const first = riverSamples[0],
      last = riverSamples[riverSamples.length - 1];
    for (let i = 0; i < riverSamples.length; i++) {
      const s = riverSamples[i];
      const hw = half * s.taper;
      const lx = s.x + s.nx * hw,
        lz = s.z + s.nz * hw;
      if (i === 0) p.moveTo(lx, lz);
      else p.lineTo(lx, lz);
    }
    const southAng = Math.atan2(last.nz, last.nx);
    p.arc(last.x, last.z, half * last.taper, southAng, southAng + Math.PI, true);
    for (let i = riverSamples.length - 1; i >= 0; i--) {
      const s = riverSamples[i];
      const hw = half * s.taper;
      p.lineTo(s.x - s.nx * hw, s.z - s.nz * hw);
    }
    const northAng = Math.atan2(-first.nz, -first.nx);
    p.arc(first.x, first.z, half * first.taper, northAng, northAng + Math.PI, true);
    p.closePath();
    target.fillStyle = color;
    target.fill(p);
  };
  fillRiverRibbon(water, 'white', 10.4);
  for (const [color, width] of [
    ['#183a4348', 13.6],
    ['#4f734c78', 12.1],
    ['#6c9b6e90', 11.0],
    ['#54b59a', 10.4],
    ['#3da899', 9.6],
    ['#2b9694', 8.7],
    ['#1c828a', 7.7],
    ['#16717e', 6.6],
    ['#146477', 5.3],
    ['#155b72', 4.0],
  ] as const) {
    fillRiverRibbon(ctx, color, width);
  }
  // Organic mossy shoreline mottling & river water caustics
  for (let i = 0; i < 420; i++) {
    const z = r() * 92 - 46;
    const rf = riverFrame(z);
    const off = (r() - 0.5) * 9.8 * rf.taper;
    halo(
      rf.x + rf.nx * off,
      rf.z + rf.nz * off,
      (0.5 + r() * 2.1) * rf.taper,
      i % 2 ? '#2ecfbb4c' : '#12305243',
    );
  }
  for (let i = 0; i < 320; i++) {
    const z = r() * 94 - 47;
    const rf = riverFrame(z);
    const side = i % 2 ? 1 : -1;
    const dist = (5.6 + r() * 1.9) * rf.taper;
    halo(
      rf.x + rf.nx * side * dist,
      rf.z + rf.nz * side * dist,
      0.7 + r() * 1.4,
      i % 3 ? '#3b6a4468' : '#9eb37558',
    );
  }
  // Shallow sunlit sandbar & mossy ramp fading both river mouths smoothly toward Top & Bot lane bends
  for (const s of [-1, 1]) {
    const zMouth = s * 48.0;
    const xMouth = riverBank(zMouth);
    // Soften water mask edge at the sandy lane-side river mouth
    const wg = water.createRadialGradient(xMouth + s * 2.8, zMouth + s * 2.8, 0.5, xMouth + s * 2.8, zMouth + s * 2.8, 6.2);
    wg.addColorStop(0, 'rgba(0,0,0,1)');
    wg.addColorStop(0.55, 'rgba(0,0,0,0.65)');
    wg.addColorStop(1, 'rgba(0,0,0,0)');
    water.fillStyle = wg;
    water.fillRect(xMouth + s * 2.8 - 7, zMouth + s * 2.8 - 7, 14, 14);
    halo(xMouth + s * 1.6, zMouth + s * 1.6, 6.2, '#6da879a8');
    halo(xMouth + s * 3.2, zMouth + s * 3.2, 5.4, '#8db068b8');
    halo(xMouth + s * 4.8, zMouth + s * 4.8, 5.0, '#c9b37278');
  }

  // Overlapping rows of individually chipped Pridefall flagstones.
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

  // Three curved Summoner's Rift lanes + recessed Top & Bottom Alcove sanctuary bays.
  // Top and Bot sweep cleanly around the NW and SE corners in broad circular arcs (matching
  // Summoner's Rift) opening directly into a unified semicircular stone-and-earth alcove bay!
  const laneData = lanes.map((lane, laneIdx) => {
    const road = new Path2D();
    const pts = lane.map((p) => ({ x: p.x / 100, z: p.z / 100 }));
    // Replace the sharp V-corner around waypoint 5 on Top (0) and Bot (2) with a smooth sweeping quarter-arc
    const polyline: { x: number; z: number }[] = [];
    if (laneIdx === 0 || laneIdx === 2) {
      const s = laneIdx === 0 ? -1 : 1;
      for (let i = 0; i <= 4; i++) polyline.push(pts[i]);
      const pStart = laneIdx === 0 ? { x: -62.0, z: -45.5 } : { x: 45.5, z: 62.0 };
      const pCtrl = { x: s * 61.6, z: s * 61.6 };
      const pEnd = laneIdx === 0 ? { x: -45.5, z: -62.0 } : { x: 62.0, z: 45.5 };
      polyline.push(pStart);
      for (let k = 1; k <= 12; k++) {
        const t = k / 12,
          u = 1 - t;
        polyline.push({
          x: u * u * pStart.x + 2 * u * t * pCtrl.x + t * t * pEnd.x,
          z: u * u * pStart.z + 2 * u * t * pCtrl.z + t * t * pEnd.z,
        });
      }
      for (let i = 6; i < pts.length; i++) polyline.push(pts[i]);
    } else {
      polyline.push(...pts);
    }
    const segments = polyline.slice(1).map((p, i) => {
      const prev = polyline[i];
      const x = prev.x,
        z = prev.z;
      const len = Math.hypot(p.x - prev.x, p.z - prev.z);
      const a = Math.atan2(p.z - prev.z, p.x - prev.x);
      const bend = len > 8 ? (r() < 0.5 ? -1 : 1) * Math.min(0.75, len * 0.035) : 0;
      const offset = (d: number) => {
        const f = d / (len || 1);
        return bend * Math.sin(f * Math.PI) ** 2 * Math.cos((d - len * 0.5) * 0.267);
      };
      const steps = Math.max(2, Math.ceil(len * 4));
      for (let n = 0; n <= steps; n++) {
        const d = (len * n) / steps,
          y = offset(d);
        road.lineTo(x + d * Math.cos(a) - y * Math.sin(a), z + d * Math.sin(a) + y * Math.cos(a));
      }
      return { x, z, a, length: len, offset };
    });
    return { road, segments };
  });

  // Recessed Top & Bot Alcove semicircular sanctuary bays opening flush off the sweeping lane curve
  // (no detached racetrack loop or trapped grass triangle — unified bay right up to the curved forest rim!)
  const alcoveBays = ([-1, 1] as const).map((s) => {
    const bay = new Path2D();
    // Trace the smooth curved back rim hugging the inner face of top_corner/bot_corner,
    // blending directly across the sweeping lane arc at both mouths
    bay.moveTo(s * 62.0, s * 51.8);
    bay.bezierCurveTo(s * 67.6, s * 56.4, s * 69.8, s * 64.0, s * 68.1, s * 68.1);
    bay.bezierCurveTo(s * 64.0, s * 69.8, s * 56.4, s * 67.6, s * 51.8, s * 62.0);
    bay.quadraticCurveTo(s * 57.6, s * 57.6, s * 62.0, s * 51.8);
    bay.closePath();

    const backRim = new Path2D();
    backRim.moveTo(s * 66.2, s * 57.6);
    backRim.bezierCurveTo(s * 68.6, s * 61.2, s * 69.5, s * 65.4, s * 68.1, s * 68.1);
    backRim.bezierCurveTo(s * 65.4, s * 69.5, s * 61.2, s * 68.6, s * 57.6, s * 66.2);
    return { s, bay, backRim };
  });

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Paint the unified recessed Alcove sanctuary bays first so the sweeping lane sands blend seamlessly over the mouths
  const alcoveStones = ['#7b857e', '#868d80', '#707e80', '#8f8d7a', '#74827d', '#828b82'];
  for (const { s, bay, backRim } of alcoveBays) {
    ctx.save();
    ctx.strokeStyle = '#4c6d3690';
    ctx.lineWidth = 1.6;
    ctx.stroke(bay);
    ctx.fillStyle = '#ba894f';
    ctx.fill(bay);
    ctx.clip(bay);
    // Warm sunlit sandy-earth transition graded smoothly into weathered Pridefall flagstones in the back bay
    halo(s * 61.5, s * 61.5, 11.5, '#dfb775');
    halo(s * 65.6, s * 65.6, 8.2, '#64757a');
    ctx.save();
    ctx.translate(s * 65.3, s * 65.3);
    ctx.rotate(Math.PI / 4);
    for (let row = -6; row <= 6; row++) {
      const stagger = (row & 1) * 0.72;
      for (let col = -7; col <= 7; col++) {
        const sx = col * 1.44 + stagger - 0.72,
          sz = row * 1.16 - 0.58;
        // Concentrate dressed stones in the sheltered sanctuary pocket behind the divider wall
        if (Math.hypot(sx, sz) < 7.6) stone(sx, sz, 1.36, 1.08, alcoveStones);
      }
    }
    ctx.restore();
    // Warm dusty sand blending over the front alcove mouths so stone flows organically into lane earth
    halo(s * 61.5, s * 55.2, 4.6, '#dfb775d0');
    halo(s * 55.2, s * 61.5, 4.6, '#dfb775d0');
    halo(s * 59.0, s * 59.0, 5.2, '#e4be7eb8');
    ctx.restore();
    // Dressed mossy retaining curb along the curved outer back rim of the alcove bay
    ctx.save();
    ctx.strokeStyle = '#253f3790';
    ctx.lineWidth = 1.5;
    ctx.stroke(backRim);
    ctx.strokeStyle = '#5c6e72';
    ctx.lineWidth = 0.7;
    ctx.stroke(backRim);
    ctx.strokeStyle = '#d3b87a90';
    ctx.lineWidth = 0.16;
    ctx.stroke(backRim);
    ctx.restore();
  }

  // Soft sunlit meadow glow + layered sandy-gold cart road strokes along all 3 lanes
  ctx.strokeStyle = '#bada5213';
  for (let i = 0; i < 12; i++) {
    ctx.lineWidth = 9.4 - 0.3 * i;
    for (const l of laneData) ctx.stroke(l.road);
  }
  for (const [color, width] of [
    ['#52753294', 6.1],
    ['#6c703d', 5.82],
    ['#ba894f', 5.64],
    ['#dfae68', 5.48],
    ['#dfb775', 5.18],
    ['#e7c486', 4.6],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const l of laneData) ctx.stroke(l.road);
  }

  for (const { segments } of laneData) {
    for (const { x, z, a, length: len, offset } of segments) {
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(a);
      for (let i = 0; i < len * 8; i++) {
        const d = r() * len,
          y = offset(d) + (r() - 0.5) * 4.94;
        halo(d, y, 0.18 + r() ** 2 * 0.82, i % 2 ? '#fff1b974' : '#a5693a47');
      }
      for (let i = 0; i < len * 1.4; i++) {
        const d = r() * len;
        const y = (r() < 0.5 ? -1 : 1) * (1.1 + r() * 0.185);
        ctx.beginPath();
        ctx.moveTo(d, offset(d) + y);
        const end = Math.min(len, d + 0.43 + r() * 1.8);
        ctx.lineTo(end, offset(end) + y);
        stroke('#a26f3827', 0.046 + r() * 0.088);
      }
      for (let i = 0; i < len * 10; i++) {
        const d = r() * len,
          y = offset(d) + (r() - 0.5) * 5.27,
          h = 0.036 + 0.109 * r() ** 2;
        ctx.fillStyle = i % 3 ? '#b9825061' : '#f8e9b773';
        ctx.beginPath();
        ctx.ellipse(d, y, 1.47 * h, h * 0.68, r() * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < len * 7; i++) {
        const d = r() * len,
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

  // Framed circular sanctuary stone pad centered cleanly beneath each 3D Alcove brass medallion
  for (const s of [-1, 1]) {
    circle(s * 65.3, s * 65.3, 2.48, '#3b4e57');
    circle(s * 65.3, s * 65.3, 2.26, '#62737b');
    circle(s * 65.3, s * 65.3, 1.96, '#79888c');
    ctx.beginPath();
    ctx.arc(s * 65.3, s * 65.3, 2.12, 0, Math.PI * 2);
    stroke('#d8b878a8', 0.11);
  }

  // Sunken Mid River Ford at (0, 0): stepping flagstones flush in the stream, letting water shimmer around them!
  {
    ctx.save();
    water.save();
    water.translate(0, 0);
    water.rotate(-Math.PI / 4);
    water.clearRect(-4.6, -3.4, 9.2, 6.8);
    water.restore();
    ctx.translate(0, 0);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#3b646988';
    ctx.fillRect(-5.0, -3.8, 10.0, 7.6);
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 5; i++) stone(j - 4.5, -3.45 + 1.38 * i, 0.94, 1.28, paving);
    for (const z of [-3.65, 3.65]) {
      ctx.beginPath();
      ctx.moveTo(-4.8, z);
      ctx.lineTo(4.8, z);
      stroke('#c9b16a99', 0.085);
    }
    ctx.restore();
  }

  // Fortified Summoner's Rift Base Courtyards matching the EXACT rampart walls, side Base Gates,
  // symmetrical T3 Lane Gate terraces, and back forest/fountain perimeter!
  const courtyardPaving = ['#52656e', '#5d7079', '#576b73', '#63757d', '#4d606a', '#5b6d75'];
  for (const base of bases) {
    const team = base.x > 0 ? 1 : 0,
      x = base.x / 100,
      z = base.z / 100;
    const poly = baseCourtyardPolygon(team);
    const courtyard = new Path2D();
    courtyard.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) courtyard.lineTo(poly[i][0], poly[i][1]);
    courtyard.closePath();

    // Soft grounded shadow along the fortified front walls, gate terraces, and back retaining curbs
    const frontPerimeter = new Path2D();
    frontPerimeter.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i <= BASE_FRONT_EDGE_COUNT; i++) frontPerimeter.lineTo(poly[i][0], poly[i][1]);
    const backRetaining = new Path2D();
    backRetaining.moveTo(poly[BASE_FRONT_EDGE_COUNT][0], poly[BASE_FRONT_EDGE_COUNT][1]);
    backRetaining.lineTo(poly[BASE_FRONT_EDGE_COUNT + 1][0], poly[BASE_FRONT_EDGE_COUNT + 1][1]);
    backRetaining.moveTo(poly[poly.length - 1][0], poly[poly.length - 1][1]);
    backRetaining.lineTo(poly[0][0], poly[0][1]);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#142d3178';
    ctx.lineWidth = 2.4;
    ctx.stroke(frontPerimeter);
    ctx.strokeStyle = '#132a2778';
    ctx.lineWidth = 2.0;
    ctx.stroke(backRetaining);
    ctx.restore();

    // Base mortar bed + diagonal 45° Pridefall ashlar flagstones clipped strictly inside the courtyard
    ctx.save();
    ctx.fillStyle = '#3c4e57';
    ctx.fill(courtyard);
    ctx.clip(courtyard);
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-Math.PI / 4);
    for (let row = -26; row <= 26; row++) {
      const stagger = (row & 1) * 0.92;
      for (let col = -24; col <= 24; col++) {
        stone(col * 1.84 + stagger - 0.92, row * 1.38 - 0.69, 1.76, 1.3, courtyardPaving);
      }
    }
    ctx.restore();

    // Dressed stone avenues connecting Nexus -> Inhibitors -> T3 Lane Gates + Inter-Inhibitor promenade
    // and Side Base Gate walkways so every inlaid pattern traces the real base topology.
    // Keep static ground accents neutral gilded stone because 3D structures dynamically color by player team.
    const accent = '#c9b58496';
    const inhibPts = [0, 1, 2].map((l) => routePoint(team, l, 1));
    const t3Pts = [0, 1, 2].map((l) => routePoint(team, l, 2));
    const roadPath = (pts: [number, number][]) => {
      const p = new Path2D();
      p.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
      return p;
    };
    const paveRoadSegments = (pts: [number, number][], width: number) => {
      for (let s = 1; s < pts.length; s++) {
        const ax = pts[s - 1][0],
          az = pts[s - 1][1];
        const bx = pts[s][0],
          bz = pts[s][1];
        const len = Math.hypot(bx - ax, bz - az);
        const ang = Math.atan2(bz - az, bx - ax);
        const rows = Math.max(1, Math.round((width - 0.4) / 1.12));
        const cols = Math.max(1, Math.round(len / 1.25));
        const tileW = len / cols;
        const tileH = (width - 0.35) / rows;
        ctx.save();
        ctx.translate(ax, az);
        ctx.rotate(ang);
        for (let ri = 0; ri < rows; ri++) {
          const y0 = -(width - 0.35) * 0.5 + ri * tileH;
          for (let ci = 0; ci < cols; ci++) {
            stone(ci * tileW + 0.04, y0 + 0.04, tileW - 0.08, tileH - 0.08, paving);
          }
        }
        ctx.restore();
      }
    };

    // Secondary walkways: Inter-Inhibitor promenade + Side Base Gate spurs (merged seamlessly at junctions)
    const secondaryPaths: { pts: [number, number][]; width: number }[] = [
      {
        pts: [
          [inhibPts[0].x / 100, inhibPts[0].z / 100],
          [inhibPts[1].x / 100, inhibPts[1].z / 100],
          [inhibPts[2].x / 100, inhibPts[2].z / 100],
        ],
        width: 3.1,
      },
    ];
    for (const g of baseGates) {
      if (g.team !== team) continue;
      const gx = (g.a.x + g.b.x) / 200,
        gz = (g.a.z + g.b.z) / 200;
      const dx = gx - x,
        dz = gz - z;
      const d = Math.hypot(dx, dz) || 1;
      secondaryPaths.push({
        pts: [
          [x + (dx / d) * 14.5, z + (dz / d) * 14.5],
          [gx, gz],
        ],
        width: 2.9,
      });
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const sp of secondaryPaths) {
      ctx.strokeStyle = '#34464f';
      ctx.lineWidth = sp.width + 0.52;
      ctx.stroke(roadPath(sp.pts));
    }
    for (const sp of secondaryPaths) {
      ctx.strokeStyle = '#6c7e86';
      ctx.lineWidth = sp.width - 0.12;
      ctx.stroke(roadPath(sp.pts));
    }
    for (const sp of secondaryPaths) paveRoadSegments(sp.pts, sp.width);

    // Three main Lane Avenues (Nexus -> Inhibitor -> T3 Gate Threshold) with golden inlaid trim
    const gateFrontCenters: [number, number][] = [
      [team === 0 ? -62.0 : 62.0, team === 0 ? 28.4 : -28.4],
      [team === 0 ? -35.22 : 35.22, team === 0 ? 35.22 : -35.22],
      [team === 0 ? -28.4 : 28.4, team === 0 ? 62.0 : -62.0],
    ];
    for (let l = 0; l < 3; l++) {
      const pts: [number, number][] = [
        [x, z],
        [inhibPts[l].x / 100, inhibPts[l].z / 100],
        [t3Pts[l].x / 100, t3Pts[l].z / 100],
        gateFrontCenters[l],
      ];
      const p = roadPath(pts);
      ctx.strokeStyle = '#34464f';
      ctx.lineWidth = 4.6 + 0.52;
      ctx.stroke(p);
      ctx.strokeStyle = '#d4b57488';
      ctx.lineWidth = 4.6 + 0.22;
      ctx.stroke(p);
      ctx.strokeStyle = '#6c7e86';
      ctx.lineWidth = 4.6 - 0.12;
      ctx.stroke(p);
      paveRoadSegments(pts, 4.6);
    }
    ctx.restore();

    // Crisp dressed curb on front walls & back retaining edges, with gilded trim along the fortified front
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#364952';
    ctx.lineWidth = 0.62;
    ctx.stroke(frontPerimeter);
    ctx.lineWidth = 0.58;
    ctx.stroke(backRetaining);
    ctx.strokeStyle = '#6c7f87c0';
    ctx.lineWidth = 0.2;
    ctx.stroke(backRetaining);
    ctx.strokeStyle = '#d7b878c4';
    ctx.lineWidth = 0.18;
    ctx.stroke(frontPerimeter);
    ctx.restore();

    // Symmetrical stepped stone stair thresholds at all 3 Lane Gates transitioning down onto the sandy roads
    const gateThresholds: { cx: number; cz: number; nx: number; nz: number }[] = [
      { cx: -62.0, cz: 28.4, nx: 0, nz: -1 },
      { cx: -35.22, cz: 35.22, nx: Math.SQRT1_2, nz: -Math.SQRT1_2 },
      { cx: -28.4, cz: 62.0, nx: 1, nz: 0 },
    ];
    const sign = team === 0 ? 1 : -1;
    for (const gt of gateThresholds) {
      const cx = gt.cx * sign,
        cz = gt.cz * sign;
      const ang = Math.atan2(gt.nz * sign, gt.nx * sign);
      ctx.save();
      ctx.translate(cx, cz);
      ctx.rotate(ang);
      for (let step = 0; step < 3; step++) {
        const w = 6.3 - step * 0.36;
        const x0 = step * 0.44 - 0.1;
        ctx.fillStyle = '#24343a99';
        ctx.fillRect(x0 + 0.38, -w * 0.5, 0.12, w);
        const slabs = 6;
        const slabH = w / slabs;
        for (let si = 0; si < slabs; si++) {
          stone(x0, -w * 0.5 + si * slabH + 0.03, 0.4, slabH - 0.06, paving);
        }
      }
      ctx.beginPath();
      ctx.moveTo(0, -3.15);
      ctx.lineTo(0, 3.15);
      stroke('#d8b878b5', 0.1);
      ctx.restore();
    }

    // Ornate Nexus circular inner plaza (matches 3D palace() rings & diamond compass flush)
    halo(x, z, 19.5, '#091f2f9a');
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
        const px = p.x / 100,
          pz = p.z / 100;
        if (j === 1) {
          // Framed Inhibitor plaza ring centered on each lane avenue
          circle(px, pz, 2.75, '#3b4e57');
          circle(px, pz, 2.55, '#687a83');
          ctx.beginPath();
          ctx.arc(px, pz, 2.38, 0, Math.PI * 2);
          stroke('#d8b878c4', 0.12);
          ctx.beginPath();
          ctx.arc(px, pz, 2.15, 0, Math.PI * 2);
          stroke(accent, 0.14);
        }
        const rad = j === 1 ? 1.85 : 2.15;
        circle(px, pz, rad + 0.14, '#546368');
        circle(px, pz, rad + 0.06, j === 1 ? '#5ea2b8' : '#b7a67d');
        circle(px, pz, rad, '#738178');
        halo(px, pz, rad + 0.05, '#192e3d');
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
    for (const rad of [1.55, 2.9, 3.1, 4.27, 4.37, 4.47, 5.34]) {
      ctx.beginPath();
      ctx.arc(f.x / 100, f.z / 100, rad, 0, 7);
      stroke('#82cbe19d', 0.046);
    }
    halo(f.x / 100, f.z / 100, 6.1, '#5de8ff66');
  }

  for (let i = 0; i < 16000; i++) {
    const x = r() * 154 - 77,
      z = r() * 154 - 77;
    circle(x, z, 0.02 + r() * 0.067, i % 2 ? '#f6eaad54' : '#0817202c');
  }

  // Soft painterly forest-floor shade, moss, and fallen leaves along Summoner's Rift walls (no harsh flat pill outline).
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
  for (const w of walls) {
    const rw = w.r / 100;
    if (w.kind === 'cliff') {
      for (let s = 1; s < w.pts.length; s++) {
        const ax = w.pts[s - 1].x / 100,
          az = w.pts[s - 1].z / 100;
        const bx = w.pts[s].x / 100,
          bz = w.pts[s].z / 100;
        const segLen = Math.hypot(bx - ax, bz - az);
        const shadeSteps = Math.max(3, Math.ceil(segLen / (rw * 0.65)));
        for (let i = 0; i <= shadeSteps; i++) {
          const t = i / shadeSteps;
          halo(ax + (bx - ax) * t, az + (bz - az) * t, rw * 1.48, '#153c35c8');
        }
        const count = Math.ceil((segLen + rw) * 2.8);
        for (let i = 0; i < count; i++) {
          const t = litter();
          const px = ax + (bx - ax) * t + (litter() - 0.5) * rw * 2.1;
          const pz = az + (bz - az) * t + (litter() - 0.5) * rw * 2.1;
          if (inCamp(px, pz)) continue;
          halo(px, pz, 0.45 + litter() * 1.2, i % 4 ? '#2847279e' : '#89a93d88');
          leaves(px, pz, 0.86, ['#eaac4478', '#bfdf5780', '#c6c65b5e', '#1e3929a0'][i % 4]);
        }
      }
    } else if (w.kind === 'rampart' || w.kind === 'alcove') {
      const path = new Path2D();
      path.moveTo(w.pts[0].x / 100, w.pts[0].z / 100);
      for (let i = 1; i < w.pts.length; i++) path.lineTo(w.pts[i].x / 100, w.pts[i].z / 100);
      ctx.strokeStyle = w.kind === 'rampart' ? '#17283496' : '#1d3b3296';
      ctx.lineWidth = rw * 2.25;
      ctx.stroke(path);
    }
  }

  // Painted neutral gilded thresholds under each Base Gate (3D gate arches & barriers carry dynamic team tint)
  for (const g of baseGates) {
    ctx.beginPath();
    ctx.moveTo(g.a.x / 100, g.a.z / 100);
    ctx.lineTo(g.b.x / 100, g.b.z / 100);
    stroke('#d9c48c66', 1.4);
  }

  // Painted lush grass beds beneath all 28 Summoner's Rift stealth Brush patches.
  // For river-centered brushes (Pixel dot, Top/Bot river entrance, Mid river side), carve a dry
  // mossy shoal island out of the water shader mask so water gently flows around the grass!
  for (const br of brushes) {
    const ax = br.a.x / 100,
      az = br.a.z / 100;
    const bx = br.b.x / 100,
      bz = br.b.z / 100;
    const mx = (ax + bx) * 0.5,
      mz = (az + bz) * 0.5;
    const bp = new Path2D();
    bp.moveTo(ax, az);
    bp.lineTo(bx, bz);
    const rb = br.r / 100;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (inRiver(mx, mz, rb + 0.6)) {
      water.save();
      water.lineCap = 'round';
      water.lineJoin = 'round';
      water.strokeStyle = 'black';
      water.lineWidth = rb * 2.15;
      water.stroke(bp);
      water.restore();
      ctx.strokeStyle = '#336c6488';
      ctx.lineWidth = rb * 2.65;
      ctx.stroke(bp);
      ctx.strokeStyle = '#7e9969cc';
      ctx.lineWidth = rb * 2.36;
      ctx.stroke(bp);
    }
    ctx.strokeStyle = '#194b2a9e';
    ctx.lineWidth = rb * 2.18;
    ctx.stroke(bp);
    ctx.strokeStyle = '#2d7635cc';
    ctx.lineWidth = rb * 1.82;
    ctx.stroke(bp);
    ctx.strokeStyle = '#4a983e9e';
    ctx.lineWidth = rb * 1.25;
    ctx.stroke(bp);
  }

  // C-shaped Baron & Dragon Pit arenas opening seamlessly into the river + trampled minor camp dens
  for (const camp of campDefs) {
    const cx = camp.x / 100,
      cz = camp.z / 100;
    if (camp.type === 'dragon' || camp.type === 'baron') {
      water.beginPath();
      water.arc(cx, cz, 5.15, 0, 7);
      water.fillStyle = 'black';
      water.fill();
      const pitCol = camp.type === 'baron' ? '#36274d' : '#583f30';
      const rimCol = camp.type === 'baron' ? '#9568d1' : '#de9a54';
      halo(cx, cz, 6.6, camp.type === 'baron' ? '#25153ea0' : '#3a2315a0');
      circle(cx, cz, 5.12, '#4d5d5f');
      circle(cx, cz, 4.92, pitCol);
      for (let i = 0; i < 240; i++) {
        const a = r() * Math.PI * 2,
          d = Math.sqrt(r()) * 4.85;
        halo(
          cx + Math.cos(a) * d,
          cz + Math.sin(a) * d,
          0.14 + r() * 0.76,
          i % 2 ? rimCol + '58' : '#141c2c88',
        );
      }
      ctx.beginPath();
      ctx.arc(cx, cz, 4.95, 0, Math.PI * 2);
      stroke(rimCol, 0.22);
      ctx.beginPath();
      ctx.arc(cx, cz, 2.7, 0, Math.PI * 2);
      stroke(rimCol + '66', 0.12);
    } else if (camp.type !== 'scuttle') {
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

export function terrain(fog: T.Texture, size: number) {
  const { c, mask, halo } = paintGround(size),
    batch = new Scenery(randomSource(3002));
  let r = randomSource(7355);
  const pick = (colors: string[]) => colors[Math.floor(r() * colors.length)];
  const foliage = ['#a7cc98', '#b5dbba', '#87b9bd', '#d1cf77', '#9fc080', '#94a997'];

  // Spatial rock registry: every crag, boulder, rampart, and alcove stone registers its exact
  // horizontal footprint here so NO fern, flower, reed, brush, or tree ever clips into a rock!
  const rocks = new Map<number, { x: number; z: number; r: number }[]>();
  const rCell = (x: number, z: number) => Math.floor(x / 8) + 64 * Math.floor(z / 8);
  function addRockFootprint(x: number, z: number, radius: number) {
    const key = rCell(x, z);
    let list = rocks.get(key);
    if (!list) rocks.set(key, (list = []));
    list.push({ x, z, r: radius });
  }
  function hitsAnyRock(x: number, z: number, plantRadius: number) {
    const cx = Math.floor(x / 8),
      cz = Math.floor(z / 8);
    for (let a = cx - 1; a <= cx + 1; a++) {
      for (let b = cz - 1; b <= cz + 1; b++) {
        const list = rocks.get(a + 64 * b);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const rock = list[i];
          const gap = rock.r + plantRadius + 0.14;
          if ((rock.x - x) ** 2 + (rock.z - z) ** 2 < gap * gap) return true;
        }
      }
    }
    return false;
  }

  // Register architectural stonework (Base Ramparts & Lane Alcoves) in rock occupancy too
  for (const w of walls) {
    if (w.kind !== 'rampart' && w.kind !== 'alcove') continue;
    const rw = w.r / 100;
    for (let s = 1; s < w.pts.length; s++) {
      const ax = w.pts[s - 1].x / 100,
        az = w.pts[s - 1].z / 100;
      const bx = w.pts[s].x / 100,
        bz = w.pts[s].z / 100;
      const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.1));
      for (let i = 0; i <= steps; i++) {
        addRockFootprint(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps, rw * 1.1);
      }
    }
  }

  // Place sculpted granite crags along Dragon & Baron C-pits in sunlit Pridefall rock tones
  const bluffs = rockBluffs();
  for (const bluff of bluffs) {
    const tints =
      bluff.kind === 'baron'
        ? ['#b8add2', '#a89dc4', '#c5badc']
        : ['#d9c4ad', '#ccb49d', '#e0ceba'];
    batch.place('crag', pick(tints), bluff.x, bluff.z, bluff.height, bluff.yaw, bluff.width, bluff.depth);
    halo(bluff.x - 0.25, bluff.z + 0.12, bluff.radius * 1.16, '#071b2496');
    addRockFootprint(bluff.x, bluff.z, bluff.radius);
  }

  // Place woodland trees first (already strictly clear of all crags and masonry walls) and
  // register every plant's horizontal footprint so stones placed afterwards never overlap any plant!
  const tint = {
    fir: ['#acdfbb', '#a0cedc', '#8abcd3', '#daf6bb', '#addeb8', '#cfe297'],
    rowan: ['#9bcf95', '#98e3be', '#ffdf92', '#bcf3be', '#8edad4', '#f9af72'],
    oak: ['#9edd96', '#b6edad', '#9cd5bf', '#ffe684', '#a6cd97', '#efd678'],
  };
  const trees = woodland();
  const plants = new Map<number, { x: number; z: number; r: number }[]>();
  function addPlantFootprint(x: number, z: number, radius: number) {
    const key = rCell(x, z);
    let list = plants.get(key);
    if (!list) plants.set(key, (list = []));
    list.push({ x, z, r: radius });
  }
  function hitsAnyPlant(x: number, z: number, radius: number) {
    const cx = Math.floor(x / 8),
      cz = Math.floor(z / 8);
    for (let a = cx - 1; a <= cx + 1; a++) {
      for (let b = cz - 1; b <= cz + 1; b++) {
        const list = plants.get(a + 64 * b);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const pl = list[i];
          const gap = pl.r + radius + 0.14;
          if ((pl.x - x) ** 2 + (pl.z - z) ** 2 < gap * gap) return true;
        }
      }
    }
    return false;
  }
  for (const t of trees) {
    batch.place(
      t.species,
      pick(tint[t.species]),
      t.x,
      t.z,
      t.height,
      r() * Math.PI * 2,
      t.width,
      t.width * (0.78 + 0.38 * r()),
    );
    halo(t.x - t.height * 0.085, t.z + t.height * 0.048, t.height * 0.49, '#071c2aa9');
    halo(t.x, t.z, t.height * 0.152, '#091b18d7');
    addPlantFootprint(t.x, t.z, t.canopy);
  }

  function stone(x: number, z: number, h: number) {
    const sx = 0.68 + r() * 0.71,
      sz = 0.71 + r() * 0.33;
    const rad = 1.08 * h * Math.max(sx, sz);
    if (hitsAnyPlant(x, z, rad) || hitsAnyRock(x, z, rad * 0.4) || inBrush(x, z, rad)) return false;
    batch.place(
      'stone',
      pick(['#b9ccdf', '#dacdc1', '#bdc4c8', '#a9bccc']),
      x,
      z,
      h,
      r() * 6,
      sx,
      sz,
    );
    halo(x - h * 0.14, z, h * 1.68, '#061826d5');
    addRockFootprint(x, z, rad);
    return true;
  }
  function shrub(x: number, z: number, h: number) {
    const rad = 0.82 * h;
    if (hitsAnyRock(x, z, rad)) return;
    batch.place('fern', pick(foliage), x, z, h, r() * 6);
    halo(x, z, h * 0.85, '#173522ae');
    addPlantFootprint(x, z, rad);
  }
  function flower(x: number, z: number, h: number) {
    const rad = 1.0 * h;
    if (hitsAnyRock(x, z, rad)) return;
    batch.place(
      'flowers',
      pick(['#ffcf49', '#ffe68f', '#fffceb', '#fffac9', '#fff9f1']),
      x,
      z,
      h,
      r() * 6,
    );
    addPlantFootprint(x, z, rad);
  }

  function thicket(x: number, z: number, sz: number) {
    if (
      inCamp(x, z, sz * 0.72) ||
      inBase(x, z, sz * 0.7) ||
      inBrush(x, z, 0.3) ||
      nearSite(x, z, sz * 0.25, 0) ||
      hitsAnyRock(x, z, 0.82 * sz)
    )
      return;
    halo(x, z, 1.84 * sz, '#173a28b7');
    shrub(x, z, sz);
    const blooming = r() < 0.23;
    // Place occasional boulder cleanly beside the thicket rather than overlapping its ferns!
    if (r() < 0.14) {
      const ang = r() * Math.PI * 2;
      const dist = sz * 1.85;
      stone(x + Math.cos(ang) * dist, z + Math.sin(ang) * dist, sz * 0.48);
    }
    for (let i = 0; i < 3; i++) {
      const dx = x + (r() - 0.5) * sz * 1.66,
        dz = z + (r() - 0.5) * sz * 1.13;
      if (blooming && i !== 0) flower(dx, dz, sz * (0.29 + r() * 0.47));
      else shrub(dx, dz, sz * (0.32 + r() * 0.45));
    }
  }

  // Understory ferns & moss hugging the forested shoulders of jungle cliff walls (never inside rocks!)
  for (const w of walls) {
    if (w.kind !== 'cliff') continue;
    const rw = w.r / 100;
    for (let s = 1; s < w.pts.length; s++) {
      const ax = w.pts[s - 1].x / 100,
        az = w.pts[s - 1].z / 100;
      const bx = w.pts[s].x / 100,
        bz = w.pts[s].z / 100;
      const segLen = Math.hypot(bx - ax, bz - az);
      const edgeCount = Math.ceil(segLen * 1.35);
      for (let i = 0; i < edgeCount; i++) {
        const t = r();
        const side = i % 2 ? 1 : -1;
        const nx = segLen ? -(bz - az) / segLen : 0;
        const nz = segLen ? (bx - ax) / segLen : 1;
        const px = ax + (bx - ax) * t + nx * side * rw * (0.72 + r() * 0.35);
        const pz = az + (bz - az) * t + nz * side * rw * (0.72 + r() * 0.35);
        thicket(px, pz, 0.54 + r() * 0.45);
      }
    }
  }

  // Outer-border understory near tall border trees (strictly clear of rocks)
  for (const { x, z } of trees) {
    if (Math.max(Math.abs(x), Math.abs(z)) > LIMIT / 100) {
      const d = Math.min(...fountains.map((f) => Math.hypot(f.x / 100 - x, f.z / 100 - z)));
      if (d > 8 && r() < 0.58) thicket(x + r() * 3 - 1.5, z + r() * 3 - 1.5, 1.15 + r() * 1.16);
    }
  }

  // Dense swaying 3D tall grass across all 30 Summoner's Rift stealth Brush patches (strictly clear of all rocks!)
  const brushTints = ['#9be083', '#b3eb84', '#7ed48f', '#c7e87a', '#85db7e'];
  for (const br of brushes) {
    const ax = br.a.x / 100,
      az = br.a.z / 100;
    const bx = br.b.x / 100,
      bz = br.b.z / 100;
    const rb = br.r / 100;
    const segLen = Math.hypot(bx - ax, bz - az);
    const nx = segLen ? -(bz - az) / segLen : 0;
    const nz = segLen ? (bx - ax) / segLen : 1;
    const tufts = Math.max(12, Math.round((segLen + rb * 2) * rb * 2.5));
    for (let i = 0; i < tufts; i++) {
      const u = r();
      const ang = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * rb * 0.92;
      const px =
        ax +
        (bx - ax) * u +
        Math.cos(ang) * rad * (segLen ? 0.55 : 1) +
        nx * (r() - 0.5) * rb * (segLen ? 1.15 : 0);
      const pz =
        az +
        (bz - az) * u +
        Math.sin(ang) * rad * (segLen ? 0.55 : 1) +
        nz * (r() - 0.5) * rb * (segLen ? 1.15 : 0);
      const sz = 0.88 + r() * 0.36;
      const wScale = 0.92 + r() * 0.32;
      const brad = 1.26 * sz * wScale;
      if (inWall({ x: px * 100, z: pz * 100 }, 30) || hitsAnyRock(px, pz, brad))
        continue;
      batch.place('brush', pick(brushTints), px, pz, sz, r() * Math.PI * 2, wScale);
      addPlantFootprint(px, pz, brad);
    }
  }

  // Scatter sunlit meadow wildflowers, boulders & river reeds separately — stones NEVER overlap shrubs/flowers!
  r = randomSource(7051);
  for (let i = 0; i < 2800; i++) {
    const x = r() * 144 - 72,
      z = r() * 144 - 72;
    const inCornerLaneOrAlcove =
      x * z > 0 &&
      (Math.hypot(Math.abs(x) - 57.5, Math.abs(z) - 57.5) < 6.8 ||
        (Math.abs(x) > 58 && Math.abs(z) > 58));
    if (
      inRiver(x, z, 1.8) ||
      inCornerLaneOrAlcove ||
      inCamp(x, z, 0.5) ||
      inBase(x, z, 1.4) ||
      inBrush(x, z, 0.4) ||
      inWall({ x: x * 100, z: z * 100 }, 40) ||
      nearSite(x, z, 0, 0)
    )
      continue;
    const d = Math.min(
      Math.abs(Math.abs(x) - 62),
      Math.abs(Math.abs(z) - 62),
      Math.abs(x + z) * 0.707,
    );
    if (d < 3.55) continue;
    const h = r() ** 2 * 0.74 + 0.29;
    // Place either a standalone meadow stone OR a fern/wildflower tuft — never both on top of each other!
    if (i % 13 === 0) {
      stone(x, z, h * 0.52);
      continue;
    }
    shrub(x, z, h);
    if (i % 4 === 0) flower(x, z, h * 1.17);
    for (let j = 0; j < 2; j++) {
      const sx = x + r() * 1.21 - 0.62,
        sz = z + r() * 1.21 - 0.62;
      if (!inRiver(sx, sz, 1.0)) shrub(sx, sz, h * (0.53 + r() * 0.33));
    }
  }
  for (let i = 0; i < 480; i++) {
    const z = r() * 92 - 46,
      side = r() > 0.5 ? 1 : -1;
    const rf = riverFrame(z);
    if (i % 7 === 0) {
      const lilyDist = (2.4 + r() * 2.0) * rf.taper;
      const lx = rf.x + rf.nx * side * lilyDist,
        lz = rf.z + rf.nz * side * lilyDist;
      if (
        Math.abs(lx + lz) < 10 ||
        !inRiver(lx, lz, -0.45) ||
        inCamp(lx, lz, 0.8) ||
        inBrush(lx, lz, 0.5) ||
        inWall({ x: lx * 100, z: lz * 100 }, 35)
      )
        continue;
      const lh = 0.56 + r() * 0.69;
      if (!hitsAnyRock(lx, lz, 0.56 * lh)) {
        batch.place('lily', '#ffffff', lx, lz, lh, r() * 6);
        addPlantFootprint(lx, lz, 0.56 * lh);
      }
      continue;
    }
    const bankDist = (6.0 + r() * 1.6) * rf.taper;
    const x = rf.x + rf.nx * side * bankDist,
      bz = rf.z + rf.nz * side * bankDist;
    if (
      Math.abs(x + bz) < 12 ||
      Math.abs(bz) > 47 ||
      inRiver(x, bz, 0.45) ||
      inCamp(x, bz, 0.8) ||
      inBrush(x, bz, 0.4) ||
      inWall({ x: x * 100, z: bz * 100 }, 35)
    )
      continue;
    if (i % 3 === 0) stone(x, bz, 0.3 + r() * 0.72);
    else {
      const rh = 0.52 + r() * 0.65;
      if (!hitsAnyRock(x, bz, 0.44 * rh)) {
        batch.place('reeds', pick(foliage), x, bz, rh, r() * 6);
        addPlantFootprint(x, bz, 0.44 * rh);
      }
    }
  }
  for (const { kind, x, z, scale } of sites) {
    const radius = (kind === 'mill' ? 2.15 : kind === 'cottage' ? 2.51 : 1.51) * scale;
    if (kind !== 'warden') halo(x, z + radius * 0.62, radius * 1.92, '#d9b570ec');
    halo(x, z, radius * 1.45, '#2b2515f2');
    halo(x, z, radius * 1.09, '#291d18fd');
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
