import { HZ } from '../game/commands';
import type { Game, Unit, Zone } from '../game/game';
import { brushAt } from '../game/map';
import { Radiance, along, front, offset, sat, tau, up, world, type Vec } from './radiance';
import {
  flames,
  heroTint,
  ice,
  ivory,
  mint,
  noise,
  purple,
  rose,
  scarlet,
  shuriken,
  sigil,
  slash,
  sun,
  wings,
} from './spellArt';

// Sample visible positions on simulation ticks. A return dash can follow a
// moving target, turn back on itself, or disappear into fog mid-flight.
export class DashTrail {
  private samples: { pos: Vec; tick: number }[] = [];
  private tint = scarlet;
  update(u: Unit, tick: number, visible: boolean) {
    const step = Math.hypot(u.vx, u.vz);
    if (!visible || !u.alive || step > 200) {
      this.samples.length = 0;
      return;
    }
    while (this.samples.length && this.samples[0].tick <= tick - 6) this.samples.shift();
    if (step > 44) {
      this.tint = u.hero === 'connie' ? mint : u.hero === 'leif' ? 0xff7416 : scarlet;
      this.samples.push({ pos: world({ x: u.x - u.vx, z: u.z - u.vz }, 1.1), tick });
    }
  }
  draw(f: Radiance, pos: Vec, now: number) {
    if (!this.samples.length) return;
    const head = up(pos, 1.1);
    const last = this.samples[this.samples.length - 1];
    const strength = sat(1 - (now - last.tick) / 6);
    const path = [head];
    for (let i = this.samples.length - 1; i >= 0; i--) path.push(this.samples[i].pos);
    f.ink.stream(path, 1.35, 0.05, this.tint, 0.81 * strength);
    f.light.stream(path, 2.1, 0.12, this.tint, 0.42 * strength);
    if (f.reducedMotion) return;
    for (const side of [-1, 1]) {
      let end = offset(head, 0, side * 0.41, side * 0.21);
      let power = strength;
      for (let i = this.samples.length - 1; i >= 0; i--) {
        const pt = this.samples[i],
          age = (now - pt.tick) / 6;
        const start = offset(pt.pos, 0, side * (0.4 + 0.36 * age), side * 0.35);
        const next = i ? sat(1 - age) : 0;
        f.ink.line(start, end, 0.12 * next, this.tint, next, 0.24 * power, power, this.tint);
        f.ink.line(start, end, 0.021, ivory, next, 0.061, power);
        f.star(start, 0.28 * power, this.tint, power, pt.tick);
        end = start;
        power = next;
      }
    }
  }
}

export function towerLock(f: Radiance, gem: Vec, player: Vec, now: number) {
  const target = up(player, 1.3);
  const time = now / HZ,
    r = 1.48 + 0.09 * Math.sin(time * 9);
  f.light.line(gem, target, 0.22, scarlet, 0.46, 0.13, 0.65);
  f.ink.line(gem, target, 0.047, 0xff6746, 0.95);
  f.star(gem, 0.93, scarlet, 0.92, time);
  for (let i = 0; i < 4; i++) {
    const angle = (i * tau) / 4 + time * 0.86;
    f.ink.band(player, r, 0.11, 0xff572d, 1, 1, angle - 0.53, 1.06);
    const tip = along(player, angle, r - 0.21);
    for (const side of [-1, 1])
      f.ink.line(
        tip,
        along(player, angle, r + 0.23, side * 0.26),
        0.14,
        0xffdf8c,
        1,
        0.034,
        0.98,
        scarlet,
      );
  }
}

// A rising veil, with the solid progress arc starting at twelve o'clock.
export function pillar(
  f: Radiance,
  p: Vec,
  h: number,
  r: number,
  c: number,
  a: number,
  time: number,
) {
  const top = up(p, h);
  f.pool(p, r * 2, c, a * 0.8);
  f.light.line(p, top, r * 1.45, c, a * 0.25, r * 0.88, 0);
  for (let i = 0; i < 13; i++) {
    const u = (time * 0.82 + noise(i)) % 1,
      angle = i * 2.4 + time * 1.5;
    const base = along(p, angle, r * (0.44 + 0.56 * noise(22 + i)));
    const point = up(base, h * u);
    f.light.line(
      base,
      up(base, h * (0.56 + noise(i) * 0.44)),
      0.045 + 0.09 * noise(i),
      c,
      a * 0.57,
      0.025,
      0,
    );
    f.star(point, 0.14 + 0.19 * noise(46 + i), c, a * Math.sin(Math.PI * u), angle);
  }
}

