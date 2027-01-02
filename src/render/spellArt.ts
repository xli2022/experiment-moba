import { HZ } from '../game/commands';
import type { Missile } from '../game/game';
import type { HeroId } from '../game/heroes';
import { towards } from '../game/map';
import { Radiance, along, lerp, out, sat, tau, up, world, type Vec } from './radiance';

export const ice = 0x69ebff,
  sun = 0xffbb37,
  rose = 0xff72cd,
  scarlet = 0xff413b;
export const ivory = 0xfffbe5,
  mint = 0x62ffce,
  purple = 0xc084ff;

// Carry the same colour from the windup through the projectile to contact.
export const heroTint: Record<HeroId, number> = {
  azura: rose,
  bolton: ice,
  connie: sun,
  efrigid: ice,
  fee: mint,
  hogan: scarlet,
  lancelot: sun,
  leif: 0xff8023,
  masamune: scarlet,
  yan: purple,
};

// Stable variation across frames and pauses, independent of gameplay.
export const noise = (i: number) => {
  const n = Math.sin(i * 42.751 + 2.928) * 3481.165;
  return n - Math.floor(n);
};

export function burst(
  f: Radiance,
  p: Vec,
  t: number,
  tint: number,
  radius: number,
  count: number,
  seed: number,
) {
  const a = 1 - t;
  if (a <= 0) return;
  const bright = sat(1 - t * 2.6);
  if (count > 4) f.flare(p, Math.min(2.3, radius * 1.25), tint, bright, seed);
  else f.star(p, radius * 0.63, tint, bright, seed);
  if (f.reducedMotion) count = Math.ceil(count / 3);
  for (let i = 0; i < count; i++) {
    const d = noise(i + seed),
      angle = 2.4 * i + seed;
    const r = radius * (0.42 + d * 0.7);
    const pos = (u: number) =>
      along(p, angle, r * out(u), 0, r * u * (1.05 + noise(seed - i) * 0.91 - u * 1.9));
    const head = pos(t);
    const w = (0.052 + 0.071 * d) * a * Math.min(1.25, radius);
    const tail = pos(Math.max(0, t - 0.18 * a));
    f.ink.line(tail, head, 0.008, tint, 0.2 * a, w, 1 - t * t, ivory);
    f.light.sprite(head, w * 4.2, tint, 0.78 * a);
    if (i % 4 === 0) f.star(head, w * 5.4, tint, a, angle);
    else if (count > 6 && i % 3 === 0)
      f.ink.line(head, along(head, angle, w * 1.55, 0, w), w, ivory, a, 0, a, tint);
  }
}

// Thin branching seams spread from a heavy landing, then cool from the tips.
export function fracture(f: Radiance, p: Vec, r: number, c: number, t: number, seed: number) {
  const fade = sat((1 - t) * 1.55);
  const reach = r * out(sat(t * 3.7));
  if (!fade || !reach) return;
  for (let i = 0; i < 8; i++) {
    const k = i * 9 + seed;
    const angle = (i * tau) / 8 + 0.48 * noise(k);
    const d = reach * (0.56 + 0.44 * noise(k + 1));
    let last = p;
    for (let j = 1; j <= 4; j++) {
      const width = 0.042 * (5 - j);
      const next = along(p, angle, (d * j) / 4, d * 0.23 * (noise(k + 1 + j) - 0.5));
      f.ink.line(last, next, width * 1.58, 0x281a39, fade * 0.86, width * 1.05, fade * 0.64);
      f.ink.line(last, next, width * 0.84, c, fade, width * 0.58, fade * 0.65, ivory);
      if (j === 2) {
        const fork = along(next, angle + (i % 2 ? 0.83 : -0.83), d * 0.32);
        f.ink.line(next, fork, 0.07, c, fade, 0.005, 0.1);
      }
      last = next;
    }
  }
}

