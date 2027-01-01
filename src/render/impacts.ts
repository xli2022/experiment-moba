import { HZ } from '../game/commands';
import type { Effect, Game, Unit, Kind } from '../game/game';
import type { HeroId } from '../game/heroes';
import { near } from '../game/map';
import { along, lerp, offset, out, Radiance, sat, up, world, type Vec } from './radiance';
import {
  arrow,
  burst,
  frost,
  ice,
  ivory,
  lotus,
  mint,
  noise,
  purple,
  rose,
  scarlet,
  sigil,
  slash,
  sun,
} from './spellArt';
import { pillar } from './enchantments';

export interface Animation extends Effect {
  start: number;
  duration: number;
  hero?: HeroId;
  monster?: Unit['monsterKind'];
  source?: Kind;
  victim?: Kind;
  friendlyVictim: boolean;
  ally: boolean;
  flurry: boolean;
  landing: boolean;
}
export const phase = (e: Animation, now: number) => sat((now - e.start) / (HZ * e.duration));

// Sample combat events once per simulation tick. The renderer never schedules
// gameplay and can skip drawing while a background match continues.
export function capture(active: Animation[], g: Game, player: Unit | undefined, seen: Set<number>) {
  const kept = active.filter((e) => phase(e, g.tick) < 1);
  const team = player?.team ?? 0;
  for (const e of g.effects) {
    const from = g.get(e.from);
    const hero = from?.kind === 'hero' ? from.hero : undefined;
    const visibleLanding =
      e.kind === 'cast' &&
      !!e.landing &&
      !(hero === 'leif' && e.value === 3) &&
      (!player || g.hasVision(player.team, e.b));
    if (!visibleLanding) {
      if (!seen.has(e.from) && !seen.has(e.to)) continue;
      // Show the impact on a visible ally without drawing a path back into fog.
      if ((e.kind === 'attack' || e.kind === 'cast') && !seen.has(e.from)) continue;
    }
    if (e.kind === 'buy' || e.kind === 'sell' || e.kind === 'blocked' || e.kind === 'inhib')
      continue;
    if (e.kind === 'gold' && player?.id !== e.from) continue;
    const target = g.get(e.to),
      victim = target?.kind;
    if (e.kind === 'spin' && e.value === 325) continue;
    const landing = !!e.landing;
    let duration = 0.62;
    if (e.kind === 'attack') duration = e.value ? e.value / HZ : hero ? 0.24 : 0.16;
    if (e.kind === 'gold') duration = 1.06;
    if (e.kind === 'hit' || e.kind === 'heal') duration = 0.74;
    if (e.kind === 'fall') duration = victim === 'hero' || victim === 'tower' ? 1.08 : 0.56;
    if (e.kind === 'objective' || e.kind === 'recall' || e.kind === 'level') duration = 0.99;
    if (e.kind === 'cast') {
      duration = hero === 'efrigid' || hero === 'bolton' || landing || e.value === 3 ? 0.78 : 0.48;
      if (hero === 'azura' && e.value === 1) duration = 0.88;
      if (hero === 'bolton' && e.value === 0 && !e.primaryCast) duration = 0.52;
    }
    kept.push({
      ...e,
      hero,
      monster: from?.monsterKind,
      source: from?.kind,
      victim,
      ally: from?.team === team,
      friendlyVictim: target?.team === team,
      flurry: !!from?.qActive,
      landing,
      duration,
      start: g.tick,
    });
  }
  return kept;
}