function recall(f: Radiance, p: Vec, u: Unit, time: number) {
  const t = sat(1 - u.recall / Math.max(1, u.recallDuration));
  const c = u.recallDuration === 4 * HZ ? purple : ice;
  const r = 1.86 + 0.12 * Math.sin(time * 3);
  sigil(f, p, r, time * 0.55, c, 0.86);
  f.ink.band(p, 2.18, 0.095, 0x133675, 0.7);
  f.ink.band(p, 2.18, 0.085, ivory, 1, 1, -Math.PI / 2, t * tau);
  f.star(along(p, tau * t - Math.PI / 2, 2.14), 0.58, c);
  pillar(f, p, 5.9 + 5 * t, r * 0.88, c, 0.62 + 0.32 * t, time);
  for (let i = 0; i < 3; i++) {
    const progress = (time * 0.75 + i / 3) % 1;
    slash(
      f,
      up(p, 0.5 + progress * 3.5),
      time * 3 + (i * tau) / 3,
      r * (1 - progress * 0.4),
      3,
      0.19,
      c,
      Math.sin(Math.PI * progress) * 0.85,
      1.14,
    );
  }
}

function smoke(f: Radiance, p: Vec, r: number, time: number, fire: boolean, alpha: number) {
  const base = fire ? 0x66122e : 0x1a113f;
  const rim = fire ? 0xff7040 : 0xae72ff;
  f.ink.band(p, r, r, base, 0.7 * alpha, 0.33 * alpha);
  f.ink.band(p, r + 0.14, 0.41, rim, 0, 0.51 * alpha);
  for (let i = 0; i < 18; i++) {
    const u = (noise(i) + time * 0.35) % 1,
      angle = 2.4 * i + time * 0.43;
    const point = along(p, angle, r * (0.54 + 0.22 * Math.cos(time + i)), 0, 0.07 + u * 0.38);
    const s = r * (0.42 + 0.16 * noise(88 + i));
    f.ink.sprite(
      point,
      s,
      i % 3 ? base : rim,
      alpha * Math.sin(u * Math.PI) * 0.63,
      3,
      true,
      angle + u * 2,
    );
    const mote = along(p, angle, r * 0.86, 0, u * 1.46);
    f.light.sprite(mote, 0.09 + 0.08 * noise(i), rim, alpha * Math.sin(u * Math.PI));
  }
  for (let i = 0; i < 3; i++)
    slash(f, p, (i * tau) / 3 + time * 0.8, r, 1.87, 0.19, rim, alpha * 0.63, 0.28);
}

// The outside edge is fixed at the damage radius. A second, brighter stroke
// fills clockwise from twelve o'clock as the delayed hit approaches.
function countdown(f: Radiance, p: Vec, r: number, charge: number, c: number, clock = false) {
  const edge = clock ? sun : ivory;
  f.ink.sprite(p, r, 0x241133, 0.56, 3, true);
  f.ink.band(p, r, r * 0.74, c, 0.45 + charge * 0.24, 0);
  f.ink.band(p, r, 0.067, c, 1);
  if (charge > 0) {
    f.ink.band(p, r - 0.085, 0.066, edge, 0.96, 0.75, -tau / 4, charge * tau);
    f.star(along(p, (charge - 0.25) * tau, r - 0.12), 0.48, edge);
  }
  const count = clock ? 12 : 8;
  for (let i = 0; i < count; i++) {
    const angle = (i / count - 0.25) * tau;
    const major = i % (count / 4) === 0;
    const tint = i / count < charge ? edge : c;
    const a = along(p, angle, r - 0.19);
    const b = along(a, angle, major ? -0.36 : -0.17);
    f.ink.line(a, b, major ? 0.095 : 0.05, tint, 1, 0.046, 0.9);
    if (!clock && major) {
      for (const side of [-1, 1])
        f.ink.line(along(a, angle, -0.08, side * 0.21), b, 0.044, ivory, 0.65, 0.07, 1);
    }
  }
  f.pool(p, r * 1.2, c, 0.26 + 0.46 * charge);
}

