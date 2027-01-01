import { expect, it } from 'vitest';
import { Game, FIRST_WAVE_TICK, RECALL } from '../src/game/game';
import { heroIds } from '../src/game/heroes';
import { ITEM } from '../src/game/items';
import { solo, fillBots, type Command, HZ } from '../src/game/commands';
import {
  bases,
  findPath,
  fountains,
  groves,
  lanes,
  length,
  LIMIT,
  MAP_SPAN,
  near,
  pt,
  routePoint,
  segmentHits,
} from '../src/game/map';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, count: number) {
  for (let t = 0; t < count; t++) step(g);
}

it('spawns 5v5 Summoner Rift structures and 3 melee + 3 caster waves at 0:30', () => {
  const game = new Game(solo('lancelot'));
  expect(game.heroes.filter((h) => !h.bot)).toHaveLength(1);
  for (const team of [0, 1]) {
    expect(game.heroes.filter((h) => h.team === team)).toHaveLength(5);
    expect(game.towers.filter((t) => t.team === team)).toHaveLength(11); // 3x3 lane + 2 nexus
    expect(game.inhibitors.filter((i) => i.team === team)).toHaveLength(3);
  }
  run(game, FIRST_WAVE_TICK);
  expect(game.units.filter((u) => u.kind === 'minion')).toHaveLength(0);
  step(game); // tick === FIRST_WAVE_TICK spawns wave 1
  for (const team of [0, 1]) {
    for (const lane of [0, 1, 2]) {
      const wave = game.units.filter(
        (u) => u.team === team && u.lane === lane && u.kind === 'minion',
      );
      expect(wave).toHaveLength(6);
      expect(wave.filter((m) => m.troop === 'melee')).toHaveLength(3);
      expect(wave.filter((m) => m.troop === 'caster')).toHaveLength(3);
    }
  }
});

it('fills around each human pick and keeps deliberate duplicates', () => {
  for (const id of heroIds) {
    const seats = solo(id);
    expect(seats[0].hero).toBe(id);
    for (const start of [0, 5])
      expect(new Set(seats.slice(start, start + 5).map((seat) => seat.hero))).toEqual(
        new Set(heroIds),
      );
  }
  const seats = solo('azura');
  seats[1] = { hero: 'azura', bot: false, name: 'Friend' };
  fillBots(seats);
  expect(seats.slice(0, 2).map((seat) => seat.hero)).toEqual(['azura', 'azura']);
  expect(new Set(seats.slice(0, 5).map((seat) => seat.hero)).size).toBe(4);
});

it('reveals a distant point to allies only while Hawkshot is active', () => {
  const g = new Game(solo('fee'));
  const p = g.heroes[0];
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const destination = pt(0, 0);
  expect(g.hasVision(0, destination)).toBe(false);
  expect(g.hasVision(1, destination)).toBe(false);
  step(g, { type: 'learn', index: 2 }, { type: 'cast', index: 2, ...destination });
  run(g, 8 * HZ);
  expect(g.hasVision(p.team, destination)).toBe(true);
  expect(g.hasVision(1 - p.team, destination)).toBe(false);
  run(g, 5 * HZ);
  expect(g.hasVision(p.team, destination)).toBe(false);
});

it('implements Fee (Ashe): Frost Shot, 4-stack Ranger Focus, Volley cone, Hawkshot vision & Crystal Arrow stun', () => {
  const g = new Game(solo('fee'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    enemy = g.heroes[5];
  Object.assign(p, { x: 0, z: 0, level: 6 });
  p.rebuild();
  p.hp = p.max;
  p.mana = p.maxMana;
  Object.assign(enemy, { x: 500, z: 0 });
  // Cannot cast Q before 4 Focus stacks
  step(g, { type: 'learn', index: 0 }, { type: 'cast', index: 0, x: 0, z: 0 });
  expect(p.qActive).toBe(0);
  // Volley applies Frost Shot and deals physical damage once per target
  step(g, { type: 'learn', index: 1 }, { type: 'cast', index: 1, x: 500, z: 0 });
  run(g, 12);
  expect(enemy.frost).toBeGreaterThan(0);
  expect(enemy.slow).toBeGreaterThan(0);
  expect(enemy.hp).toBeLessThan(enemy.max);
  // Hawkshot launches scouting falcon and creates a 5s vision zone
  step(g, { type: 'learn', index: 2 });
  expect(p.eCharges).toBe(1);
  step(g, { type: 'cast', index: 2, x: 700, z: 0 });
  run(g, 18);
  expect(g.zones.some((z) => z.kind === 'vision' && z.team === p.team)).toBe(true);
  // Enchanted Crystal Arrow stuns longer at longer range
  Object.assign(enemy, { x: 2400, z: 0, hp: enemy.max, stun: 0 });
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: 2400, z: 0 });
  run(g, 40);
  expect(enemy.stun).toBeGreaterThan(2 * HZ);
});

