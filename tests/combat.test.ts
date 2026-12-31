import { expect, it } from 'vitest';
import { HZ, solo, type Command } from '../src/game/commands';
import { Game } from '../src/game/game';
import type { HeroId } from '../src/game/heroes';
import { ITEM } from '../src/game/items';
import { groves, near } from '../src/game/map';

function duel(hero: HeroId = 'fee') {
  const g = new Game(solo(hero));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    v = g.heroes[5];
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(v, { x: 120, z: 0 });
  function step(...commands: Command[]) {
    g.step({
      tick: g.tick,
      orders: commands.map((command) => ({ slot: 0, command })),
      leavers: [],
    });
  }
  function run(ticks: number) {
    for (let i = 0; i < ticks; i++) step();
  }
  function shoot() {
    Object.assign(p, { winding: v.id, releaseAt: g.tick + 1 });
    step();
    expect(g.shots).toHaveLength(1);
  }
  return { g, p, v, step, run, shoot };
}

it.each(['Elder', 'Revved'])('pays a single kill and bounty when %s finishes a hero', (source) => {
  const { g, p, v, step, shoot } = duel();
  if (source === 'Elder') p.elderBuff = 10 * HZ;
  else p.items = [ITEM.HEXTECH_ALTERNATOR];
  v.hp = source === 'Elder' ? 130 : 40;
  shoot();
  step();
  expect(v.hp).toBe(0);
  expect(v.deaths).toBe(1);
  expect(p.kills).toBe(1);
  expect(p.earned).toBe(400);
  expect(g.effects.filter((e) => e.kind === 'fall')).toHaveLength(1);
});

it('does not refresh the Elder burn from its own ticks', () => {
  const { p, v, run, shoot } = duel();
  p.elderBuff = 10 * HZ;
  shoot();
  run(1 + 3 * HZ);
  expect(v.alive).toBe(true);
  expect(v.elderBurn).toBe(0);
});

it('removes Baron stats on death even when no item or level changes', () => {
  const { v, step, shoot } = duel();
  const power = v.power,
    ap = v.ap;
  v.baronBuff = 500;
  v.rebuild();
  expect(v.power).toBeGreaterThan(power);
  v.hp = 5;
  shoot();
  step();
  expect(v.alive).toBe(false);
  expect([v.baronBuff, v.power, v.ap]).toEqual([0, power, ap]);
});

it('ignores on-hit effects when a shot reaches a hero in stasis', () => {
  const { p, v, step, shoot } = duel();
  p.redBuff = 10 * HZ;
  shoot();
  v.stasis = 10;
  step();
  expect([v.hp, v.frost, v.redBurn, v.slow]).toEqual([v.max, 0, 0, 0]);
});

it('resumes the remaining red buff slow when the stronger Frost Shot expires', () => {
  const { p, v, shoot, run } = duel();
  p.redBuff = 10 * HZ;
  shoot();
  run(1);
  expect(v.slowPct).toBe(20);
  run(2 * HZ);
  expect([v.slowPct, v.slow]).toEqual([10, HZ]);
  run(HZ);
  expect([v.slowPct, v.slow]).toEqual([0, 0]);
});

it('does not let a hero in stasis intercept a skillshot', () => {
  const { g, p, v, step, run } = duel();
  p.level = 6;
  v.stasis = 50;
  const second = g.heroes[6];
  Object.assign(second, { x: 680, z: 0 });
  step({ type: 'cast', index: 3, x: 700, z: 0 });
  run(16);
  expect(second.stun).toBeGreaterThan(0);
  expect(v.hp).toBe(v.max);
});

it('resolves an echo without replacing the next paid spell', () => {
  const { g, p, v, step, run } = duel('azura');
  p.level = 6;
  p.echoCount = 2;
  v.z = 900;
  step({ type: 'cast', index: 0, x: 900, z: 0 });
  step({ type: 'cast', index: 3, x: 1100, z: 0 });
  run(15);
  expect(g.missiles.map((m) => m.kind)).toEqual(['highNote', 'highNote', 'encore']);
});

it('finishes a homing dash across a grove and returns control to the player', () => {
  const { p, v, step, run } = duel('masamune');
  const grove = groves[5];
  Object.assign(p, { x: grove.x - 610, z: grove.z, markTarget: v.id, markUntil: 3 * HZ });
  p.ranks[2] = 1;
  Object.assign(v, { x: grove.x + 610, z: grove.z });
  step({ type: 'cast', index: 2, x: v.x, z: v.z });
  run(HZ);
  expect(near(p, v, 180)).toBe(true);
  expect(near(p, grove, grove.r)).toBe(false);
  const x = p.x;
  step({ type: 'walk', x: 1, z: 0 });
  run(8);
  expect(p.x).toBeGreaterThan(x);
});

it('lets an immediate Shuriken Flip recast replace the backflip', () => {
  const { p, v, step, run } = duel('masamune');
  const flip = { type: 'cast', index: 2, x: 800, z: 0 } as const;
  step(flip);
  run(7);
  expect(p.markTarget).toBe(v.id);
  step(flip);
  run(HZ);
  expect(near(p, v, 180)).toBe(true);
});

it('keeps control when Perfect Execution interrupts an opposing homing dash', () => {
  const { g, p, v, step, run } = duel('masamune');
  Object.assign(p, { level: 6, ranks: [2, 1, 2, 1] });
  v.x = 710;
  Object.assign(g.heroes[6], { x: -380, z: 0 });
  const flip = { type: 'cast', index: 2, x: 800, z: 0 } as const;
  step(flip);
  run(13);
  expect(p.markTarget).toBe(v.id);
  step(flip);
  step({ type: 'cast', index: 3, x: -380, z: 0 });
  run(HZ);
  expect(p.x).toBeLessThan(-380);
  const x = p.x;
  step({ type: 'walk', x: -1, z: 0 });
  run(8);
  expect(p.x).toBeLessThan(x);
});

