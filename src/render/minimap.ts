import { HZ } from '../game/commands';
import type { Unit, CampState, Game } from '../game/game';
import { heroIds, type HeroId } from '../game/heroes';
import { baseGates, brushes, MAP_HALF, MAP_SPAN, lanes, walls, type Point } from '../game/map';
import { heroArt } from './heroArt';
import { MAP_SIZE } from './surface';
import type { woodland } from './woodland';

const size = 360;
const k = size / MAP_SPAN;
const pixel = (v: number) => (v + MAP_HALF) * k;
const outline = '#0d1925';
const ally = '#49dfff',
  enemy = '#ff6163',
  self = '#b7ff57';

function crop(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement) {
  const span = (layer.width * MAP_SPAN) / (100 * MAP_SIZE);
  const edge = (layer.width - span) * 0.5;
  ctx.drawImage(layer, edge, edge, span, span, 0, 0, size, size);
}

function disk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  edge = outline,
  width = 2,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (width) {
    ctx.lineWidth = width;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.fillStyle = '#fff5bc';
  ctx.fillRect(x - r * 0.22, y - r * 0.33, r * 0.44, r * 0.54);
}

// The same crop is used for the painted terrain and dynamic fog. The canopy
// is painted once at map scale from the actual trees placed by the renderer.
export class Minimap {
  private base = document.createElement('canvas');
  private faces = new Map<HeroId, HTMLImageElement>();
  constructor(atlas: HTMLCanvasElement, trees: ReturnType<typeof woodland>) {
    const c = this.base;
    c.width = c.height = 540;
    const ctx = c.getContext('2d')!;
    ctx.scale(c.width / size, c.height / size);
    ctx.imageSmoothingQuality = 'high';
    crop(ctx, atlas);
    ctx.fillStyle = '#112d385c';
    ctx.fillRect(0, 0, size, size);
    // Preserve lane contrast when the entire arena is only 90 CSS pixels wide (smooth corners on Top/Bot).
    ctx.beginPath();
    lanes.forEach((lane, idx) => {
      ctx.moveTo(pixel(lane[0].x), pixel(lane[0].z));
      if (idx === 0 || idx === 2) {
        const s = idx === 0 ? -1 : 1;
        for (let i = 1; i <= 4; i++) ctx.lineTo(pixel(lane[i].x), pixel(lane[i].z));
        const sx = idx === 0 ? -6200 : 4550,
          sz = idx === 0 ? -4550 : 6200;
        const ex = idx === 0 ? -4550 : 6200,
          ez = idx === 0 ? -6200 : 4550;
        ctx.lineTo(pixel(sx), pixel(sz));
        ctx.quadraticCurveTo(pixel(s * 6160), pixel(s * 6160), pixel(ex), pixel(ez));
        for (let i = 6; i < lane.length; i++) ctx.lineTo(pixel(lane[i].x), pixel(lane[i].z));
      } else {
        for (const p of lane) ctx.lineTo(pixel(p.x), pixel(p.z));
      }
    });
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffe6a764';
    ctx.lineWidth = 12;
    ctx.stroke();
    // Crisp Summoner's Rift terrain silhouettes: cliff walls, C-pits, alcoves, base ramparts, and gates
    for (const w of walls) {
      ctx.beginPath();
      ctx.moveTo(pixel(w.pts[0].x), pixel(w.pts[0].z));
      for (let i = 1; i < w.pts.length; i++) ctx.lineTo(pixel(w.pts[i].x), pixel(w.pts[i].z));
      const lw = Math.max(4, w.r * 2 * k);
      ctx.strokeStyle = '#081b21';
      ctx.lineWidth = lw + 2.5;
      ctx.stroke();
      ctx.strokeStyle =
        w.kind === 'rampart'
          ? '#6f8591'
          : w.kind === 'pit'
            ? '#473c52'
            : w.kind === 'alcove'
              ? '#5b7268'
              : '#194943';
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    // Distinct Summoner's Rift stealth Brush silhouettes
    for (const br of brushes) {
      ctx.beginPath();
      ctx.moveTo(pixel(br.a.x), pixel(br.a.z));
      ctx.lineTo(pixel(br.b.x), pixel(br.b.z));
      const lw = Math.max(4.5, br.r * 2 * k);
      ctx.strokeStyle = '#153b22';
      ctx.lineWidth = lw + 1.8;
      ctx.stroke();
      ctx.strokeStyle = '#48a44a';
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    for (const tree of trees) {
      const x = pixel(tree.x * 100),
        y = pixel(tree.z * 100),
        r = tree.crown * 100 * k;
      if (x < -r || x > size + r || y < -r || y > size + r) continue;
      disk(ctx, x, y, r * 1.12, '#0b2529', outline, 0);
      disk(
        ctx,
        x,
        y - r * 0.24,
        r * 0.87,
        tree.species === 'fir' ? '#17504a' : '#2a6250',
        outline,
        0,
      );
      disk(
        ctx,
        x - r * 0.18,
        y - r * 0.52,
        r * 0.52,
        tree.species === 'fir' ? '#327365' : '#59824b',
        outline,
        0,
      );
    }
    for (const id of heroIds) {
      const image = new Image();
      image.src = heroArt[id].portrait;
      this.faces.set(id, image);
    }
  }

  private camp(ctx: CanvasRenderingContext2D, c: CampState, tick: number) {
    const x = pixel(c.x),
      y = pixel(c.z);
    if (c.aliveIds.length) {
      if (c.epic) {
        const tint = {
          elder: '#fff073',
          drake: '#ff9726',
          herald: '#ef93fe',
          baron: '#c35aff',
          standard: '#ffdd77',
        };
        diamond(ctx, x, y, 10, tint[c.stage]);
      } else if (c.buff) disk(ctx, x, y, 5.6, c.type === 'blue' ? '#54baff' : '#ff7146');
      else disk(ctx, x, y, 4, c.type === 'scuttle' ? '#60ffd7' : '#f6d876', outline, 1.5);
      return;
    }
    const left = c.respawnAt - tick;
    if (!(c.epic || c.buff) || left <= 0 || left > 60 * HZ) return;
    const r = c.epic ? 7 : 4;
    disk(ctx, x, y, r, '#2a3047', '#eee5cd7a', 1.5);
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI * (1.5 - left / (30 * HZ)));
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff1b1';
    ctx.stroke();
  }

  private hero(ctx: CanvasRenderingContext2D, u: Unit, player?: Unit) {
    const mine = u === player,
      x = pixel(u.x),
      y = pixel(u.z);
    const color = mine ? self : u.team === (player?.team ?? 0) ? ally : enemy;
    const r = mine ? 14 : 11;
    const face = this.faces.get(u.hero)!;
    disk(ctx, x, y, r, color, outline, 3);
    if (face.naturalWidth) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r - 3, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(face, x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    }
    if (mine) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(u.dz, u.dx));
      ctx.beginPath();
      ctx.moveTo(12, -5.6);
      ctx.lineTo(21, 0);
      ctx.lineTo(12, 5.6);
      ctx.lineWidth = 2;
      ctx.strokeStyle = outline;
      ctx.stroke();
      ctx.fillStyle = self;
      ctx.fill();
      ctx.restore();
    }
  }

  private route(ctx: CanvasRenderingContext2D, p: Unit) {
    if (!p.alive || !p.path.length) return;
    const color = p.attackMove ? '#ffbd61' : self;
    ctx.beginPath();
    ctx.moveTo(pixel(p.x), pixel(p.z));
    for (const v of p.path) ctx.lineTo(pixel(v.x), pixel(v.z));
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
    const end = p.path[p.path.length - 1];
    const x = pixel(end.x),
      y = pixel(end.z);
    disk(ctx, x, y, 5.2, color);
    disk(ctx, x, y, 2, outline, outline, 0);
  }

  draw(
    ctx: CanvasRenderingContext2D,
    g: Game,
    p: Unit | undefined,
    seen: Set<number>,
    mist: HTMLCanvasElement,
    center: Point,
    halfWidth: number,
    halfDepth: number,
  ) {
    const res = ctx.canvas.width / size;
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.drawImage(this.base, 0, 0, size, size);
    for (const g of baseGates) {
      ctx.beginPath();
      ctx.moveTo(pixel(g.a.x), pixel(g.a.z));
      ctx.lineTo(pixel(g.b.x), pixel(g.b.z));
      ctx.strokeStyle = g.team === (p?.team ?? 0) ? ally : enemy;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.globalAlpha = 0.42;
    crop(ctx, mist);
    ctx.globalAlpha = 1;
    for (const camp of g.camps) this.camp(ctx, camp, g.tick);
    for (const u of g.units) {
      if (!u.alive || u.kind === 'hero' || u.kind === 'monster' || !seen.has(u.id)) continue;
      const x = pixel(u.x),
        y = pixel(u.z),
        color = u.team === (p?.team ?? 0) ? ally : enemy;
      if (u.structure) {
        if (u.kind === 'tower') {
          disk(ctx, x, y, 5.8, color);
          ctx.fillStyle = outline;
          ctx.fillRect(x - 2, y - 2, 4, 4);
        } else diamond(ctx, x, y, u.kind === 'core' ? 12 : 7.5, color);
      } else disk(ctx, x, y, u.siege ? 4.3 : 3, color, outline, 1);
    }
    if (p) this.route(ctx, p);
    const x = pixel(center.x - halfWidth),
      y = pixel(center.z - halfDepth),
      w = 2 * k * halfWidth,
      h = 2 * k * halfDepth;
    ctx.fillStyle = '#fff9c61c';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#12122296';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    for (const u of g.heroes) if (u !== p && u.alive && seen.has(u.id)) this.hero(ctx, u, p);
    if (p?.alive) this.hero(ctx, p, p);
  }
}