function attack(f: Radiance, e: Animation, t: number, at: Vec, angle: number) {
  const tower = e.source === 'tower';
  const dragon = e.monster === 'drake' || e.monster === 'elder';
  const epic = dragon || e.monster === 'baron';
  const c = dragon
    ? 0xff8021
    : e.monster === 'baron'
      ? purple
      : e.monster === 'blue'
        ? ice
        : e.ally
          ? 0x4ae2ff
          : 0xff5258;
  const a = world(e.a, tower ? 3.82 : epic ? 3.1 : e.hero ? 1.36 : 1.04);
  const b = up(at, e.victim === 'hero' ? 1.12 : e.victim === 'tower' ? 2.38 : 0.82);
  if (!e.value) {
    const r = e.hero ? 1.69 : epic || e.monster === 'red' || e.monster === 'blue' ? 2.06 : 1.04;
    const tint =
      e.hero === 'masamune' || e.hero === 'hogan'
        ? scarlet
        : e.hero === 'lancelot' || e.hero === 'leif'
          ? sun
          : c;
    const center = lerp(a, b, 0.45);
    slash(
      f,
      center,
      angle - 1.22 + 2.57 * out(t),
      r,
      1.83,
      e.hero ? 0.43 : 0.21,
      tint,
      (1 - t * t) * 0.93,
      0.97,
    );
    return;
  }
  const tint =
    e.hero === 'azura'
      ? rose
      : e.hero === 'yan'
        ? purple
        : e.hero === 'efrigid' || e.hero === 'bolton'
          ? ice
          : e.hero === 'fee'
            ? mint
            : e.hero === 'connie'
              ? sun
              : c;
  const fly = (u: number) =>
    up(lerp(a, b, u), 4 * u * (1 - u) * (tower ? 0.9 : e.hero ? 0.18 : 0.48));
  const head = fly(t);
  const scale = tower ? 1.4 : epic ? 1.28 : e.hero ? 0.86 : 0.54;
  f.pool({ ...head, y: 0.09 }, scale, tint, 0.35);
  const last = fly(sat(t - 0.3));
  f.ink.line(last, head, 0.009, tint, 0, scale * 0.29, 0.86);
  f.light.line(last, head, 0.012, tint, 0.03, scale * 0.49, 0.47);
  f.light.sprite(head, scale * 0.82, tint, 0.76);
  if (epic) {
    // Vary the path and size of each ember along the projectile's arc.
    for (let i = 0; i < 12; i++) {
      const u = (noise(i) + t * 2) % 1;
      const point = along(
        fly(sat(t - u * 0.6)),
        angle,
        0,
        (noise(21 + i) - 0.5) * u,
        u * noise(48 + i),
      );
      f.ink.sprite(point, 0.36 - 0.28 * u, c, 0.85 * (1 - u), 3, false, i + t * 4);
      f.light.sprite(point, 0.39 - 0.25 * u, dragon ? sun : rose, 1 - u);
    }
    f.star(head, 0.92, dragon ? sun : rose, 1, t * 4);
  } else if (e.hero === 'fee') {
    for (let i = e.flurry ? -2 : 0; i <= (e.flurry ? 2 : 0); i++) {
      const point = along(head, angle, -Math.abs(i) * 0.14, i * 0.37 * Math.sin(t * Math.PI));
      arrow(f, point, angle, i === 0 ? 0.64 : 0.42, false, tint);
    }
  } else {
    f.crystal(lerp(head, last, 0.48), head, scale * 0.17, c, tint, ivory);
    f.star(head, scale * 0.63, tint, 0.94, angle);
    if (tower)
      for (const side of [-1, 1]) {
        const end = along(last, angle, 0, 0.35 * side * Math.sin(t * 9));
        f.ink.line(head, end, 0.081, ivory, 1, 0.02, 0, c);
      }
  }
}

// A gold greatsword builds overhead during the windup. The tip reaches the
// target on release, with the same silhouette continuing through the impact.
export function judgment(f: Radiance, p: Vec, height: number, opacity: number) {
  const tip = up(p, height),
    guard = up(tip, 6.64);
  const a = sat(opacity);
  f.light.line(tip, guard, 0.41, 0xff740f, 0.65 * a, 1.8, 0.44 * a);
  f.ink.line(guard, up(guard, 1.54), 0.25, 0x7a3818, a, 0.2, a);
  const edge = up(guard, 0.05);
  for (const side of [-1, 1]) {
    const base = offset(guard, 0.32 * side, -0.28, 0);
    const shoulder = offset(guard, 0.46 * side, -0.95, 0);
    const waist = offset(guard, 0.24 * side, -5.18, 0);
    f.ink.quad(base, guard, tip, waist, side === 1 ? 0xff7d19 : 0xffdb6e, a);
    f.ink.tri(shoulder, base, waist, 0xffab15, a);
    for (const [s, t] of [
      [base, shoulder],
      [shoulder, waist],
      [waist, tip],
    ])
      f.ink.line(s, t, 0.08, ivory, a);
    const wing = offset(guard, side * 1.71, 0.68, 0);
    const hilt = offset(guard, side * 0.91, -0.33, 0);
    f.ink.tri(up(guard, -0.72), hilt, edge, 0xff841f, a);
    f.ink.tri(edge, hilt, wing, sun, a);
    f.ink.line(edge, wing, 0.12, ivory, a, 0.012, a);
    f.ink.tri(offset(guard, side * 0.45, -0.16, 0), up(hilt, -0.52), wing, 0xffb936, a);
    f.star(wing, 0.49, sun, a);
  }
  f.ink.line(tip, guard, 0.02, ivory, a, 0.17, a);
  f.crystal(up(guard, -0.76), up(guard, 0.58), 0.42, 0x944112, sun, ivory, a);
  f.crystal(up(guard, 1.13), up(guard, 1.99), 0.29, 0xeb601e, sun, ivory, a);
  f.crystal(
    offset(guard, 0, -0.49, 0.43),
    offset(guard, 0, 0.42, 0.43),
    0.26,
    0x871c17,
    0xfb5b11,
    ivory,
    a,
  );
  f.star(guard, 0.89, sun, a);
  f.light.sprite(guard, 1.8, sun, 0.57 * a);
}