it('reveals Masamune when recasting an attack inside Twilight Shroud', () => {
  const { p, v, step, run } = duel('masamune');
  p.level = 2;
  const flip = { type: 'cast', index: 2, x: 800, z: 0 } as const;
  step(flip);
  run(12);
  step({ type: 'cast', index: 1, x: 0, z: 0 });
  run(HZ);
  expect(p.invis).toBe(true);
  expect(p.markTarget).toBe(v.id);
  step(flip);
  expect(p.invis).toBe(false);
});

it('does not offer a return dash when the shuriken kills its target', () => {
  const { g, p, v, step, run } = duel('masamune');
  v.hp = 1;
  step({ type: 'cast', index: 2, x: 800, z: 0 });
  run(9);
  expect(v.alive).toBe(false);
  expect(p.isRecastReady(2, g.tick)).toBe(false);
});

it('recognizes a Bloodthirster shield for the delayed Surround Sound heal', () => {
  const { p, step, run } = duel('azura');
  p.overShield = 50;
  step({ type: 'cast', index: 1, x: 0, z: 0 });
  run(6);
  expect(p.wHealTimer).toBeGreaterThan(0);
});

it('respects a released movement key during stasis', () => {
  const { p, step, run } = duel();
  step({ type: 'walk', x: -1, z: 0 });
  p.stasis = 4;
  const x = p.x;
  step({ type: 'walk', x: 0, z: 0 });
  run(6);
  expect(p.x).toBe(x);
});

it('keeps a released caster bolt in flight after its minion dies', () => {
  const { g, v, step, run } = duel();
  g.nextWaveTick = 0;
  step();
  const caster = g.units.find((m) => m.team === 0 && m.troop === 'caster')!;
  Object.assign(caster, {
    bot: false,
    hold: true,
    x: -400,
    z: 0,
    winding: v.id,
    releaseAt: g.tick + 1,
  });
  step();
  expect(g.shots).toHaveLength(1);
  caster.hp = 0;
  step();
  expect(g.get(caster.id)).toBeUndefined();
  run(HZ);
  expect(v.hp).toBeLessThan(v.max);
});

it('applies all three red buff burn ticks to lane minions', () => {
  const { g, p, step, run } = duel();
  g.nextWaveTick = 0;
  step();
  const target = g.units.find((m) => m.team === 1 && m.kind === 'minion')!;
  Object.assign(target, { bot: false, hold: true, x: -120, z: 0 });
  Object.assign(p, { winding: target.id, releaseAt: g.tick + 1, redBuff: 10 * HZ });
  run(2);
  const hp = target.hp;
  expect(target.redBurn).toBe(3 * HZ);
  run(3 * HZ);
  expect(target.hp).toBe(hp - 3 * target.redBurnDmg);
  expect(target.redBurn).toBe(0);
});

it('extends Encore by its full range when an ally is close to the caster', () => {
  const { g, p, v, step, run } = duel('azura');
  p.level = 6;
  Object.assign(g.heroes[1], { x: 500, z: 0 });
  v.x = 2200;
  step({ type: 'cast', index: 3, x: 1100, z: 0 });
  run(38);
  expect(v.charm).toBeGreaterThan(0);
});

it('marks the first shuriken collision even if the farther target has a lower id', () => {
  const { g, p, v, step, run } = duel('masamune');
  v.x = 390;
  const closer = g.heroes[6];
  Object.assign(closer, { x: 310, z: 0 });
  step({ type: 'cast', index: 2, x: 700, z: 0 });
  run(10);
  expect(p.markTarget).toBe(closer.id);
  expect(v.hp).toBe(v.max);
});

it('carries a new frozen thrall to the next tick when a thrall gets a kill', () => {
  const { g, p, v, step } = duel('efrigid');
  g.thralls.push({ id: 10, fromId: p.id, team: p.team, x: v.x, z: v.z, until: 1, damage: 1000 });
  step();
  expect(v.alive).toBe(false);
  expect(g.thralls).toHaveLength(1);
  expect(g.thralls[0].until).toBe(g.tick + 4 * HZ);
});

it('deals the advertised number of Judgment spins at high attack speed', () => {
  const { p, g, step } = duel('lancelot');
  p.bonusAsPct = 100;
  step({ type: 'cast', index: 2, x: 0, z: 0 });
  let spins = 0;
  for (let t = 0; t < 3 * HZ; t++) {
    step();
    spins += g.effects.filter((e) => e.kind === 'spin' && e.from === p.id).length;
  }
  expect(spins).toBe(11);
});

it('spends the empowered attack on a lethal basic hit', () => {
  const { p, v, step } = duel('masamune');
  p.passiveReady = 4 * HZ;
  v.hp = 1;
  Object.assign(p, { winding: v.id, releaseAt: 1 });
  step();
  expect(v.hp).toBe(0);
  expect(p.passiveReady).toBe(0);
});

it('does not keep a delayed Surround Sound heal through death and respawn', () => {
  const { g, p, v, step, run } = duel();
  const target = g.heroes.find((h) => h.hero === 'azura' && h.team === v.team)!;
  Object.assign(target, { x: 0, z: 120, hp: 10, wHealTimer: 2 * HZ, wHealPct: 0.04 });
  Object.assign(p, { winding: target.id, releaseAt: 1 });
  run(2);
  expect(target.alive).toBe(false);
  run(target.respawn);
  step();
  expect(target.wHealTimer).toBe(0);
});