it('implements Lancelot (Garen): resourceless Q silence, W shield/DR, E spin armor shred & R true-damage execute', () => {
  const g = new Game(solo('lancelot'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    enemy = g.heroes[5];
  Object.assign(p, { x: 0, z: 0, level: 6 });
  p.rebuild();
  p.hp = p.max;
  Object.assign(enemy, { x: 180, z: 0, hp: 500 });
  // Q cleanses slows, grants MS, and empowers next AA with Silence
  p.addSlow(20, 60);
  p.addSlow(50, 40);
  step(g, { type: 'learn', index: 0 }, { type: 'cast', index: 0, x: 0, z: 0 });
  expect(p.slow).toBe(0);
  expect(p.qEmpower).toBeGreaterThan(0);
  step(g, { type: 'attack', id: enemy.id });
  run(g, 10);
  expect(enemy.silence).toBeGreaterThan(0);
  // W Courage gives Shield and 30% DR
  step(g, { type: 'learn', index: 1 }, { type: 'cast', index: 1, x: 0, z: 0 });
  expect(p.shield).toBeGreaterThan(0);
  expect(p.drUntil).toBeGreaterThan(g.tick);
  // E Judgment spins and shreds armor after 6 hits
  enemy.hp = enemy.max;
  step(g, { type: 'learn', index: 2 }, { type: 'cast', index: 2, x: 0, z: 0 });
  run(g, 3 * HZ + 2);
  expect(enemy.armorShred).toBeGreaterThan(0);
  // R Demacian Justice executes wounded champion with exact True Damage ignoring armor
  // Level 1 Fee has 640 max HP -> at 240 HP, missing = 400 -> 150 + 25% of 400 = 250 True Damage!
  enemy.armor = 500;
  enemy.hp = 240;
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: enemy.x, z: enemy.z });
  run(g, 12);
  expect(enemy.alive).toBe(false);
});

it('implements Azura (Seraphine): Stage Presence Echo double-cast W heal, E CC upgrade & extending R Charm', () => {
  const g = new Game(solo('azura'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    ally = g.heroes[1],
    enemy = g.heroes[5];
  Object.assign(p, { x: 0, z: 0, level: 6 });
  p.rebuild();
  p.mana = p.maxMana;
  Object.assign(ally, { x: 300, z: 0 });
  ally.hp = ally.max - 250;
  Object.assign(enemy, { x: 900, z: 0 });
  // Build 2 Echo stacks with Q & E (E slows enemy), then Echo W triggers Shield + delayed missing-HP Heal!
  step(g, { type: 'learn', index: 0 }, { type: 'learn', index: 1 }, { type: 'learn', index: 2 });
  step(g, { type: 'cast', index: 0, x: 900, z: 0 });
  run(g, 10);
  step(g, { type: 'cast', index: 2, x: 900, z: 0 });
  run(g, 20);
  expect(enemy.slow).toBeGreaterThan(0);
  expect(p.echoCount).toBe(2);
  // 3rd spell W echoes -> second cast sees shield already active -> schedules missing-HP heal!
  step(g, { type: 'cast', index: 1, x: 0, z: 0 });
  run(g, 15);
  expect(ally.shield).toBeGreaterThan(0);
  expect(p.wHealTimer).toBeGreaterThan(0);
  const hpBeforeHeal = ally.hp;
  run(g, 3 * HZ);
  expect(ally.hp).toBeGreaterThan(hpBeforeHeal);
  // R Encore extends range through ally to charm distant enemy > 1200 units away!
  Object.assign(ally, { x: 700, z: 0 });
  Object.assign(enemy, { x: 1650, z: 0 });
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: 700, z: 0 });
  run(g, 35);
  expect(enemy.charm).toBeGreaterThan(0);
});