function lightning(f: Radiance, p: Vec, t: number, seed: number, color = sun) {
  const alpha = sat(1 - t * 1.62);
  const edge = color === ice ? 0x269eff : 0xff9c14;
  let last = p;
  for (let i = 1; i <= 9; i++) {
    const next = offset(
      p,
      (noise(i + seed) - 0.58) * 1.29,
      i * 1.24,
      (noise(seed - i) - 0.5) * 0.51,
    );
    f.ink.line(last, next, 0.34, edge, alpha * 0.84);
    f.ink.line(last, next, 0.12, ivory, alpha);
    f.light.line(last, next, 0.69, color, alpha * 0.58);
    if (i % 3 === 2) {
      const elbow = offset(last, i % 2 ? -0.76 : 0.76, -0.2, 0.2);
      f.ink.line(last, elbow, 0.073, ivory, alpha);
      f.ink.line(
        elbow,
        offset(elbow, i % 2 ? -0.57 : 0.57, -0.97, 0),
        0.054,
        color,
        alpha,
        0.018,
        0.02,
      );
    }
    last = next;
  }
  f.pool(p, 2.58, color, alpha);
  f.ink.band(p, 2.1 * out(t), 0.36, color, 1 - t, 0);
  burst(f, up(p, 0.22), t, color, 2.19, 18, seed);
}