function zone(f: Radiance, z: Zone, time: number, enemy: boolean, from: Unit | undefined) {
  const p = world(z),
    r = z.kind === 'shrine' ? 3.2 : z.radius / 100;
  const remain = z.until / HZ - time,
    alpha = sat(remain * 4);
  switch (z.kind) {
    case 'shroud':
    case 'hatefog':
      smoke(f, p, r, time, z.kind === 'hatefog', alpha);
      break;
    case 'tombBlizzard': {
      const t = sat((3 - remain) * 2.7);
      // The jagged outer ice shelf remains until the damaging field melts.
      f.ink.sprite(p, r * 1.04, 0x1653c8, 0.56 * alpha, 3, true, time * 0.22);
      f.ink.band(p, r, r * 0.64, 0x239ffe, 0.52 * alpha, 0.04);
      f.ink.band(p, r, 0.08, ice, alpha);
      for (let i = 0; i < 42; i++) {
        const u = (time * 0.64 + noise(i)) % 1;
        const angle = i * 2.4 - time * (0.65 + noise(i) * 0.46);
        const point = along(p, angle, r * (0.3 + noise(i + 8) * 0.7), 0, 2.5 * (1 - u));
        f.star(point, 0.1 + 0.19 * noise(i + 21), ice, alpha * Math.sin(u * Math.PI), angle);
        if (i >= 20) continue;
        const d = (tau * i) / 20;
        const root = along(p, d, r * (0.79 + 0.16 * noise(i)));
        const h = (0.52 + 1.1 * noise(i + 5)) * t * alpha;
        f.crystal(
          root,
          along(root, d + 0.5, h * 0.53, 0, h),
          h * 0.235,
          0x2529ac,
          0x358dfd,
          ice,
          alpha * 0.92,
        );
      }
      for (let i = 0; i < 3; i++)
        slash(f, up(p, 0.36), time * 2.13 + i * 2.1, r, 1.9, 0.23, ice, 0.69 * alpha, 0.57);
      break;
    }
    case 'assassinRing':
      f.ink.band(p, r, 0.055, mint, 0.94 * alpha);
      f.ink.band(p, r, 0.51, mint, 0.24 * alpha, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6 - time * 0.4;
        const tip = along(p, a, r + 0.19);
        for (const side of [-1, 1])
          f.ink.line(
            tip,
            along(p, a, r - 0.21, 0.32 * side),
            0.09,
            mint,
            alpha,
            0.028,
            alpha * 0.3,
          );
      }
      break;
    case 'vision': {
      // Barrage reveals a much wider area than it damages. Distinguish that
      // sight line from the blast warning and reserve the hawk for Fee.
      if (from?.hero === 'bolton') {
        for (let i = 0; i < 12; i++) {
          const angle = (i * tau) / 12;
          f.ink.band(p, r, 0.046, enemy ? 0xffb695 : ice, 0.45 * alpha, 0.16 * alpha, angle, 0.38);
        }
        return;
      }
      const bird = up(p, 2.22 + 0.15 * Math.sin(time * 3));
      wings(f, bird, -Math.PI / 2, 1.16, Math.sin(time * 7) * 0.29, sun, alpha);
      f.star(bird, 0.91, sun, alpha);
      f.ink.band(p, r, 0.038, ice, 0.49 * alpha);
      f.ink.band(p, r, 1.24, mint, 0.14 * alpha, 0);
      const wave = (time * 0.56) % 1;
      f.ink.band(p, r * wave, 0.48, ivory, 0.5 * alpha * (1 - wave), 0);
      return;
    }
    case 'shrine': {
      const color = enemy ? 0xff6d63 : mint;
      sigil(f, p, r, time * 0.32, color, 0.66 * alpha, 6);
      f.pool(p, r, color, 0.3 * alpha);
      const gem = up(p, 1.11 + 0.18 * Math.sin(time * 3));
      f.crystal(up(gem, -0.48), up(gem, 0.58), 0.36, 0x176497, color, ivory, alpha);
      f.star(gem, 0.91, color, alpha);
      break;
    }
    case 'magmaPillar': {
      const ready = (z.readyAt ?? 0) / HZ <= time;
      const grow = ready ? 1 : sat(1 - ((z.readyAt ?? 0) / HZ - time) / 1.125);
      f.pool(p, 1.45, 0xff6418, 0.55 * alpha);
      f.ink.band(p, 0.95, 0.12, sun, 0.85 * alpha);
      const h = (0.4 + 2.35 * grow) * alpha;
      f.crystal(p, up(p, h), 0.52 * (0.5 + 0.5 * grow), 0x3b120a, 0xff5a14, sun, alpha);
      if (ready) {
        for (let i = 0; i < 4; i++) {
          const a = (i * tau) / 4 + 0.4;
          const root = along(p, a, 0.46);
          f.crystal(root, along(root, a, 0.25, 0, h * 0.62), 0.22, 0x4b180c, 0xff8020, ivory, alpha);
        }
        f.star(up(p, h), 0.72, sun, alpha);
      }
      break;
    }
    case 'timeBomb': {
      const fuse = sat(1 - remain / 3);
      countdown(f, p, r, fuse, enemy ? 0xff5948 : purple, true);
      const hand = (fuse - 0.25) * tau;
      f.ink.line(p, along(p, hand, r - 0.42), 0.12, sun, 0.93, 0.042, 1, ivory);
      f.ink.line(p, along(p, hand / 12, r * 0.42), 0.14, sun, 0.93, 0.062, 1);
      const orb = z.targetId < 0 ? up(p, 0.72) : front(up(p, 2.35), 1.06);
      f.crystal(up(orb, -0.39), up(orb, 0.39), 0.35, 0x4a1c88, purple, ivory);
      f.flare(orb, 0.56 + 0.65 * fuse, sun, 0.84, hand);
      return;
    }
    case 'droppedAxe': {
      f.ink.band(p, r, 0.055, mint, 0.88 * alpha);
      f.ink.band(p, r, 0.35, mint, 0.2 * alpha, 0);
      const hilt = up(p, 1.35);
      f.ink.line(p, hilt, 0.12, 0x8b5528, alpha);
      f.crystal(up(p, 0.2), up(p, 0.95), 0.38, 0x3c526b, mint, ivory, alpha);
      f.star(up(p, 0.75), 0.62, mint, alpha, time * 3);
      break;
    }
    case 'eyeOfDestruction':
    case 'arcaneBarrage': {
      const dur = Math.round((z.kind === 'eyeOfDestruction' ? 0.528 : 0.627) * HZ) / HZ;
      const charge = sat(1 - remain / dur);
      const c = enemy ? 0xff7054 : ice;
      countdown(f, p, r, charge, c);
      const core = up(p, 0.26 + 3.6 * (1 - charge) ** 2);
      f.light.stream([core, up(core, 2.9)], 0.82, 0.15, c, charge * 0.8);
      f.flare(core, 0.44 + 0.86 * charge, c, charge);
      if (z.kind === 'eyeOfDestruction') {
        f.ink.band(p, 1.25, 0.067, sun, 0.96);
        f.ink.band(p, 1.2, 1.2, c, 0.32, 0.12);
      }
      return;
    }
    case 'explosiveBomb': {
      const stacks = z.stacks ?? 0;
      // The charge can go off early at four stacks. Its blast radius doubles
      // on towers, so use the zone itself for the outer boundary.
      const color = enemy ? 0xff5948 : sun;
      const fuse = sat(1 - remain / 4);
      countdown(f, p, r, fuse, color);
      const bombPos = front(up(p, r > 3 ? 3.4 : 2.2), r > 3 ? 1.8 : 1);
      f.crystal(up(bombPos, -0.32), up(bombPos, 0.32), 0.28 + stacks * 0.05, 0x7c2c10, 0xff7820, sun);
      f.light.sprite(bombPos, 0.78 + stacks * 0.19, color, 0.6 + fuse * 0.4);
      for (let i = 0; i < 4; i++) {
        const a = ((i - 1) * tau) / 4;
        const pip = along(bombPos, a, 0.68);
        f.ink.sprite(pip, 0.25, 0x391a2b, 1);
        if (i < stacks) f.star(pip, 0.48, sun);
      }
      return;
    }
  }
  if (enemy && z.kind !== 'shrine' && z.kind !== 'droppedAxe')
    f.ink.band(p, r + 0.05, 0.055, 0xff7357, 0.9 * alpha);
}