it('implements Masamune (Akali): 200 Energy, Twilight Shroud invisibility, E1/E2 dash & R1/R2 execute', () => {
  const g = new Game(solo('masamune'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    enemy = g.heroes[5];
  Object.assign(p, { x: 0, z: 0, level: 6 });
  p.rebuild();
  Object.assign(enemy, { x: 420, z: 0 });
  expect(p.mana).toBe(200);
  // W Twilight Shroud boosts max Energy to 300 and grants invisibility
  p.mana = 50;
  step(g, { type: 'learn', index: 1 }, { type: 'cast', index: 1, x: 0, z: 0 });
  run(g, 8);
  expect(p.mana).toBeGreaterThanOrEqual(150);
  expect(p.invis).toBe(true);
  expect(g.hasVision(enemy.team, p)).toBe(true);
  expect(g.visible(enemy.team, p)).toBe(false);
  // E1 marks enemy, E2 dashes directly to enemy
  step(g, { type: 'learn', index: 2 }, { type: 'cast', index: 2, x: 420, z: 0 });
  run(g, 16);
  expect(p.markTarget).toBe(enemy.id);
  expect(p.aimShape(2, g.tick)).toBe('self');
  step(g, { type: 'cast', index: 2, x: 420, z: 0 });
  run(g, 18);
  expect(near(p, enemy, 200)).toBe(true);
  // R1 dashes through enemy, R2 unlocks after 2.5s and executes wounded target
  enemy.hp = 120;
  expect(p.aimShape(3, g.tick)).toBe('target');
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: enemy.x, z: enemy.z });
  run(g, Math.round(2.6 * HZ));
  expect(p.isRecastReady(3, g.tick)).toBe(true);
  expect(p.aimShape(3, g.tick)).toBe('dash');
  if (enemy.alive) {
    step(g, { type: 'cast', index: 3, x: enemy.x, z: enemy.z });
    run(g, 10);
  }
  expect(enemy.alive).toBe(false);
});

it('implements Efrigid (Lissandra): Q shatter, W root, E blink recast, R self-stasis & Passive Frozen Thrall', () => {
  const g = new Game(solo('efrigid'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0],
    enemy = g.heroes[5],
    behind = g.heroes[6];
  Object.assign(p, { x: 0, z: 0, level: 6 });
  p.rebuild();
  p.mana = p.maxMana;
  Object.assign(enemy, { x: 400, z: 0 });
  Object.assign(behind, { x: 540, z: 0 });
  // Q Ice Shard hits first enemy and shatters onto enemy behind
  step(g, { type: 'learn', index: 0 }, { type: 'cast', index: 0, x: 400, z: 0 });
  run(g, 14);
  expect(enemy.hp).toBeLessThan(enemy.max);
  expect(behind.hp).toBeLessThan(behind.max);
  // W Ring of Frost roots instantly
  Object.assign(enemy, { x: 300, z: 0 });
  step(g, { type: 'learn', index: 1 }, { type: 'cast', index: 1, x: 0, z: 0 });
  expect(enemy.root).toBeGreaterThan(0);
  // E Glacial Path claw -> E2 recast blinks Efrigid forward
  step(g, { type: 'learn', index: 2 }, { type: 'cast', index: 2, x: 1000, z: 0 });
  run(g, 12);
  expect(p.clawId).toBeGreaterThan(0);
  step(g, { type: 'cast', index: 2, x: 0, z: 0 });
  expect(p.x).toBeGreaterThan(200);
  // R Frozen Tomb self-cast grants invulnerable Stasis + heals + spawns blizzard
  p.hp = 200;
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: p.x, z: p.z });
  run(g, 10);
  expect(p.stasis).toBeGreaterThan(0);
  expect(p.hp).toBeGreaterThan(200);
  // Passive Frozen Thrall spawns when enemy champion dies nearby
  p.stasis = 0;
  enemy.hp = 1;
  Object.assign(enemy, { x: p.x + 250, z: p.z });
  step(g, { type: 'attack', id: enemy.id });
  run(g, 12);
  expect(enemy.alive).toBe(false);
  expect(g.thralls).toHaveLength(1);
});