// A rolling cone of hot gas. Each tongue curls upward as the blast slows.
export function flames(f: Radiance, p: Vec, angle: number, range: number, time: number) {
  const clock = f.reducedMotion ? 0 : time;
  const floor = { ...p, y: 0.1 };
  f.ink.sprite(
    along(floor, angle, range * 0.59),
    range * 0.69,
    0x971c06,
    0.45,
    3,
    true,
    -angle,
    0.75,
  );
  f.pool(along(floor, angle, range * 0.42), range * 0.86, 0xff660b, 0.75);
  for (const i of [-2, 2, -1, 1, 0]) {
    const a = angle + i * 0.18;
    const phase = i * 2.36 + clock * 7.3;
    const reach = range * (1.03 - 0.07 * Math.abs(i) + Math.sin(phase) * 0.06);
    const path = [];
    for (let j = 0; j <= 8; j++) {
      const u = j / 8;
      const wave = Math.sin(phase - u * 7.5);
      path.push(along(p, a, u * reach, u * 0.18 * wave, u * u * (0.58 + 0.46 * wave)));
    }
    f.ink.stream(path, 0.45, 2.15, i % 2 ? 0xff6005 : 0xff4004, 0.94, true);
  }
  f.flare(p, 1.2, sun, 0.86);
  if (f.reducedMotion) return;
  for (let i = 0; i < 27; i++) {
    const t = (noise(i) + time * (0.92 + noise(i + 5))) % 1;
    const dir = angle + (noise(i + 14) - 0.5) * 1.04;
    const at = along(p, dir, range * (0.32 + t * 0.7), 0, t * t * (0.2 + noise(i + 9) * 1.55));
    const a = Math.sin(t * Math.PI);
    f.ink.line(along(at, dir, -0.23, 0, -0.16 * t), at, 0.018, scarlet, 0, 0.086, a, ivory);
    f.light.sprite(at, 0.34, 0xff8e12, a);
  }
}

// A crescent with a tapered point and a fading wake, tilted through the strike.
export function slash(
  f: Radiance,
  p: Vec,
  angle: number,
  r: number,
  sweep: number,
  width: number,
  tint: number,
  alpha: number,
  tilt = 0,
) {
  const n = Math.ceil(8 + Math.abs(sweep) * 6);
  function section(t: number) {
    const a = angle - sweep * (1 - t);
    const intensity = Math.sin(Math.PI * t) ** 0.7;
    const radius = r * (0.87 + 0.13 * Math.sin(t * Math.PI * 0.8));
    const v = up(p, tilt * (t - 0.5));
    return {
      edge: along(v, a, radius),
      lip: along(v, a, radius - width * intensity * 0.21),
      base: along(v, a, radius - width * intensity),
      alpha: alpha * sat(t * 3),
    };
  }
  let last = section(0);
  for (let i = 1; i <= n; i++) {
    const next = section(i / n),
      a = next.alpha;
    f.ink.quad(last.lip, next.lip, next.base, last.base, tint, a, 0.025);
    f.ink.quad(last.edge, next.edge, next.lip, last.lip, ivory, a, a * 0.82, tint);
    f.light.line(last.lip, next.lip, width * 0.32, tint, 0.26 * a);
    if (width >= 0.4) {
      const glow = Math.sin((i / n) * Math.PI) * a;
      f.light.sprite(next.lip, width * 1.13, tint, glow * 0.38);
      if (i > n * 0.38)
        f.ink.line(last.base, next.base, 0.035, ivory, glow * 0.58, 0.04, glow * 0.64);
    }
    last = next;
  }
  if (width >= 0.4) f.flare(last.edge, width * 1.72, tint, alpha, angle);
  else f.star(last.edge, width * 0.88, tint, alpha, angle);
}

// The diamond and compass marks echo the brass inlay on the bridges.
export function sigil(
  f: Radiance,
  p: Vec,
  r: number,
  angle: number,
  tint: number,
  alpha: number,
  count = 8,
) {
  f.ink.band(p, r, 0.05, tint, alpha);
  f.ink.band(p, r, r * 0.21, tint, 0.18 * alpha, 0);
  for (let i = 0; i < count; i++) {
    const a = angle + (tau * i) / count;
    const size = Math.min(0.48, r * 0.14) * (i % 2 === 0 ? 1 : 0.64);
    const left = along(p, a, r, -size * 0.41),
      right = along(p, a, r, size * 0.41);
    f.ink.tri(left, right, along(p, a, r + size * 0.56), ivory, alpha);
    f.ink.tri(left, right, along(p, a, r - size), tint, alpha, 0.45 * alpha);
    f.ink.band(
      p,
      r * 0.91,
      0.026,
      tint,
      alpha * 0.82,
      alpha * 0.82,
      a + 0.95 / count,
      (tau - 1.9) / count,
      10,
    );
  }
}