export function fields(
  f: Radiance,
  game: Game,
  player: Unit | undefined,
  now: number,
  inView: (p: Vec, r: number) => boolean,
) {
  const time = now / HZ;
  const team = player?.team ?? 0;
  for (const z of game.zones) {
    if (player && (z.kind === 'assassinRing' || z.kind === 'droppedAxe') && z.fromId !== player.id) continue;
    if (z.targetId >= 0 && (z.kind === 'explosiveBomb' || z.kind === 'timeBomb')) {
      const host = game.get(z.targetId);
      if (player && host && !game.visible(player.team, host)) continue;
    }
    const enemy = z.team !== team;
    if (
      !inView(world(z), z.radius / 100 + 2) ||
      (player && enemy && (z.kind === 'vision' || !game.hasVision(team, z)))
    )
      continue;
    zone(f, z, time, enemy, game.get(z.fromId));
  }
  for (const th of game.thralls) {
    const ally = th.team === team;
    const p = world(th);
    if (!inView(p, 4) || (player && !ally && !game.hasVision(team, th))) continue;
    const c = ally ? ice : 0xff8d92;
    f.ink.band(p, 3.5, 0.055, c, 0.66);
    f.ink.band(p, 3.5, 1.07, c, 0.21, 0);
    const height = 1.82 + Math.sin(time * 5) * 0.19;
    const face = up(p, height);
    f.crystal(p, face, 0.68, 0x352a97, 0x5598ee, ice, 0.9, 0.78);
    f.crystal(up(face, -0.2), up(face, 0.83), 0.34, 0x193b84, c, ivory);
    f.star(up(face, 0.2), 0.59, c);
    for (const side of [-1, 1])
      f.crystal(
        offset(face, side * 0.37, -0.69, 0),
        offset(face, side * 0.84, 0.29, 0),
        0.24,
        0x4434a3,
        ice,
        ivory,
      );
    const ready = sat(1 - (th.until - now) / (2 * HZ));
    f.ink.band(p, 3.5 * ready, 0.15, c, ready, 0);
  }
}

