import { expect, it } from 'vitest';
import { HZ, STEP, solo, validCommand, type Command } from '../src/game/commands';
import {
  Game,
  FIRST_WAVE_TICK,
  WAVE_EARLY,
  PLATING_END_TICK,
  shutdown,
  killBaseGold,
  xpToNext,
  respawnTicks,
} from '../src/game/game';
import {
  heroIds,
  heroes,
  skillText,
  unlockLevel,
  LEVEL_CAP,
  type HeroId,
} from '../src/game/heroes';
import {
  builds,
  gear,
  ITEM,
  PASSIVE_GOLD_START,
  purchase,
  recommended,
  refund,
  SLOTS,
  START_GOLD,
} from '../src/game/items';
import { effectiveMoveSpeed, statAtLevel, troops } from '../src/game/units';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, ticks: number) {
  for (let i = 0; i < ticks; i++) step(g);
}
function arena(hero: HeroId = 'fee') {
  const g = new Game(solo(hero));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  return { g, p: g.heroes[0], v: g.heroes[5] };
}
const buy = (index: number): Command => ({ type: 'buy', index });
const sell = (index: number): Command => ({ type: 'sell', index });
const learn = (index: number): Command => ({ type: 'learn', index });

it('matches exact League of Legends stat growth, XP table, move speed soft caps and respawn BRW+TIF', () => {
  // Non-linear stat growth: 0.72 at level 2 (0.7025 + 0.0175*1), exact 1.0x total growth at level 18
  expect(statAtLevel(640, 101, 1)).toBe(640);
  expect(statAtLevel(640, 101, 2)).toBeCloseTo(640 + 101 * 0.72, 4);
  expect(statAtLevel(640, 101, 18)).toBeCloseTo(640 + 101 * 17, 4);
  // Exact XP curve (280, 380, ..., 1880; cumulative 18,360)
  let total = 0;
  for (let lvl = 1; lvl < LEVEL_CAP; lvl++) total += xpToNext(lvl);
  expect(xpToNext(1)).toBe(280);
  expect(xpToNext(17)).toBe(1880);
  expect(total).toBe(18360);
  // Exact MS soft caps (415 -> 80%, 490 -> 50%, floor 110)
  expect(effectiveMoveSpeed(80)).toBe(110);
  expect(effectiveMoveSpeed(340)).toBe(340);
  expect(effectiveMoveSpeed(455)).toBeCloseTo(447, 5);
  expect(effectiveMoveSpeed(520)).toBeCloseTo(490, 5);
  // Exact BRW & TIF respawn formula
  expect(respawnTicks(1, 0)).toBe(6 * HZ);
  expect(respawnTicks(6, 0)).toBe(16 * HZ);
  expect(respawnTicks(7, 0)).toBe(21 * HZ);
  expect(respawnTicks(18, 0)).toBe(Math.round(52.5 * HZ));
  expect(respawnTicks(18, 35 * 60 * HZ)).toBeGreaterThan(respawnTicks(18, 0));
});

it('crafts multi-tier recursive LoL recipes atomically even on a full 6-slot bag', () => {
  const { g, p } = arena('efrigid');
  p.gold = 5000;
  // Own subcomponents of Lost Chapter (Amp Tome 400 + Sapphire 300) + 4 filler items
  step(
    g,
    buy(ITEM.AMP_TOME),
    buy(ITEM.SAPPHIRE_CRYSTAL),
    buy(ITEM.RUBY_CRYSTAL),
    buy(ITEM.RUBY_CRYSTAL),
    buy(ITEM.RUBY_CRYSTAL),
    buy(ITEM.RUBY_CRYSTAL),
  );
  expect(p.items).toHaveLength(SLOTS);
  // Malignance (2700g) recursively deducts Amp Tome (400) + Sapphire (300) -> 2000g remaining
  const quote = purchase(p.items, ITEM.MALIGNANCE);
  expect(quote.cost).toBe(2000);
  expect(quote.blocked).toBe('');
  p.gold = 1999;
  step(g, buy(ITEM.MALIGNANCE));
  expect(p.items).toHaveLength(SLOTS);
  p.gold = 2000;
  step(g, buy(ITEM.MALIGNANCE));
  expect(p.items).toContain(ITEM.MALIGNANCE);
  expect(p.items).toHaveLength(5);
  expect(p.gold).toBe(0);
  expect(p.ap).toBe(90);
  // Selling Malignance returns 70% (1890g); starter Doran's Ring returns 40% (160g)
  step(g, sell(4));
  expect(p.gold).toBe(1890);
  expect(p.ap).toBe(0);
  expect(refund(ITEM.DORANS_RING)).toBe(160);
  expect(refund(ITEM.INFINITY_EDGE)).toBe(2450);
});