export function lotus(f: Radiance, p: Vec, r: number, angle: number, c: number, alpha: number) {
  for (let i = 0; i < 8; i++) {
    const a = angle + (i * tau) / 8;
    const scale = i % 2 === 0 ? 1 : 0.74;
    const tip = along(p, a, r * scale, 0, r * 0.15 * scale);
    for (const side of [-1, 1]) {
      let last = p;
      for (let j = 1; j <= 9; j++) {
        const u = j / 9;
        const next = along(
          p,
          a,
          u * r * scale,
          side * Math.sin(u * Math.PI) * r * 0.164,
          r * 0.15 * scale * u * u * u,
        );
        f.ink.tri(last, next, lerp(p, tip, 0.45), c, 0.23 * alpha, 0.02 * alpha);
        f.ink.line(
          last,
          next,
          0.045,
          c,
          alpha * (0.28 + u * 0.68),
          0.048,
          alpha * (0.32 + u * 0.66),
          ivory,
        );
        last = next;
      }
    }
    f.star(tip, Math.min(0.46, r * 0.17), c, alpha, a);
  }
}

export function frost(f: Radiance, p: Vec, r: number, t: number, seed: number, alpha = 1) {
  const a = alpha * sat((1 - t) * 2.4),
    reach = r * out(sat(t * 2.7));
  f.pool(p, r * 1.48, ice, 0.44 * a);
  f.wave(p, reach, ice, a, seed);
  f.ink.band(p, reach, 0.16, 0xbcefff, a, 0);
  for (let i = 0; i < 12; i++) {
    const angle = (i * tau) / 12 + seed;
    const end = along(p, angle, reach * (i % 2 ? 0.7 : 1));
    const joint = lerp(p, end, 0.32);
    f.ink.line(p, joint, 0.148, ice, 0.28 * a, 0.078, 0.77 * a);
    f.ink.line(joint, end, 0.078, ice, 0.77 * a, 0.032, a, ivory);
    if (i % 2 === 0)
      for (const side of [-1, 1]) {
        const start = lerp(p, end, 0.64);
        f.ink.line(
          start,
          along(start, angle + side * 0.75, reach * 0.24),
          0.066,
          ice,
          a,
          0.02,
          a,
          ivory,
        );
      }
    for (let j = 0; j < 2; j++) {
      const v = noise(i * 7 + j + seed);
      const lift = sat((t - 0.075 * v - 0.05 * j) * 7);
      if (lift <= 0) continue;
      const dir = angle + j * 0.24;
      const root = along(p, dir, r * (0.68 + 0.22 * v));
      const h = (0.83 + v * 1.26) * (j ? 0.63 : 1) * Math.sin(lift * 1.76) * sat(2.4 * (1 - t));
      f.crystal(root, along(root, dir, h * 0.56, 0, h), h * 0.19, 0x234bbf, 0x1fcfff, 0xddffff, a);
      f.light.sprite(up(root, h * 0.45), h * 0.82, ice, a * 0.6);
    }
  }
}

// The swept wings and tail are built around the flight direction. The same
// small feather motif hovers above the scouting area after a hawk lands.
export function wings(
  f: Radiance,
  p: Vec,
  angle: number,
  r: number,
  beat: number,
  c: number,
  alpha = 1,
) {
  for (const side of [-1, 1]) {
    const wrist = along(p, angle, r * 0.08, r * 0.44 * side, r * 0.15);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const tip = along(
        p,
        angle,
        -r * (0.18 + 0.6 * t),
        side * r * (1 - 0.53 * t),
        r * beat * (1 - t * 0.72),
      );
      const joint = along(p, angle, -r * (0.14 + 0.4 * t), r * 0.26 * side, r * 0.1);
      f.ink.tri(wrist, joint, tip, c, alpha * 0.88, alpha);
      f.ink.line(wrist, tip, r * 0.074, ivory, alpha, 0.008, alpha * 0.7);
    }
    f.ink.line(p, wrist, r * 0.16, c, alpha, r * 0.14, alpha, ivory);
    f.ink.tri(p, up(wrist, 0.05), along(p, angle, -r * 0.45), ivory, alpha, alpha * 0.36);
  }
}