export function enchant(f: Radiance, u: Unit, p: Vec, now: number, rotation: number) {
  const time = now / HZ;
  const center = up(p, 1.15);
  if (now < u.releaseAt && (u.casting || u.winding !== -1)) {
    const t = sat((now - u.attackAt) / Math.max(1, u.releaseAt - u.attackAt));
    const angle = Math.PI / 2 - rotation;
    const tint = heroTint[u.hero];
    const hand = front(along(center, angle, 0.8, 0, 0.16), 0.82);
    const size = u.casting ? 1.1 : 0.62;
    f.star(hand, size * (0.48 + t * 0.63), tint, t, -angle);
    f.light.sprite(hand, size, tint, 0.55 * t);
    if (u.casting && !f.reducedMotion) {
      // Small filaments drawn into the caster's hands just before release.
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6 + t * 0.78;
        const d = (1 - t) * (0.94 + noise(i + u.id) * 0.68);
        const spark = along(hand, a, d);
        f.ink.line(along(hand, a - 0.12, d + 0.38), spark, 0.01, tint, 0, 0.075, t, ivory);
        f.star(spark, 0.23, tint, t);
      }
    }
  }
  if (u.recall) recall(f, p, u, time);
  if (u.totalShield > 0 || u.stasis > 0) {
    const color = u.stasis ? sun : u.hero === 'lancelot' ? 0x72b7ff : mint;
    const r = 1.39 + 0.042 * Math.sin(time * 4);
    f.ink.sprite(center, r, color, 0.84, 4);
    f.light.sprite(center, r, color, 0.34, 4);
    const hit = sat(1 - (now - u.lastHit) / 6);
    if (hit > 0 && !f.reducedMotion) {
      f.light.sprite(front(center, r), r * (1.12 - 0.21 * hit), color, hit, 7);
      f.wave(p, r * (1.71 - hit), color, hit);
    }
    slash(f, center, 2 * time, r, 2.35, 0.117, color, 0.92, 0.64);
    if (u.stasis) {
      sigil(f, p, 1.68, -time * 0.5, sun, 0.88, 6);
      pillar(f, p, 3.86, 1.25, sun, 0.57, time);
    }
  }
  if (u.eSpinTicks > 0) {
    // The two cutting edges travel with the spinning model between damage ticks.
    const a = Math.PI / 2 - rotation;
    const strength = sat(u.eSpinTicks / 4);
    const r = 3.25;
    f.ink.band(p, r, 0.77, sun, 0.28 * strength, 0);
    for (const dir of [a, a + Math.PI]) {
      slash(f, up(p, 0.84), dir, r, -2.88, 0.76, sun, 0.94 * strength, 0.45);
      slash(f, up(p, 0.64), dir - 0.48, r * 0.86, -2.1, 0.31, ice, 0.74 * strength, 0.86);
    }
  }
  if (u.invis) slash(f, center, time * 4, 1.26, 3.64, 0.19, purple, 0.64, 0.93);
  else if (u.kind === 'hero' && brushAt(u) >= 0) {
    const revealed = now < u.brushRevealUntil;
    f.ink.band(p, 1.32, 0.14, revealed ? sun : mint, revealed ? 0.5 : 0.72, 0);
  }
  if (u.frost || u.root) {
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 + u.id;
      const start = along(p, a, 0.82);
      const h = u.root ? 0.68 : 0.29;
      f.crystal(start, along(start, a, 0.22, 0, h), 0.16, 0x2448b4, ice, ivory, 0.83);
    }
  }
  if (u.stun) {
    for (let i = 0; i < 3; i++) {
      const point = along(
        up(p, 2.46),
        time * 4 + (i * tau) / 3,
        0.74,
        0,
        0.09 * Math.sin(i * 2.4 + time * 5),
      );
      f.star(front(point, 0.48), 0.51, sun, 1, i);
    }
  }
  if (u.charm) {
    for (let i = 0; i < 3; i++) {
      const t = (time * 1.19 + i / 3) % 1;
      const heart = offset(p, (i - 1) * 0.68, 1.38 + t * 1.28, 0.3);
      const a = Math.sin(t * Math.PI);
      for (const x of [-0.109, 0.109]) {
        const tip = offset(heart, x, 0.11, 0);
        f.ink.line(tip, up(heart, -0.21), 0.26, rose, a, 0.015, a);
        f.light.sprite(tip, 0.23, rose, a);
      }
    }
  }
  if (u.qEmpower || u.passiveReady || u.qActive) {
    const c = u.qActive ? ice : u.qEmpower ? sun : scarlet;
    slash(f, p, time * 3, 1.31, 4.82, 0.17, c, 0.91, 0.12);
    for (let i = 0; i < 6; i++) {
      const t = (time * 1.21 + noise(i)) % 1;
      f.star(along(p, i * 2.4 + time, 1, 0, t * 1.7), 0.21, c, Math.sin(Math.PI * t));
    }
  }
  if (u.brittle > 0) {
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4 + time * 2.5;
      const root = along(up(p, 1.9), a, 0.65);
      f.crystal(root, along(root, a, 0.22, 0, 0.35), 0.14, 0x7c2008, 0xff7c18, sun, 0.92);
    }
  }
  if (u.unstoppable > 0) {
    slash(f, up(p, 0.8), time * 6, 1.48, 4.6, 0.22, scarlet, 0.92, 0.28);
    f.ink.band(p, 1.55, 0.08, sun, 0.88);
  }
  if (u.chronoUntil > now) {
    sigil(f, p, 1.5, -time * 1.2, sun, 0.86, 6);
    wings(f, up(p, 1.65), -Math.PI / 2, 1.15, Math.sin(time * 5) * 0.2, sun, 0.9);
  }
  if (u.wBreathTicks > 0) {
    const dir = Math.atan2(u.wBreathDz, u.wBreathDx);
    flames(f, along(up(p, 1.31), dir, 0.36), dir, 4.64, time);
  }
  if (u.qChargeAt >= 0 || u.rBarrageShots > 0) {
    sigil(f, p, u.rBarrageShots > 0 ? 2.1 : 1.4, time * 2.5, ice, 0.92, 8);
    f.star(up(p, 1.85), 0.72, ice, 0.95, time * 7);
  }
  if (u.blueBuff || u.redBuff || u.baronBuff || u.elderBuff) {
    const orbit = (r: number, color: number, angle: number) => {
      const point = along(p, angle, r, 0, 0.21 + 0.18 * Math.sin(time * 3));
      f.crystal(up(point, -0.17), up(point, 0.22), 0.13, 0x434593, color, ivory);
      f.light.sprite(point, 0.56, color, 0.92);
      f.ink.band(p, r, 0.06, color, 0.84, 0.18, angle - 2.25, 2.25);
    };
    if (u.blueBuff) orbit(1.27, 0x39c6ff, time * 2.4);
    if (u.redBuff) orbit(1.27, 0xff5431, time * 2.4 + Math.PI);
    if (u.baronBuff) orbit(1.47, purple, time * 1.7);
    if (u.elderBuff) orbit(1.47, sun, time * 1.7 + Math.PI);
  }
}

export function mark(f: Radiance, target: Unit, time: number) {
  const p = world(target);
  shuriken(f, p, 1.36, time * 2, 0.82);
  f.ink.band(p, 1.26, 0.05, scarlet, 0.91);
}