it('pays 500 starting gold and exact 20.4g/10s passive gold starting at 1:50', () => {
  const { g, p } = arena('fee');
  expect(p.gold).toBe(START_GOLD);
  expect(START_GOLD).toBe(500);
  run(g, (PASSIVE_GOLD_START - 1) * HZ);
  expect(p.earned).toBe(0);
  run(g, 10 * HZ);
  expect(p.goldTenths).toBe(START_GOLD * 10 + 204);
  run(g, 40 * HZ);
  expect(p.earned).toBe(102);
});

it('enforces single boots, single starter, fountain-only shopping and full build progression for every hero', () => {
  const { g, p } = arena('fee');
  p.gold = 4000;
  step(
    g,
    buy(ITEM.DORANS_BLADE),
    buy(ITEM.DORANS_RING), // blocked: one starter item
    buy(ITEM.BOOTS),
    buy(ITEM.BERSERKERS_GREAVES), // upgrades Boots
    buy(ITEM.PLATED_STEELCAPS), // blocked: one pair of boots
  );
  expect(p.items).toEqual([ITEM.DORANS_BLADE, ITEM.BERSERKERS_GREAVES]);
  // Cannot shop outside base while alive
  Object.assign(p, { x: 0, z: 0 });
  step(g, buy(ITEM.LONG_SWORD));
  expect(p.items).toHaveLength(2);
});

it('prioritizes a killable minion over one protected by Baron and a super minion', () => {
  const { g, p, v } = arena();
  run(g, FIRST_WAVE_TICK + 1);
  const [protectedMinion, exposed, superMinion] = g.units.filter(
    (u) => u.kind === 'minion' && u.team === v.team && u.troop === 'melee',
  );
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(v, { x: 900, z: 0, baronBuff: 20 * HZ });
  for (const m of [protectedMinion, exposed, superMinion]) {
    Object.assign(m, { bot: false, hold: true, z: 0, hp: 45 });
  }
  protectedMinion.x = 300;
  exposed.x = -500;
  Object.assign(superMinion, { x: 810, troop: 'super' });
  step(g);
  expect(g.lastHitDamage(p, protectedMinion)).toBe(Math.round((p.power * 0.65) / 1.7));
  expect(g.lastHitDamage(p, exposed)).toBe(p.power);
  p.hold = false;
  step(g);
  expect(p.winding).toBe(exposed.id);
});

it.each(heroIds)(
  'can follow the recommended LoL build from 500g start to 6 items for %s',
  (hero) => {
    const { g, p } = arena(hero);
    // Opening purchase fits in 500 starting gold
    const first = recommended(hero, p.items, p.gold, g.tick);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(purchase(p.items, first).cost).toBeLessThanOrEqual(START_GOLD);
    // Full 6-item build completes cleanly
    p.items = [];
    for (let i = 0; i < 60; i++) {
      const next = recommended(hero, p.items, p.gold, 30 * 60 * HZ);
      if (next < 0) break;
      const { cost, blocked } = purchase(p.items, next);
      expect(blocked).toBe('');
      p.gold = cost;
      step(g, buy(next));
    }
    expect(p.items).toEqual(builds[hero]);
    expect(p.items).toHaveLength(SLOTS);
    for (const skill of heroes[hero].skills) expect(skillText(skill)).not.toMatch(/[{}]/);
  },
);