function cast(f: Radiance, e: Animation, t: number, a: Vec, b: Vec, angle: number, time: number) {
  const alpha = 1 - t * t,
    i = e.value;
  const seed = e.from + e.start;
  if (e.hero === 'lancelot') {
    if (i === 3) {
      judgment(f, b, 0.02, sat((0.83 - t) * 2.64));
      f.pool(b, 3.67, 0xff840a, alpha * 0.9);
      f.ink.band(b, 2.46 * out(t), 0.55, 0xffb41b, alpha, 0);
      sigil(f, b, 2.12, 0.24, sun, alpha);
      burst(f, up(b, 0.28), t, sun, 3.5, 30, seed);
      for (let j = 0; j < 10; j++) {
        const h = (0.58 + noise(j)) * alpha;
        const v = along(b, j * 2.4, 1.07);
        f.crystal(v, along(v, j * 2.4, h * 0.87, 0, h), 0.135, 0xe3560a, sun, ivory, alpha);
      }
    } else if (i !== 2) {
      const tint = i === 0 ? sun : ice;
      pillar(f, a, 3.8, 1.24, tint, alpha * 0.91, time);
      sigil(f, a, 1.5 * out(t), t, tint, alpha);
    }
  } else if (e.hero === 'masamune') {
    if (i === 0) {
      const r = out(sat(t * 1.89)) * 5;
      for (let j = -2; j <= 2; j++) {
        const dir = angle + j * 0.247;
        const root = up(a, 1.05),
          tip = along(root, dir, r, 0, -t * 0.42);
        f.ink.line(root, tip, 0.03, 0x5b1452, 0, 0.38, alpha, scarlet);
        f.light.line(root, tip, 0.015, scarlet, 0, 0.57, alpha * 0.5);
        const h = along(tip, dir, -0.91);
        f.crystal(h, tip, 0.175, 0x4c172e, scarlet, ivory, alpha);
        f.ink.line(h, tip, 0.09, ivory, alpha, 0.018, alpha);
        f.star(tip, 0.44, scarlet, alpha);
      }
      slash(f, up(a, 0.97), angle + 0.6, r, 1.2, 0.43, scarlet, alpha, 0.72);
    } else if (i === 1) {
      f.ink.band(a, 3.25 * out(t), 0.85, purple, alpha, 0);
    }
  } else if (e.hero === 'efrigid') {
    if (i === 1 || i === 3) frost(f, b, i === 1 ? 4.5 : 5.5, t, seed);
    else if (i === 2 && near(e.a, e.b, 1)) frost(f, b, 1.76, t, seed);
  } else if (e.hero === 'azura') {
    if (e.landing || i === 1) {
      const p = i === 1 ? a : b;
      const c = i === 1 ? mint : rose;
      const r = i === 1 ? 8 : 3.5;
      const reach = r * out(sat(t * 1.41));
      f.pool(p, reach, c, 0.45 * alpha);
      lotus(f, p, reach, 0.12 + t * 0.38, c, alpha);
      f.ink.band(p, reach, r * 0.17, c, 0.39 * alpha, 0);
      f.ink.band(p, reach, 0.05, ivory, 0.73 * alpha);
      burst(f, up(p, 0.38), t, c, r * 0.74, 22, seed);
    }
  } else if (e.hero === 'fee' && i === 0) {
    sigil(f, a, 1.9 * out(t), time, mint, alpha);
    burst(f, up(a, 0.65), t, mint, 1.74, 14, seed);
  } else if (e.hero === 'connie') {
    if (i === 0) {
      sigil(f, a, 1.95 * out(t), time * 2, sun, alpha);
      burst(f, up(a, 0.75), t, sun, 1.85, 16, seed);
    } else if (e.landing) {
      const r = i === 1 ? 3.5 : i === 2 ? 3.2 : 2.6;
      const c = i === 1 ? mint : sun;
      f.pool(b, r, c, 0.55 * alpha);
      f.ink.band(b, r * out(t), 0.42, c, alpha, 0);
      burst(f, up(b, 0.45), t, c, r * 0.85, 22, seed);
    } else if (i === 1) {
      f.ink.band(a, 2.4 * out(t), 0.36, mint, alpha, 0);
      burst(f, up(a, 0.35), t, mint, 2.1, 14, seed);
    }
  } else if (e.hero === 'leif') {
    if (i === 2 && e.landing) {
      f.pool(b, 3.6, 0xff6e1a, 0.68 * alpha);
      f.ink.band(b, 3.6 * out(t), 0.58, sun, alpha, 0);
      burst(f, up(b, 0.3), t, 0xff7020, 3.5, 26, seed);
      debris(f, b, t, 0xff7020, true, seed);
    } else if (i === 1) {
      f.ink.band(a, 2.6 * out(t), 0.45, 0xff7020, alpha, 0);
    } else if (i === 3) {
      sigil(f, a, 2.4 * out(t), time, 0xff7020, alpha);
      burst(f, up(a, 0.8), t, sun, 2.4, 18, seed);
    }
  } else if (e.hero === 'yan') {
    if (i === 0 && e.landing) {
      f.pool(b, 3.5, purple, 0.56 * alpha);
      sigil(f, b, 3.5 * out(t), -time * 2, sun, alpha, 8);
      f.ink.band(b, 3.5 * out(t), 0.45, purple, alpha, 0);
      burst(f, up(b, 0.4), t, purple, 3.1, 24, seed);
    } else if (i === 1) {
      sigil(f, a, 2.1 * out(t), -time * 4, sun, alpha, 6);
      pillar(f, a, 3.2, 1.1, purple, alpha * 0.85, time);
    } else if (i === 2) {
      sigil(f, b, 1.8 * out(t), time * 3, ice, alpha, 6);
      burst(f, up(b, 0.8), t, sun, 1.6, 12, seed);
    } else if (i === 3) {
      sigil(f, b, 2.2 * out(t), time * 1.5, sun, alpha, 8);
      pillar(f, b, 4.4, 1.35, sun, alpha * 0.9, time);
    }
  } else if (e.hero === 'hogan') {
    if (i === 1) {
      pillar(f, a, 3.4, 1.25, scarlet, alpha * 0.88, time);
      sigil(f, a, 1.8 * out(t), time, sun, alpha);
    } else if (i === 2) {
      lightning(f, b, t, seed, sun);
    } else if (i === 3) {
      f.pool(a, 3.2, scarlet, 0.7 * alpha);
      f.ink.band(a, 3.2 * out(t), 0.55, scarlet, alpha, 0);
      pillar(f, a, 4.8, 1.45, scarlet, alpha * 0.95, time);
      burst(f, up(a, 0.6), t, sun, 3.1, 24, seed);
    }
  } else if (e.hero === 'bolton') {
    if (i === 0 && !e.primaryCast) {
      // Q2 Arcanopulse blinding piercing lightning beam from a to b!
      const s = up(a, 1.15),
        end = up(b, 1.15);
      f.light.line(s, end, 1.45, ice, alpha * 0.72, 1.45, alpha * 0.72);
      f.ink.line(s, end, 0.64, 0x229eff, alpha * 0.9, 0.64, alpha * 0.9);
      f.ink.line(s, end, 0.24, ivory, alpha, 0.24, alpha);
      for (let k = 0; k < 6; k++) {
        const u = k / 5;
        const mid = offset(lerp(s, end, u), (noise(seed + k) - 0.5) * 0.7, 0.15, (noise(k) - 0.5) * 0.7);
        f.star(mid, 0.85, ice, alpha);
      }
      burst(f, end, t, ice, 2.2, 16, seed);
    } else if (e.landing && (i === 1 || i === 3)) {
      lightning(f, b, t, seed, ice);
      const r = i === 1 ? 2.75 : 2.0;
      f.ink.band(b, r * out(t), 0.35, ice, alpha, 0);
    } else if (i === 0 || i === 3) {
      sigil(f, a, (i === 3 ? 2.4 : 1.7) * out(t), time * 2, ice, alpha, 8);
      pillar(f, a, 3.6, 1.15, ice, alpha * 0.82, time);
    }
  }
  if (!e.landing && t < 0.48) {
    const tint =
      e.hero === 'azura'
        ? rose
        : e.hero === 'yan'
          ? purple
          : e.hero === 'masamune' || e.hero === 'hogan'
            ? scarlet
            : e.hero === 'lancelot' || e.hero === 'leif' || e.hero === 'connie'
              ? sun
              : ice;
    f.star(along(up(a, 1.38), angle, 0.74), 1.05, tint, 1 - t / 0.48);
  }
}