it('enforces full Summoner Rift structure lock chain: T1 -> T2 -> T3 -> Inhibitor -> Nexus Turrets -> Nexus', () => {
  const g = new Game();
  const t1 = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!;
  const t2 = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 2)!;
  const t3 = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 3)!;
  const inhib = g.inhibitors.find((i) => i.team === 0 && i.lane === 1)!;
  const nexusTs = g.towers.filter((t) => t.team === 0 && t.tier === 4);
  const nexus = g.cores[0];

  expect(g.locked(t1)).toBe(false);
  expect(g.locked(t2)).toBe(true);
  t1.hp = 0;
  expect(g.locked(t2)).toBe(false);
  expect(g.locked(t3)).toBe(true);
  t2.hp = 0;
  expect(g.locked(t3)).toBe(false);
  expect(g.locked(inhib)).toBe(true);
  t3.hp = 0;
  expect(g.locked(inhib)).toBe(false);
  expect(g.locked(nexusTs[0])).toBe(true);
  inhib.hp = 0;
  expect(g.locked(nexusTs[0])).toBe(false);
  expect(g.locked(nexus)).toBe(true);
  nexusTs[0].hp = 0;
  expect(g.locked(nexus)).toBe(true);
  nexusTs[1].hp = 0;
  expect(g.locked(nexus)).toBe(false);
});

it('matches Summoner Rift dimensions (~14,800 x 14,800), symmetric lanes, and routes around forest islands', () => {
  expect(MAP_SPAN).toBe(15200);
  expect(LIMIT * 2).toBeGreaterThanOrEqual(14300);
  // Fountain-to-fountain diagonal ~19,570 LoL units; Nexus-to-Mid-center ~8,287 units (~25.5s walk at 325 MS)
  const diag = length(fountains[1].x - fountains[0].x, fountains[1].z - fountains[0].z);
  expect(diag).toBeGreaterThan(19000);
  expect(diag).toBeLessThan(20500);
  const nexusToMid = length(bases[0].x, bases[0].z);
  expect(nexusToMid / 325).toBeGreaterThan(24);
  expect(nexusToMid / 325).toBeLessThan(27);
  // Every lane & structure is strictly mirrored across the river and clear of forest groves
  for (const lane of [0, 1, 2]) {
    for (let i = 0; i <= 10; i++) {
      const a = routePoint(0, lane, i),
        b = routePoint(1, lane, i);
      expect([b.x, b.z]).toEqual([a.z, a.x]);
      expect(groves.some((g) => near(a, g, g.r))).toBe(false);
    }
    for (let i = 1; i < lanes[lane].length; i++) {
      expect(groves.some((g) => segmentHits(lanes[lane][i - 1], lanes[lane][i], g, g.r))).toBe(
        false,
      );
    }
  }
  const start = pt(-6200, 0),
    end = pt(-550, -5900);
  const path = findPath(start, end);
  expect(path.length).toBeGreaterThan(1);
  expect(path.at(-1)).toEqual(end);
  let last = start;
  for (const to of path) {
    expect(groves.some((g) => segmentHits(last, to, g, g.r))).toBe(false);
    last = to;
  }
});