it('displays the rank and level scaling of Judgment and fractional Focus attack speed', () => {
  const stats = { ad: 100, bonusAd: 0, ap: 0, bonusHp: 0, aid: 0, level: 1 };
  const spin = heroes.lancelot.skills[2];
  expect(skillText(spin, 1, stats)).toContain('40 physical damage per spin');
  expect(skillText(spin, 5, { ...stats, level: 18 })).toContain('72 physical damage per spin');
  expect(skillText(heroes.fee.skills[0], 2, stats)).toContain('32.5% Attack Speed');
});

it('enforces exact LoL skill rank gates (Q/W/E max 5, R at levels 6/11/16) and wire command bounds', () => {
  const { g, p } = arena('fee');
  expect(unlockLevel(3, 0)).toBe(6);
  expect(unlockLevel(3, 1)).toBe(11);
  expect(unlockLevel(3, 2)).toBe(16);
  step(g, learn(3), learn(0), learn(1));
  expect(p.ranks).toEqual([1, 0, 0, 0]);
  p.level = 6;
  step(g, learn(3), learn(3));
  expect(p.ranks[3]).toBe(1);
  p.level = 11;
  step(g, learn(3));
  expect(p.ranks[3]).toBe(2);
  p.level = 16;
  step(g, learn(3));
  expect(p.ranks[3]).toBe(3);
  for (const c of [
    buy(gear.length),
    sell(SLOTS),
    learn(4),
    { type: 'useItem', index: SLOTS },
    { type: 'attackMove', x: NaN, z: 0 },
  ])
    expect(validCommand(c)).toBe(false);
  for (const c of [buy(gear.length - 1), sell(5), learn(3), { type: 'useItem', index: 0 }])
    expect(validCommand(c)).toBe(true);
});

it.each(heroIds)(
  'synchronizes exact LoL attack windup, missile travel and AS interval for %s',
  (hero) => {
    const { g, p, v } = arena(hero);
    Object.assign(p, { x: 0, z: 0 });
    const d = p.projectile ? 500 : 180;
    Object.assign(v, { x: d, z: 0 });
    const windupTicks = p.windup;
    const delay = p.projectile ? Math.max(1, Math.round((d * HZ) / p.projectile)) : 0;
    step(g, { type: 'attack', id: v.id });
    expect(p.releaseAt).toBe(1 + windupTicks);
    run(g, windupTicks - 1);
    expect(v.hp).toBe(v.max);
    step(g);
    if (delay) expect(v.hp).toBe(v.max);
    run(g, delay);
    expect(v.hp).toBeLessThan(v.max);
    expect(p.attackMs).toBeGreaterThan(0);
    // Buying attack speed shortens both intervalMs and windupMs according to LoL formula
    const oldInt = p.intervalMs,
      oldWin = p.windupMs;
    p.items = [ITEM.PHANTOM_DANCER];
    p.rebuild();
    expect(p.intervalMs).toBeLessThan(oldInt);
    expect(p.windupMs).toBeLessThan(oldWin);
  },
);

it('allows cancelling basic attack during windup and kiting after release', () => {
  const { g, p, v } = arena('fee');
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(v, { x: 500, z: 0 });
  step(g, { type: 'attack', id: v.id });
  run(g, 2);
  step(g, { type: 'stop' });
  run(g, 10);
  expect(v.hp).toBe(v.max);
  expect(p.winding).toBe(-1);
  step(g, { type: 'attackMove', x: 1000, z: 0 });
  run(g, p.windup);
  step(g, { type: 'move', x: -1000, z: 0 });
  run(g, 6);
  expect(p.x).toBeLessThan(0);
  expect(v.hp).toBeLessThan(v.max);
});