export function arrow(f: Radiance, p: Vec, angle: number, r: number, glacial: boolean, c: number) {
  const back = along(p, angle, -1.74 * r);
  f.ink.line(back, p, r * 0.05, c, 0.75, r * 0.072, 1, ivory);
  for (const side of [-1, 1]) {
    const tip = along(p, angle, 0.39 * r);
    const barb = along(p, angle, -0.59 * r, 0.32 * r * side);
    f.ink.tri(tip, barb, along(p, angle, -0.28 * r), side === 1 ? 0x1576aa : 0xb8fdff);
    f.ink.line(barb, along(p, angle, -0.28 * r), 0.052 * r, 0x123886, 0.91, 0.038 * r, 0.73);
    f.ink.line(tip, barb, 0.048 * r, ivory, 1, 0.023 * r, 0.65);
    const tail = along(p, angle, -1.65 * r, 0.13 * r * side);
    f.ink.tri(back, along(p, angle, -1.07 * r), tail, c, 0.94, 0.55);
    if (glacial) {
      f.crystal(
        along(p, angle, -0.2 * r),
        along(p, angle, -0.96 * r, 0.49 * r * side),
        r * 0.118,
        0x155199,
        0x12d6fd,
        ivory,
      );
      f.ink.line(barb, along(p, angle, -0.41 * r), 0.063 * r, sun);
    }
  }
  if (glacial)
    f.crystal(
      along(p, angle, -0.69 * r),
      along(p, angle, 0.33 * r),
      r * 0.17,
      0x2476e5,
      0x4fffff,
      0xf6fffe,
    );
  f.star(p, r * 0.51, c, 0.69, angle);
}

export function shuriken(f: Radiance, p: Vec, r: number, angle: number, alpha = 1) {
  for (let i = 0; i < 4; i++) {
    const a = angle + (i * tau) / 4;
    const tip = along(p, a, r, 0, 0.09);
    const back = along(p, a + 0.95, r * 0.5);
    f.ink.tri(p, back, tip, 0x281b46, alpha);
    f.ink.tri(p, along(p, a - 0.59, r * 0.4), tip, scarlet, alpha);
    f.ink.line(back, tip, r * 0.072, 0xffab52, alpha, r * 0.015, alpha, ivory);
  }
  f.ink.band(up(p, 0.1), r * 0.22, r * 0.11, sun, alpha);
  f.light.sprite(p, r * 1.4, scarlet, alpha * 0.66);
}

function forgeRam(f: Radiance, p: Vec, angle: number, redirected: boolean, time: number) {
  const hot = redirected ? sun : 0xff6816;
  const rock = 0x512134;
  const crown = along(p, angle, 0.21, 0, 0.64);
  const nose = along(p, angle, 1.39, 0, -0.25);
  const beat = f.reducedMotion ? 0 : Math.sin(time * 15) * 0.14;
  for (const side of [-1, 1]) {
    // A pair of trailing jets beneath the curled horns.
    const jet = [crown];
    for (let i = 1; i <= 6; i++) {
      const u = i / 6;
      jet.push(along(crown, angle, -u * 3.4, side * u * (1.27 + beat), u * (0.52 + beat)));
    }
    f.ink.stream(jet, 1.14, 0.61, hot, 0.9, true);
  }
  f.crystal(along(p, angle, -1.8), nose, 1.03, rock, 0x99280f, hot, 1, 0.56);
  for (const side of [-1, 1]) {
    const cheek = along(p, angle, 0.15, side * 0.75, -0.23);
    const brow = along(crown, angle, 0.04, side * 0.65);
    f.ink.tri(cheek, brow, nose, rock);
    f.ink.tri(brow, crown, nose, side > 0 ? 0xf0500a : 0xa32709);
    const eye = along(p, angle, 0.89, side * 0.32, 0.22);
    f.ink.line(brow, eye, 0.26, hot, 1, 0.07, 1, ivory);
    f.star(eye, 0.39, sun);
    const horn = [
      crown,
      along(crown, angle, -0.61, side * 0.74, 0.47),
      along(crown, angle, -0.4, side * 1.37, 0.39),
      along(crown, angle, 0.43, side * 1.53, 0.13),
      along(crown, angle, 1.21, side * 0.92, 0.52),
    ];
    for (let j = 1; j < horn.length; j++) {
      const a = horn[j - 1],
        b = horn[j];
      const w = 0.16 * (5 - j);
      f.ink.line(a, b, w, rock, 1, w - 0.16);
      f.ink.line(a, b, w * 0.76, j < 3 ? hot : sun, 1, w - 0.16, 1, j < 2 ? hot : ivory);
      f.ink.line(a, b, 0.063, ivory, 0.88, 0.03);
    }
    f.star(horn[4], 0.67, hot);
  }
  f.crystal(crown, nose, 0.22, 0xeb4714, sun, ivory);
  f.light.sprite(crown, 1.54, hot, 0.49);
}

