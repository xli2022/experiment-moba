import type { Shape } from '../game/heroes';
import type { Unit } from '../game/units';
import type { Point } from '../game/map';
import { tau } from './radiance';

type Screen = { x: number; y: number };

// Draw in world units, including the 4:5 foreshortening of the battlefield.
// The dark key line keeps the boundary readable over sand and spell emission.
export function guide(
  ctx: CanvasRenderingContext2D,
  x: Screen,
  scale: number,
  from: Point,
  to: Point,
  shape: Shape,
  radius: number,
  tint: string,
  caster: Unit,
  time: number,
  progress?: number,
) {
  const d = Math.hypot(to.x - from.x, to.z - from.z) / 100;
  const angle = Math.atan2(to.z - from.z, to.x - from.x);
  const casting = progress !== undefined;
  const cone = shape === 'cone';
  const volley = caster.hero === 'fee';
  const spread = volley ? 0.38 : 0.56;
  const px = 1 / scale;
  const r = radius / 100;
  ctx.save();
  ctx.translate(x.x, x.y);
  ctx.scale(scale, scale * 0.8);
  ctx.rotate(angle);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function outline() {
    ctx.lineWidth = 4 * px;
    ctx.strokeStyle = '#08163066';
    ctx.stroke();
    ctx.lineWidth = 1.7 * px;
    ctx.strokeStyle = tint;
    ctx.stroke();
  }
  function chevron(x: number, r: number, alpha: number) {
    ctx.beginPath();
    ctx.moveTo(x - r, -r);
    ctx.lineTo(x, 0);
    ctx.lineTo(x - r, r);
    ctx.lineWidth = px * 2.3;
    ctx.strokeStyle = tint;
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * alpha;
    ctx.stroke();
    ctx.globalAlpha = base;
  }
  if (shape === 'self' || shape === 'circle' || shape === 'target') {
    ctx.translate(d, 0);
    const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    wash.addColorStop(0, tint + '09');
    wash.addColorStop(0.72, tint + '1c');
    wash.addColorStop(1, tint + '5b');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, tau);
    ctx.fill();
    outline();
    if (casting) {
      ctx.beginPath();
      ctx.arc(0, 0, r * progress, 0, tau);
      ctx.lineWidth = 0.065;
      ctx.stroke();
    } else
      for (let i = 0; i < 4; i++) {
        ctx.rotate(tau / 4);
        chevron(r + 0.06, 0.18, 0.94);
      }
  } else if (d > 0.05) {
    const wash = ctx.createLinearGradient(0, 0, d, 0);
    wash.addColorStop(0, tint + '08');
    wash.addColorStop(0.54, tint + '36');
    wash.addColorStop(1, tint + '67');
    ctx.fillStyle = wash;
    ctx.beginPath();
    if (cone) {
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, d, -spread, spread);
      ctx.closePath();
    } else {
      ctx.moveTo(0, -r);
      ctx.lineTo(d, -r);
      ctx.arc(d, 0, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(0, r);
    }
    ctx.fill();
    outline();
    if (cone) {
      const n = volley ? 5 + Math.max(1, caster.ranks[1]) : 4;
      ctx.lineWidth = px;
      ctx.strokeStyle = tint + '99';
      for (let i = 0; i <= n; i++) {
        const a = spread * ((i * 2) / n - 1);
        const co = Math.cos(a),
          si = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo((d - 0.33) * co, (d - 0.33) * si);
        ctx.lineTo(d * co, d * si);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, d * (progress ?? (volley ? 0.93 : 0.72)), -spread, spread);
      ctx.lineWidth = 1.38 * px;
      ctx.stroke();
    } else if (casting) {
      ctx.fillStyle = tint + '42';
      ctx.fillRect(0, -r, d * progress, r * 2);
    }
    ctx.beginPath();
    ctx.moveTo(0.18, 0);
    ctx.lineTo(d, 0);
    ctx.strokeStyle = tint + 'c0';
    ctx.lineWidth = 1.15 * px;
    ctx.setLineDash([0.23, 0.17]);
    ctx.lineDashOffset = -time * 1.62;
    ctx.stroke();
    ctx.setLineDash([]);
    const width = cone ? 0.36 : Math.min(r * 0.65, 0.43);
    chevron(d - 0.09, width, 1);
    if (!casting) chevron(d - 0.46, width, 0.64 + 0.25 * Math.sin(time * 5));
  }
  ctx.restore();
}