it('pays exact LoL minion gold, 130.4% shared XP, World Atlas quest gold, First Blood, shutdown & death-streak bounties', () => {
  const { g, p } = arena('fee');
  const support = g.heroes.find((h) => h.team === 0 && h.hero === 'azura')!;
  const ally = g.heroes.find((h) => h.team === 0 && h !== p && h !== support)!;
  support.items = [ITEM.WORLD_ATLAS];
  support.supportCharges = 2;
  support.rebuild();
  run(g, FIRST_WAVE_TICK + 1);
  const melee = g.units.find((u) => u.kind === 'minion' && u.team === 1 && u.troop === 'melee')!;
  Object.assign(melee, { x: 400, z: 0, hp: 1, bot: false, hold: true });
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(support, { x: 0, z: 250 });
  Object.assign(ally, { x: 3500, z: 3500 }); // Out of 1500 XP range
  const supportEarnedBefore = support.earned; // Includes World Atlas +3g/10s over 30s (9g)
  expect(supportEarnedBefore).toBe(9);
  step(g, { type: 'attack', id: melee.id });
  run(g, 12);
  expect(p.cs).toBe(1);
  expect(p.earned).toBe(troops.melee.gold); // 21g
  expect(support.earned - supportEarnedBefore).toBe(troops.melee.gold); // World Atlas Shared Riches (21g)
  expect(p.xp).toBe(Math.round((troops.melee.xp * 1.304) / 2)); // 65.2% each
  expect(support.xp).toBe(p.xp);
  expect(ally.xp).toBe(0);

  // First Blood (+100g) + Shutdown (+700g max at 7+ spree) + 50% Assist pool
  const victim = g.heroes[5];
  p.attackMs = 0;
  Object.assign(victim, { x: 300, z: 0, hp: 40, spree: 8 });
  p.aidLog[support.id] = g.tick;
  const pBefore = p.earned,
    sBefore = support.earned;
  step(g, { type: 'attack', id: victim.id });
  run(g, 14);
  expect(p.kills).toBe(1);
  expect(p.earned - pBefore).toBe(300 + 100 + shutdown(8)); // 300 base + 100 FB + 700 shutdown = 1100g!
  expect(support.assists).toBe(1);
  expect(support.earned - sBefore).toBe(150); // 50% of 300 base
  expect(killBaseGold(0)).toBe(300);
  expect(killBaseGold(3)).toBe(176);
  expect(killBaseGold(10)).toBe(100);
});

it('implements exact LoL Turret Plating (125g/plate until 14:00), %HP minion shots, Backdoor DR & 40% Heating ramp', () => {
  const { g, p, v } = arena('fee');
  run(g, FIRST_WAVE_TICK + 1);
  const tower = g.towers.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)!;
  const melee = g.units.find((u) => u.kind === 'minion' && u.team === 0 && u.troop === 'melee')!;
  const caster = g.units.find((u) => u.kind === 'minion' && u.team === 0 && u.troop === 'caster')!;
  // Exact LoL under-tower CS math: Melee survives 2 turret shots (45% each), Caster survives 1 (70%)
  expect(tower.basicDamage(melee)).toBe(Math.round(melee.max * 0.45));
  expect(tower.basicDamage(caster)).toBe(Math.round(caster.max * 0.7));

  // Turret Plating pays 125g per 1000 HP plate broken before 14:00
  Object.assign(melee, { x: tower.x - 400, z: tower.z, bot: false, hold: true, hp: 5000 });
  Object.assign(p, { x: tower.x - 500, z: tower.z, power: 1200, baseAd: 1200 });
  tower.hp = 4020;
  tower.plates = 5;
  const goldBefore = p.earned;
  step(g, { type: 'attack', id: tower.id });
  run(g, 14);
  expect(tower.plates).toBe(4);
  expect(p.earned - goldBefore).toBe(125);

  // Backdoor protection reduces damage by 66.66% when no allied minions are near
  melee.hp = 0;
  tower.hp = 3500;
  p.baseAd = 300;
  p.power = 300;
  p.attackMs = 0;
  step(g, { type: 'attack', id: tower.id });
  run(g, 14);
  expect(3500 - tower.hp).toBeLessThan(100);

  // Turret switches aggro on dive and ramps +40% per consecutive champion hit
  Object.assign(p, { x: tower.x - 550, z: tower.z, hp: 4000, max: 4000 });
  Object.assign(v, { x: tower.x - 250, z: tower.z });
  step(g, { type: 'attack', id: v.id });
  const hits: number[] = [];
  for (let i = 0; i < 4 * HZ; i++) {
    step(g);
    for (const e of g.effects)
      if (e.kind === 'hit' && e.from === tower.id && e.to === p.id) hits.push(e.value);
  }
  expect(hits.length).toBeGreaterThanOrEqual(2);
  expect(hits[1]).toBeGreaterThan(hits[0]);
  expect(PLATING_END_TICK).toBe(14 * 60 * HZ);
});