function debris(f: Radiance, p: Vec, t: number, c: number, large: boolean, seed: number) {
  for (let i = 0; i < (large ? 22 : 7); i++) {
    const d = noise(seed + i);
    const size = (0.08 + d * 0.21) * (1 - t * t) * (large ? 1 : 0.58);
    const h = (1 - t) * (0.32 + 3.58 * t) * (large ? 2 : 1) * d;
    const point = along(p, 2.4 * i + seed, (0.24 + d) * out(t) * (large ? 2.7 : 1.26), 0, h);
    const dir = t * 12 + i;
    f.crystal(
      along(point, dir, -size),
      along(point, dir, size, 0, size),
      size * 0.58,
      0x442c43,
      i % 2 ? c : 0x87766b,
      ivory,
      1 - t * t,
    );
  }
}

export function impact(f: Radiance, e: Animation, t: number, now: number, target: Vec) {
  const a = world(e.a),
    b = world(e.b);
  const alpha = 1 - t * t,
    time = now / HZ;
  const angle = Math.atan2(b.z - a.z, b.x - a.x);
  const seed = e.start * 2 + e.from + e.to * 3;
  const color = e.ally ? 0x59dfff : 0xff5969;
  switch (e.kind) {
    case 'cast':
      cast(f, e, t, a, b, angle, time);
      break;
    case 'attack':
      attack(f, e, t, target, angle);
      break;
    case 'hit': {
      if (t > 0.54) break;
      const c =
        e.hero === 'fee' || e.hero === 'efrigid' || e.hero === 'bolton'
          ? ice
          : e.hero === 'azura'
            ? rose
            : e.hero === 'yan'
              ? purple
              : e.hero === 'lancelot' || e.hero === 'leif' || e.hero === 'connie'
                ? sun
                : e.hero === 'masamune' || e.hero === 'hogan'
                  ? scarlet
                  : color;
      const big = e.value >= 140 || e.crit;
      const p = up(b, e.victim === 'tower' ? 1.96 : e.victim === 'hero' ? 1.24 : 0.88);
      const intensity = big ? 1.8 : e.hero ? 1.19 : 0.75;
      burst(f, p, t / 0.54, c, intensity, big ? 12 : e.hero ? 6 : 3, seed);
      if (big && e.hero === 'fee' && e.dmgType === 'magic') frost(f, b, 2.5, t / 0.54, seed);
      if (big && e.hero === 'masamune' && e.dmgType === 'magic') {
        const fade = 1 - t / 0.54;
        for (const side of [-1, 1]) {
          const start = offset(p, -1.64, -0.82 * side, 0);
          const end = offset(p, 1.64, 0.82 * side, 0);
          f.ink.line(start, end, 0.38, scarlet, 0, 0.12, fade);
          f.ink.line(start, end, 0.04, ivory, fade, 0.09, fade);
        }
      }
      break;
    }
    case 'spin':
      f.ink.band(b, 4.5 * out(t), 0.48, sun, alpha, 0);
      slash(f, up(b, 0.65), time * 13, 4.5, 4.5, 0.67, sun, alpha, 0.44);
      break;
    case 'heal':
      if (e.value > 0) {
        f.pool(b, 1.56, mint, 0.4 * alpha);
        for (let i = 0; i < 3; i++) {
          const p = along(b, i * 2.4 + seed, 0.87, 0, t * 1.74 + 0.39);
          f.star(p, 0.48, mint, alpha);
          f.ink.line(p, up(p, -0.36), 0.045, mint, alpha, 0.016, 0);
        }
      }
      break;
    case 'smite':
      lightning(f, b, t, seed);
      break;
    case 'fall':
      if (e.victim === 'hero') {
        const c = e.friendlyVictim ? ice : 0xff595c;
        pillar(f, b, 9.1, 1.05, c, alpha, time);
        f.star(up(b, t * t * 6 + 0.67), 1.37, c, alpha);
        f.ink.band(b, 2.05 * out(t), 0.33, c, alpha, 0);
      } else {
        const large = e.victim === 'tower' || e.victim === 'core' || e.victim === 'inhibitor';
        debris(f, b, t, color, large, seed);
        burst(
          f,
          up(b, large ? 1.5 : 0.34),
          t,
          large ? sun : color,
          large ? 3.75 : 1.25,
          large ? 32 : 7,
          seed,
        );
        if (large)
          for (let i = 0; i < 6; i++) {
            const p = along(b, i * 2.4, t * 1.82, 0, 0.56 + 2 * t);
            f.ink.sprite(p, 1.61 + t, 0x645364, alpha * 0.49, 3, false, i + t);
          }
      }
      break;
    case 'plate':
    case 'objective':
    case 'level':
    case 'recall':
    case 'spawn':
    case 'stasis': {
      const size = e.kind === 'objective' ? 4.8 : e.kind === 'plate' ? 2.43 : 1.89;
      const c = e.kind === 'spawn' || e.kind === 'recall' ? color : sun;
      if (e.kind === 'spawn' && e.source === 'monster') {
        f.ink.band(b, 1.45 * out(t), 0.34, sun, alpha * 0.58, 0);
        break;
      }
      sigil(f, b, size * out(t), t * 0.5, c, alpha, 6);
      pillar(f, b, size * 2.8, size * 0.66, c, alpha * 0.82, time);
      if (e.kind === 'level')
        for (let j = 0; j < 3; j++) {
          const tip = offset(b, 0, 1.3 + 2.1 * out(t) - j * 0.38, 0.98);
          for (const x of [-0.41, 0.41])
            f.ink.line(tip, offset(tip, x, -0.36, 0), 0.16, ivory, alpha, 0.046, alpha, sun);
        }
      break;
    }
    case 'gold':
      f.star(up(b, 1.5 + 1.5 * out(t)), 0.5, sun, alpha);
      break;
  }
}