// Keep shadows and landing zones on the floor even for lobbed projectiles.
export function projectile(f: Radiance, m: Missile, now: number, dt: number, hostile = false) {
  const kind = m.kind;
  const ram = kind === 'forgeRamIn' || kind === 'forgeRamOut';
  const head = towards(m.head, m.b, Math.round((dt * m.speed) / HZ));
  const homing = kind === 'forgeRamIn' || kind === 'explosiveCharge' || kind === 'busterShot';
  const liveDir = homing && (m.b.x !== m.head.x || m.b.z !== m.head.z);
  const angle = Math.atan2(
    liveDir ? m.b.z - m.head.z : m.b.z - m.a.z,
    liveDir ? m.b.x - m.head.x : m.b.x - m.a.x,
  );
  const time = now / HZ,
    traveled = (m.traveled + (dt * m.speed) / HZ) / 100;
  const progress = sat((traveled * 100) / Math.max(m.maxRange, 1));
  const base = world(head);
  const tint =
    kind === 'shuriken'
      ? scarlet
      : kind === 'highNote' || kind === 'encore'
        ? rose
        : kind === 'beatDrop' || kind === 'timeBomb'
          ? purple
          : kind === 'hawk' || kind === 'explosiveCharge' || kind === 'busterShot'
            ? sun
            : kind === 'volcanicFissure' || ram
              ? 0xff7020
              : kind === 'undertowAxe'
                ? mint
                : ice;
  const height =
    kind === 'hawk'
      ? 2.74
      : kind === 'highNote' || kind === 'timeBomb'
        ? 1.05 + Math.sin(Math.PI * progress) * 2.35
        : kind === 'volcanicFissure'
          ? 0.25
          : ram
            ? 1.35
            : 1.14;
  const p = world(head, height);
  const big = ram || kind === 'encore' || kind === 'crystalArrow' || kind === 'busterShot';
  const small = kind === 'volley' || kind === 'iceShardShatter' || kind === 'explosiveCharge';
  const len = Math.min(traveled, big ? 6.45 : small ? 3.7 : 3.9);
  const size = big ? 1.7 : small ? 0.53 : 1;
  f.ink.sprite(base, size * 0.84, 0x101734, 0.32, 1, true);
  f.pool(base, 1.48 * size, tint, small ? 0.18 : 0.38);
  if (hostile && kind !== 'hawk') {
    // Keep the spell palette, with a warm leading edge on enemy shots.
    const r = Math.max(0.4, m.radius / 100);
    const point = kind === 'highNote' || kind === 'timeBomb' ? world(m.b) : base;
    f.ink.band(point, r + 0.08, 0.11, 0xff532c, 0.96, 0.7, angle - 1.35, 2.7);
    f.ink.band(point, r + 0.12, 0.035, 0xffd68c, 0.89, 0.8, angle - 1.12, 2.24);
  }
  const trail =
    kind === 'encore' || kind === 'highNote' || kind === 'timeBomb'
      ? 0xb832db
      : kind === 'hawk' ||
          kind === 'explosiveCharge' ||
          kind === 'busterShot' ||
          kind === 'volcanicFissure' ||
          ram
        ? 0xff7020
        : kind === 'shuriken'
          ? 0xff2515
          : kind === 'undertowAxe'
            ? 0x26c6b8
            : 0x137aff;
  const lob = kind === 'highNote' || kind === 'timeBomb';
  const wake = (u: number, side = 0, lift = 0) => {
    const progress = sat(((traveled - u * len) * 100) / Math.max(1, m.maxRange));
    const dy = lob ? 1.05 + Math.sin(progress * Math.PI) * 2.35 - height : 0;
    return along(p, angle, -len * u, side, dy + lift);
  };
  const spine = Array.from({ length: small ? 3 : 9 }, (_, i) => wake(i / (small ? 2 : 8)));
  f.ink.stream(spine, size * 0.96, size * (ram ? 1.41 : 0.08), trail, 0.92, ram);
  f.light.stream(spine, size * 1.65, size * 0.2, tint, 0.52);
  f.light.sprite(p, size * 1.42, tint, 0.63);
  if (big && !ram) f.flare(p, 1.46, tint, 0.95, -angle);
  if (kind === 'volley' || kind === 'crystalArrow') {
    arrow(f, p, angle, big ? 1.98 : 0.79, big, tint);
  } else if (kind === 'shuriken') {
    shuriken(f, p, 0.86, time * 24);
    slash(f, p, time * 24, 0.81, 4.8, 0.25, scarlet, 0.95);
  } else if (kind === 'hawk') {
    wings(f, p, angle, 1.6, Math.sin(time * 11) * 0.38, sun);
    f.crystal(along(p, angle, -1.38), along(p, angle, 0.56), 0.22, 0xda7223, sun, ivory);
    f.star(p, 0.64, 0xffef94);
  } else if (kind === 'encore' || kind === 'beatDrop') {
    const r = big ? 1.7 : 0.94;
    for (let i = 0; i < 3; i++) {
      const anchor = along(p, angle, -i * 0.49);
      slash(f, anchor, angle + 1.44, r, 2.88, 0.24, i === 0 && big ? sun : tint, 1 - i * 0.22);
    }
    if (big) wings(f, p, angle, 1.7, Math.sin(time * 8) * 0.26, 0xffb578);
    f.crystal(
      along(p, angle, -r * 0.55),
      along(p, angle, r * 0.55),
      r * 0.24,
      0x8133c7,
      tint,
      ivory,
    );
    f.star(p, 1.08, ivory, 0.9, 0.55);
  } else if (kind === 'highNote') {
    const dest = world(m.b);
    f.ink.band(dest, 3.5, 0.058, rose, 0.78);
    f.ink.band(dest, 3.5, 1.4, rose, 0.33, 0);
    lotus(f, dest, 3.5 * progress, time * 0.46, rose, 0.66);
    f.crystal(up(p, -0.64), up(p, 0.65), 0.42, 0x8b33a4, rose, ivory);
    slash(f, p, time * 12, 0.76, 4.6, 0.2, sun, 0.93, 0.75);
    f.star(p, 0.74, rose);
  } else if (kind === 'glacialClaw') {
    // Five curved, broken talons plough a jagged wake into the ground.
    for (let i = -2; i <= 2; i++) {
      const root = along(base, angle, -1.36, 0.54 * i);
      const joint = along(p, angle, -0.5, 0.6 * i, 0.96 - 0.3 * Math.abs(i));
      const tip = along(p, angle, 0.62 - 0.18 * Math.abs(i), 0.46 * i, -0.32);
      f.crystal(root, up(joint, 0.33), 0.29, 0x162d87, 0x188dfa, ice);
      f.crystal(joint, tip, 0.24, 0x204eab, 0x45deff, ivory, 0.96, 0.22);
      f.ink.line(joint, tip, 0.09, ivory, 0.82, 0.008, 0.6);
    }
    for (let i = 0; i < 10; i++) {
      const d = (i + ((traveled * 2) % 1)) * 0.5;
      if (d > traveled) break;
      const root = along(base, angle, -d, i % 2 ? -0.85 : 0.85);
      f.crystal(
        root,
        along(root, angle, -0.38, 0, 0.87 - d * 0.11),
        0.21,
        0x354acc,
        ice,
        ivory,
        1 - d / 5,
      );
    }
  } else if (kind === 'explosiveCharge' || kind === 'busterShot') {
    const rad = kind === 'busterShot' ? 0.95 : 0.42;
    f.crystal(up(p, -rad), up(p, rad), rad * 0.72, 0x8b2f0e, 0xff7c24, ivory);
    slash(f, p, time * 14, rad * 1.35, 4.4, 0.24, sun, 0.94, 0.45);
    f.star(p, rad * 1.15, sun);
  } else if (kind === 'volcanicFissure') {
    // Cracked lava trench burning along the ground behind the fissure tip.
    f.ink.line(base, along(base, angle, -len), 0.55, 0x3a120c, 0.92, 0.18, 0.4);
    f.ink.line(base, along(base, angle, -len), 0.24, 0xff7c1c, 0.96, 0.08, 0.7, sun);
    for (let i = 0; i < 4; i++) {
      const root = along(base, angle, -i * 0.55, (i % 2 ? 1 : -1) * 0.26);
      f.crystal(root, up(root, 0.55 + 0.2 * noise(i)), 0.18, 0x4a160c, 0xff621a, sun);
    }
  } else if (ram) {
    forgeRam(f, p, angle, kind === 'forgeRamOut', time);
  } else if (kind === 'timeBomb') {
    const dest = world(m.b);
    f.ink.band(dest, 1.4, 0.055, purple, 0.78);
    sigil(f, dest, 1.4 * progress, time * 1.2, sun, 0.7, 6);
    f.crystal(up(p, -0.45), up(p, 0.45), 0.36, 0x4b1c88, purple, ivory);
    slash(f, p, time * 15, 0.7, 4.4, 0.18, sun, 0.92, 0.6);
    f.star(p, 0.68, sun);
  } else if (kind === 'undertowAxe') {
    // Spin a double-edged axe around the haft.
    const a = time * 17;
    const joint = along(p, a, 0.42);
    f.ink.line(along(p, a, -0.94), joint, 0.14, 0x592e23, 1, 0.18, 1, sun);
    for (const side of [-1, 1]) {
      const lip = along(joint, a, 0, side * 0.74);
      for (const end of [-1, 1]) {
        const point = along(lip, a, end * 0.58, -side * 0.14);
        f.ink.tri(joint, lip, point, end < 0 ? 0x287087 : 0x68eede);
        f.ink.line(lip, point, 0.09, ivory, 1, 0.045, 1, mint);
      }
    }
    slash(f, p, time * 20, 1.15, 5.1, 0.32, mint, 0.96);
    f.star(p, 0.72, ivory, 0.9, time * 10);
  } else if (kind === 'shockingOrb') {
    f.ink.sprite(p, 0.72, ice, 0.92, 4);
    f.light.sprite(p, 1.35, 0x38d8ff, 0.84);
    for (let i = 0; i < 4; i++) {
      const a = time * 14 + (i * tau) / 4;
      f.ink.line(p, along(p, a, 0.95, 0, Math.sin(a) * 0.4), 0.09, ivory, 0.95, 0.02, 0.4, ice);
    }
    f.star(p, 0.92, ice, 1, time * 8);
  } else {
    for (let i = -1; i <= 1; i++) {
      const k = i === 0 ? 1 : 0.58;
      f.crystal(
        along(p, angle, -2 * k, i * 0.44),
        along(p, angle, k - 0.44, i * 0.21),
        k * 0.38,
        0x2621ae,
        0x30bcff,
        0xeeffff,
      );
    }
    f.star(p, 0.65, ice);
  }
  if (!small && !f.reducedMotion) {
    for (const side of [-1, 1]) {
      let last = p;
      for (let j = 1; j <= 15; j++) {
        const u = j / 15,
          a = Math.PI * u * 2.35 - time * 7;
        const d = side * size * Math.sin(u * 2.3);
        const next = wake(u, Math.cos(a) * d * 0.54, Math.sin(a) * d * 0.34);
        f.ink.line(last, next, 0.13 * size, trail, (1 - u) * 0.73, 0.12 * size, 1 - u, tint);
        f.ink.line(last, next, 0.041 * size, tint, 1 - u, 0.038 * size, 1 - u, ivory);
        last = next;
      }
    }
  }
  const count = f.reducedMotion ? 0 : small ? 3 : big ? 22 : 11;
  for (let i = 0; i < count; i++) {
    const u = (noise(i + m.id) + time * 2.35) % 1;
    const s = wake(u, (noise(i) - 0.5) * size * 1.36 * u, (noise(i + 7) - 0.5) * u - 0.26 * u);
    f.star(s, size * (0.1 + 0.17 * noise(i)), tint, 1 - u, i);
  }
}