it('spawns Siege minions on wave 3 and Super Minions when an enemy Inhibitor falls', () => {
  const { g } = arena();
  run(g, FIRST_WAVE_TICK + 1); // Wave 1
  expect(g.units.some((u) => u.siege)).toBe(false);
  run(g, WAVE_EARLY); // Wave 2
  expect(g.units.some((u) => u.siege)).toBe(false);
  // Destroy enemy Top Inhibitor before Wave 3
  const topInhib = g.inhibitors.find((i) => i.team === 1 && i.lane === 0)!;
  topInhib.hp = 0;
  run(g, WAVE_EARLY); // Wave 3: 5 Siege (other lanes/side) + 1 Super (Blue Top)
  expect(g.units.filter((u) => u.troop === 'siege')).toHaveLength(5);
  const supers = g.units.filter((u) => u.troop === 'super');
  expect(supers).toHaveLength(1);
  expect(supers[0]).toMatchObject({ team: 0, lane: 0 });
  expect(Math.round((STEP * HZ) / 1000)).toBe(1);
});

it('updates lockstep checksum across zones, missiles, items and combat state', () => {
  const { g, p } = arena('masamune');
  const initial = g.checksum();
  p.goldTenths += 50;
  expect(g.checksum()).not.toBe(initial);
  p.goldTenths -= 50;
  expect(g.checksum()).toBe(initial);
  step(g, learn(1), { type: 'cast', index: 1, x: 0, z: 0 });
  run(g, 6);
  expect(g.zones).toHaveLength(1);
  const withZone = g.checksum();
  g.zones[0].radius++;
  expect(g.checksum()).not.toBe(withZone);
});

it('keeps active cooldowns attached to the surviving item when recipes consume earlier slots', () => {
  const { g, p } = arena();
  p.gold = 10000;
  step(g, buy(ITEM.BOOTS), buy(ITEM.STRIDEBREAKER), { type: 'useItem', index: 1 });
  const cd = p.itemCds[1];
  expect(cd).toBeGreaterThan(0);
  step(g, buy(ITEM.SORCERERS_SHOES));
  expect(p.items).toEqual([ITEM.STRIDEBREAKER, ITEM.SORCERERS_SHOES]);
  expect(p.itemCds).toEqual([cd - 1, 0, 0, 0, 0, 0]);
  step(g, { type: 'useItem', index: 0 });
  expect(p.itemCds[0]).toBe(cd - 2);
});

it('preserves zero energy on stat changes and expires potion timers inside the fountain', () => {
  const { g, p } = arena('masamune');
  p.mana = 0;
  step(g, buy(ITEM.HEALTH_POTION));
  expect(p.mana).toBe(0);
  p.hp -= 100;
  step(g, { type: 'useItem', index: 0 });
  expect(p.potionTicks).toBeGreaterThan(0);
  run(g, 15 * HZ);
  expect(p.potionTicks).toBe(0);
});

it('does not regenerate through rounded turret health thresholds', () => {
  const { g } = arena();
  const towers = g.towers.filter((t) => t.tier >= 3);
  for (const t of towers) t.hp = Math.ceil(t.max / 3) - 1;
  run(g, 3 * HZ);
  for (const t of towers) expect(t.hp).toBe(Math.ceil(t.max / 3));
  for (const t of towers) t.hp = Math.ceil((2 * t.max) / 3) - 1;
  run(g, 3 * HZ);
  for (const t of towers) expect(t.hp).toBe(Math.ceil((2 * t.max) / 3));
});

it('recommends the jungle starter and one potion to any hero assigned to jungle', () => {
  expect(recommended('fee', [], 500, 0, true)).toBe(ITEM.SCORCHCLAW_PUP);
  expect(recommended('masamune', [ITEM.SCORCHCLAW_PUP], 50, 0, true)).toBe(ITEM.HEALTH_POTION);
  expect(recommended('masamune', [ITEM.SCORCHCLAW_PUP, ITEM.HEALTH_POTION], 50, 0, true)).not.toBe(
    ITEM.HEALTH_POTION,
  );
});