it('supports Health Potion healing, Zhonya Stasis, and 8s Recall interrupted by move or HP damage', () => {
  const g = new Game(solo('efrigid'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0];
  p.gold = 4000;
  step(
    g,
    { type: 'buy', index: ITEM.HEALTH_POTION },
    { type: 'buy', index: ITEM.ZHONYAS_HOURGLASS },
  );
  p.x = 0;
  p.z = 0;
  p.hp = 300;
  step(g, { type: 'useItem', index: 0 });
  run(g, 15 * HZ + 10);
  expect(p.hp).toBeGreaterThanOrEqual(420);
  // Zhonya's Hourglass Stasis
  step(g, { type: 'useItem', index: 0 }); // slot 0 is now Zhonya's after potion consumed
  expect(p.stasis).toBe(Math.round(2.5 * HZ));
  run(g, p.stasis + 1);
  // 8-second Recall
  step(g, { type: 'recall' });
  step(g, { type: 'move', x: 200, z: 0 });
  expect(p.recall).toBe(0);
  step(g, { type: 'recall' });
  run(g, RECALL - 1);
  expect(p.inBase).toBe(false);
  step(g);
  expect(p.inBase).toBe(true);
});

it(
  'runs a reproducible deterministic AI match with identical lockstep checksums',
  { tags: 'simulation' },
  () => {
    const a = new Game(),
      b = new Game();
    let peak = 0;
    for (let i = 0; i < 4 * 60 * HZ && a.winner === -1; i++) {
      step(a);
      step(b);
      peak = Math.max(peak, a.units.length);
      if (i % 120 === 0) expect(a.checksum()).toBe(b.checksum());
    }
    expect(peak).toBeGreaterThan(40);
    expect(peak).toBeLessThan(220);
    expect(a.checksum()).toBe(b.checksum());
    expect(a.heroes.some((h) => h.items.length > 0 && h.cs > 0)).toBe(true);
  },
);

it('matches LoL separate pathRadius vs gameplay radius, local unit steering, and Ghosting', () => {
  const g = new Game(solo('lancelot'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true });
  const p = g.heroes[0];
  const blocker = g.heroes[1];

  // Separate gameplay radius (65) vs smaller LoL pathing radius (35)
  expect(p.radius).toBe(65);
  expect(p.pathRadius).toBe(35);

  // Two overlapping non-ghosted champions separate to ~70 (35 + 35), NOT 130 (65 + 65)!
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(blocker, { x: 10, z: 0 });
  run(g, 10);
  const sep = length(p.x - blocker.x, p.z - blocker.z);
  expect(sep).toBeGreaterThanOrEqual(66);
  expect(sep).toBeLessThan(85);

  // Non-ghosted walking champion smoothly curves around a stationary unit directly in its path
  Object.assign(p, { x: -140, z: 0, hold: false });
  Object.assign(blocker, { x: 0, z: 0, hold: true });
  step(g, { type: 'move', x: 260, z: 0 });
  run(g, 12);
  expect(Math.abs(p.z)).toBeGreaterThan(20);

  // Ghosting via Garen E (Judgment): walks straight through a stationary champion with zero deflection!
  Object.assign(p, { x: -120, z: 0, hold: false, level: 3 });
  Object.assign(blocker, { x: 0, z: 0, hold: true });
  step(g, { type: 'learn', index: 2 }, { type: 'cast', index: 2, x: 0, z: 0 });
  expect(p.ghosted).toBe(true);
  step(g, { type: 'move', x: 200, z: 0 });
  run(g, 14);
  expect(p.x).toBeGreaterThan(40);
  expect(Math.abs(p.z)).toBeLessThan(5);

  // Ghosting via Phantom Dancer (Spectral Waltz) ignores unit collision, yet still collides with turrets!
  p.eSpinTicks = 0;
  expect(p.ghosted).toBe(false);
  p.items = [ITEM.PHANTOM_DANCER];
  p.rebuild();
  expect(p.ghosted).toBe(true);
  Object.assign(p, { x: 0, z: 0, hold: true });
  Object.assign(blocker, { x: 0, z: 0, hold: true });
  run(g, 5);
  expect(length(p.x - blocker.x, p.z - blocker.z)).toBe(0);
  // Still pushed out of solid turret footprint (pathRadius 35 + tower radius 88 = 123)
  const tower = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!;
  Object.assign(p, { x: tower.x + 15, z: tower.z, hold: true });
  run(g, 12);
  expect(length(p.x - tower.x, p.z - tower.z)).toBeGreaterThanOrEqual(
    p.pathRadius + tower.radius - 2,
  );
});

it('projects clicks near a grove centre to its rim without overshooting diagonally', () => {
  const grove = groves[0];
  const path = findPath(bases[0], pt(grove.x + 1, grove.z + 1));
  const end = path.at(-1)!;
  expect(near(end, grove, grove.r)).toBe(false);
  expect(near(end, grove, grove.r + 3)).toBe(true);
});
