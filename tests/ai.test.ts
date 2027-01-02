import { expect, it } from 'vitest';
import { AI_GOAL, leadTarget } from '../src/game/ai';
import { HZ, solo, type Command } from '../src/game/commands';
import { FIRST_WAVE_TICK, Game, type Unit } from '../src/game/game';
import { ITEM, purchase } from '../src/game/items';
import { bases, dist2, near, pt, routePoint } from '../src/game/map';
import { BARON_SPAWN_TICK, CAMP_SPAWN_TICK, DRAGON_SPAWN_TICK } from '../src/game/jungle';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, ticks: number) {
  for (let i = 0; i < ticks; i++) step(g);
}

function countReversals(g: Game, bot: Unit, ticks: number) {
  let turns = 0;
  for (let i = 0; i < ticks; i++) {
    const { dx, dz } = bot;
    step(g);
    // A change of more than 120 degrees, including across the +/- pi seam.
    const dot = dx * bot.dx + dz * bot.dz;
    if (dot < -0.5 * Math.hypot(dx, dz) * Math.hypot(bot.dx, bot.dz)) turns++;
  }
  return turns;
}

// Isolate selected heroes in Mid arena while parking all other heroes safely in their fountains.
function duelSetup() {
  const g = new Game(solo('fee'));
  for (const h of g.heroes) {
    h.bot = false;
    h.hold = true;
    h.x = h.team === 0 ? -6800 : 6800;
    h.z = h.team === 0 ? 6800 : -6800;
  }
  return g;
}

it('leads moving targets accurately with velocity prediction and aims directly at CCd targets', () => {
  const g = duelSetup();
  const shooter = g.heroes[0];
  const target = g.heroes[5];
  Object.assign(shooter, { x: 0, z: 0 });
  Object.assign(target, { x: 800, z: 0, vx: 0, vz: 16 }); // Moving south at 320 u/s

  const predicted = leadTarget(shooter, target, 250, 1600);
  expect(predicted.x).toBe(800);
  expect(predicted.z).toBeGreaterThan(180);

  // Stunned targets should NOT be over-led
  target.stun = 20;
  expect(leadTarget(shooter, target, 250, 1600)).toEqual(pt(800, 0));
});

it('actively sidesteps incoming enemy Enchanted Crystal Arrow skillshots', () => {
  const g = duelSetup();
  const shooter = g.heroes[0]; // Human Fee (team 0)
  const victim = g.heroes[5]; // Bot Fee (team 1)
  Object.assign(shooter, { x: -1200, z: 0, level: 6 });
  shooter.rebuild();
  shooter.mana = shooter.maxMana;
  Object.assign(victim, { x: 200, z: 0, bot: true, hold: false, level: 6 });
  victim.rebuild();
  victim.hp = victim.max;

  // Fire Crystal Arrow straight at victim along +x axis
  step(g, { type: 'learn', index: 3 }, { type: 'cast', index: 3, x: 200, z: 0 });
  run(g, 35);

  // Bot must sidestep off the z=0 centerline and completely avoid the stun!
  expect(Math.abs(victim.z)).toBeGreaterThan(130);
  expect(victim.stun).toBe(0);
  expect(victim.hp).toBe(victim.max);
});

it('kites melee threats backward during ranged auto-attack cooldowns', () => {
  const g = duelSetup();
  const ranged = g.heroes[0]; // Bot Fee (team 0)
  const melee = g.heroes[6]; // Lancelot (team 1, human-walked toward Fee)
  Object.assign(ranged, { x: 0, z: 0, bot: true, hold: false, level: 3 });
  ranged.rebuild();
  ranged.hp = ranged.max;
  Object.assign(melee, { x: 420, z: 0, bot: false, hold: false, level: 3 });
  melee.rebuild();
  melee.hp = melee.max;

  const startX = ranged.x;
  for (let i = 0; i < 3 * HZ; i++) {
    // Keep Lancelot walking directly toward Fee
    melee.walk = pt(-1, 0);
    g.step({ tick: g.tick, orders: [], leavers: [] });
  }

  // Fee must have kited backward (-x direction) while landing Frosted attacks on Lancelot!
  expect(ranged.x).toBeLessThan(startX - 180);
  expect(melee.hp).toBeLessThan(melee.max);
  expect(melee.frost).toBeGreaterThan(0);
});

it('kites around a flanker instead of retreating directly through them', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const flanker = g.heroes[6];
  Object.assign(bot, {
    x: 0, z: 0, bot: true, hold: false, attackMs: 850, cooldowns: [200, 200, 200, 200],
  });
  Object.assign(flanker, { x: -230, z: 230 });
  const start = dist2(bot, flanker);
  expect(countReversals(g, bot, 7)).toBeLessThanOrEqual(1);
  expect(dist2(bot, flanker)).toBeGreaterThan(start);
});

it('sidesteps an incoming arrow without switching sides in a narrow passage', () => {
  const g = duelSetup();
  const bot = g.heroes[5];
  g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!.hp = 0;
  Object.assign(bot, {
    x: -1176,
    z: 1265,
    bot: true,
    hold: false,
    cooldowns: [200, 200, 200, 200],
  });
  const start = pt(-2412, 2350);
  g.missiles.push({
    id: 9994,
    fromId: g.heroes[0].id,
    team: 0,
    skillIndex: 3,
    rank: 1,
    kind: 'crystalArrow',
    a: start,
    b: pt(8654, -8882),
    head: start,
    speed: 1600,
    radius: 130,
    traveled: 0,
    maxRange: 16000,
    hit: new Set(),
    groupId: 9994,
  });
  expect(countReversals(g, bot, 25)).toBeLessThanOrEqual(2);
  expect(bot.hp).toBe(bot.max);
});

it('keeps pursuing around a ground bomb instead of dodging and re-entering every tick', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const foe = g.heroes[5];
  Object.assign(bot, { x: -440, z: 0, bot: true, hold: false, cooldowns: [200, 200, 200, 200] });
  Object.assign(g.heroes[1], { x: -500, z: 300 });
  Object.assign(foe, { x: 550, z: 0 });
  g.zones.push({
    id: 9995,
    kind: 'timeBomb',
    fromId: g.heroes[7].id,
    team: 1,
    x: 0,
    z: 0,
    radius: 350,
    until: 2 * HZ,
    nextTick: 0,
    damage: 200,
    slowPct: 0,
    targetId: -1,
  });
  expect(countReversals(g, bot, 2 * HZ)).toBeLessThanOrEqual(2);
  expect(bot.hp).toBe(bot.max);
  expect(bot.target).toBe(foe.id);
  run(g, 3 * HZ);
  expect(foe.hp).toBeLessThan(foe.max);
});

it('closes on a threat outside the defense point without turning back at the arrival radius', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const foe = g.heroes[5];
  Object.assign(bot, {
    x: 235,
    z: 0,
    bot: true,
    hold: false,
    aiGoal: AI_GOAL.DEFEND,
    aiGoalX: 0,
    aiGoalZ: 0,
    cooldowns: [200, 200, 200, 200],
  });
  Object.assign(foe, { x: 1200, z: 0 });
  expect(countReversals(g, bot, HZ - 1)).toBeLessThanOrEqual(1);
  expect(bot.target).toBe(foe.id);
  expect(bot.winding).toBe(foe.id);
});

it('allows an immediate turn, filters a reversal, and still responds to a dodge', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  Object.assign(bot, { x: 0, z: 0, dx: 16, dz: 0, vx: 16, vz: 0, bot: true, hold: false });
  g.botMove(bot, pt(-400, 0));
  const turned = bot.x;
  expect(turned).toBeLessThan(0);
  g.tick++;
  g.botMove(bot, pt(400, 0));
  expect(bot.x).toBe(turned);
  g.tick++;
  Object.assign(bot, { aiCommitKind: 1, aiCommitUntil: g.tick + 7 });
  g.botMove(bot, pt(400, 0));
  expect(bot.x).toBeGreaterThan(turned);
});

it('does not alternate between a chase and dragon as an ally comes into range', () => {
  const g = duelSetup();
  const bot = g.heroes[7];
  Object.assign(bot, {
    x: 0, z: 0, bot: true, hold: false, hp: Math.round(bot.max * 0.62),
    aiGoal: AI_GOAL.OBJECTIVE, aiGoalX: -2300, aiGoalZ: 0,
    cooldowns: [200, 200, 200, 200],
  });
  Object.assign(g.heroes[6], { x: -1328, z: 0 });
  Object.assign(g.heroes[0], { x: 920, z: 0 });
  expect(countReversals(g, bot, HZ - 1)).toBeLessThanOrEqual(2);
});

it('keeps a clear turret exit beside the mid river wall', () => {
  const g = duelSetup();
  const bot = g.heroes[6];
  const tower = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!;
  Object.assign(bot, { x: -1236, z: 1902, bot: true, hold: false });
  // The wall and second turret force a detour across the lane.
  expect(countReversals(g, bot, 4 * HZ)).toBeLessThanOrEqual(2);
  expect(bot.alive).toBe(true);
  expect(near(bot, tower, tower.range + tower.radius + bot.radius)).toBe(false);
});

it('escapes a turret when a ground bomb blocks the straight exit', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const tower = g.towers.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)!;
  Object.assign(bot, { x: 920, z: -920, bot: true, hold: false });
  const bomb = {
    id: 9995,
    kind: 'timeBomb' as const,
    fromId: g.heroes[7].id,
    team: 1,
    x: 584,
    z: -584,
    radius: 350,
    until: 3 * HZ,
    nextTick: 0,
    damage: 200,
    slowPct: 0,
    targetId: -1,
  };
  g.zones.push(bomb);
  for (let i = 0; i < 2 * HZ; i++) {
    step(g);
    expect(near(bot, bomb, bomb.radius + bot.radius)).toBe(false);
  }
  expect(bot.alive).toBe(true);
  expect(near(bot, tower, tower.range + tower.radius + bot.radius)).toBe(false);
});

it('finishes escaping turret aggro even with a friendly minion under the tower', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[0];
  const t = g.towers.find((u) => u.team === 1 && u.lane === 1 && u.tier === 1)!;
  const m = g.units.find((u) => u.kind === 'minion' && u.team === 0)!;
  Object.assign(m, { x: t.x - 300, z: t.z, bot: false });
  Object.assign(bot, { x: t.x - 940, z: t.z, bot: true, hold: false });
  Object.assign(t, { aggro: bot.id, angryUntil: g.tick + 2 * HZ });
  expect(countReversals(g, bot, HZ)).toBeLessThanOrEqual(2);
  expect(near(t, bot, t.range + t.radius + 115)).toBe(false);
});

it.each([
  [5614, 86],
  [5461, 3],
])('holds a safe spot near a side lane turret at (%i, %i)', (x, z) => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[0];
  Object.assign(bot, { x, z, wp: 7, bot: true, hold: false });
  expect(countReversals(g, bot, 2 * HZ)).toBeLessThanOrEqual(2);
});

it('retreats to safety when the path behind a friendly turret is blocked', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[9];
  Object.assign(g.heroes[3], { x: -35, z: -527 });
  Object.assign(bot, {
    x: 518,
    z: -1636,
    bot: true,
    hold: false,
    hp: 65,
    cooldowns: [200, 200, 200, 200],
  });
  expect(countReversals(g, bot, 2 * HZ)).toBeLessThanOrEqual(2);
  expect(near(bot, g.heroes[3], 1400)).toBe(false);
});

it('finishes a detour around the top lane cliff when the direct route just grazes it', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[5];
  Object.assign(bot, { x: -652, z: -5354, lane: 0, wp: 4, speed: 380, bot: true, hold: false });
  const goal = routePoint(bot.team, 0, 4);
  const before = Math.sqrt(dist2(bot, goal));
  expect(countReversals(g, bot, 5 * HZ)).toBeLessThanOrEqual(3);
  expect(Math.sqrt(dist2(bot, goal))).toBeLessThan(before - 500);
});

it('passes a friendly base turret before taking a shortcut to mid', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[5];
  Object.assign(bot, { x: 2961, z: -6184, lane: 1, wp: 1, speed: 380, bot: true, hold: false });
  const goal = routePoint(bot.team, 1, 1);
  expect(countReversals(g, bot, 5 * HZ)).toBeLessThanOrEqual(3);
  expect(near(bot, goal, 1500)).toBe(true);
});

it('keeps pursuing a visible hero when a detour takes the bot outside its scan radius', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[6];
  const foe = g.heroes[1];
  Object.assign(foe, { x: 2745, z: -5167 });
  Object.assign(bot, {
    x: 3164,
    z: -6458,
    wp: 2,
    bot: true,
    hold: false,
    aiFocusId: foe.id,
    aiFocusUntil: g.tick + HZ,
    chase: [pt(3180, -6580), pt(foe.x, foe.z)],
    cooldowns: [200, 200, 200, 200],
  });
  expect(countReversals(g, bot, 3 * HZ)).toBeLessThanOrEqual(3);
  expect(near(bot, foe, 1070)).toBe(true);
});

it('keeps a favorable pursuit when another enemy briefly crosses the vision boundary', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[7];
  const foe = g.heroes[2];
  const second = g.heroes[3];
  Object.assign(bot, { x: 0, z: 0, bot: true, hold: false, cooldowns: [200, 200, 200, 200] });
  Object.assign(foe, { x: -1100, z: 0, hp: Math.round(foe.max * 0.45) });
  Object.assign(second, { x: -1360, z: 0 });
  step(g);
  expect(bot.target).toBe(foe.id);
  expect(g.visible(bot.team, second)).toBe(true);
  step(g);
  expect(bot.target).toBe(foe.id);
});

it('continues a detour toward the last sighting without targeting a hero in fog', () => {
  const g = duelSetup();
  g.tick = 80 * HZ;
  const bot = g.heroes[0];
  const foe = g.heroes[5];
  Object.assign(foe, { x: 2319, z: 4876, hp: 35, brushRevealUntil: g.tick + HZ });
  Object.assign(bot, {
    x: 1207,
    z: 5638,
    wp: 4,
    bot: true,
    hold: false,
    aiFocusId: foe.id,
    aiFocusUntil: g.tick + HZ,
    chase: [pt(220, 5203), pt(foe.x, foe.z)],
    cooldowns: [200, 200, 200, 200],
  });
  step(g);
  expect(bot.target).toBe(foe.id);
  expect(g.visible(bot.team, foe)).toBe(false);
  expect(countReversals(g, bot, 10)).toBe(0);
  expect(bot.target).toBe(-1);
  expect(bot.x).toBeLessThan(1100);
});

it.each([
  { x: -2477, z: 688, chasing: false },
  { x: -2403, z: 658, chasing: true },
])('continues around the wolf camp wall from ($x, $z)', ({ x, z, chasing }) => {
  const g = duelSetup();
  g.tick = CAMP_SPAWN_TICK - 1;
  step(g);
  const bot = g.heroes[3];
  const camp = g.camps.find((c) => c.type === 'wolves' && c.side === bot.team)!;
  Object.assign(bot, {
    x,
    z,
    target: chasing ? camp.aliveIds.at(-1) : -1,
    bot: true,
    hold: false,
    aiGoal: AI_GOAL.JUNGLE,
    aiGoalX: camp.x,
    aiGoalZ: camp.z,
    aiHysteresis: g.tick + 5 * HZ,
  });
  expect(countReversals(g, bot, 4 * HZ)).toBeLessThanOrEqual(3);
  expect(near(bot, camp, 450)).toBe(true);
  expect(camp.aliveIds).toContain(bot.target);
});

it('keeps a wave target through small distance changes but switches for a last hit', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[0];
  const [a, b] = g.units.filter((u) => u.kind === 'minion' && u.team === 1);
  Object.assign(bot, { x: 0, z: 0, bot: true, hold: false, cooldowns: [200, 200, 200, 200] });
  Object.assign(a, { x: 850, z: 0, bot: false });
  Object.assign(b, { x: -860, z: 0, bot: false });
  step(g);
  expect(bot.target).toBe(a.id);
  b.x = -780;
  step(g);
  expect(bot.target).toBe(a.id);
  b.hp = 10;
  step(g);
  expect(bot.target).toBe(b.id);
});

it('executes precision last-hitting while Support Azura leaves CS for ADC with World Atlas', () => {
  const g = duelSetup();
  const adc = g.heroes[0]; // Bot Fee (team 0)
  const sup = g.heroes[2]; // Bot Azura (team 0)
  sup.items = [ITEM.WORLD_ATLAS];
  sup.supportCharges = 3;
  sup.rebuild();

  run(g, FIRST_WAVE_TICK + 1);
  // Place ADC, Support, and 4 low-HP enemy minions in Mid lane right after Wave 1 spawns
  Object.assign(adc, { x: -420, z: 0, bot: true, hold: false, lane: 1, wp: 5 });
  Object.assign(sup, { x: -620, z: 120, bot: true, hold: false, lane: 1, wp: 5 });
  const enemyMinions = g.units
    .filter((u) => u.kind === 'minion' && u.team === 1 && u.lane === 1)
    .slice(0, 4);
  enemyMinions.forEach((m, i) => {
    Object.assign(m, { x: 40 + i * 35, z: -40 + i * 25, hp: 50, bot: false, hold: true });
  });

  const supGoldBefore = sup.supportGold;
  run(g, 8 * HZ);

  expect(adc.cs).toBeGreaterThanOrEqual(3);
  expect(sup.cs).toBe(0);
  expect(sup.supportGold).toBeGreaterThan(supGoldBefore);
});

it('plays Lancelot (Garen) smartly: cleanses slows with Q and executes accurately with R', () => {
  const g = duelSetup();
  const garen = g.heroes[1]; // Bot Lancelot (team 0)
  const foe = g.heroes[5]; // Enemy Fee (team 1, stationary)
  Object.assign(garen, { x: 0, z: 0, bot: true, hold: false, level: 6 });
  garen.ranks = [1, 1, 1, 1];
  garen.rebuild();
  garen.hp = garen.max;
  garen.addSlow(50, 40);

  // Foe is 420 units away at full HP -> Garen should cleanse the slow with Q immediately!
  Object.assign(foe, { x: 420, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  run(g, 3);
  expect(garen.slow).toBe(0);
  expect(garen.msBuff).toBeGreaterThan(0);

  // Drop foe into exact Demacian Justice lethal execute range (missing HP -> true damage kill)
  Object.assign(foe, { x: garen.x + 260, z: garen.z, hp: 220, armor: 400 });
  run(g, 16);
  expect(foe.alive).toBe(false);
});

it('plays Azura (Seraphine) smartly: deliberately prioritizes Echo W heal when allies are hurt', () => {
  const g = duelSetup();
  const azura = g.heroes[2]; // Bot Azura (team 0)
  const ally = g.heroes[0]; // Wounded ally Fee (team 0)
  const enemy = g.heroes[5]; // Nearby enemy
  Object.assign(azura, { x: 0, z: 0, bot: true, hold: false, level: 6, echoCount: 2 });
  azura.ranks = [1, 2, 1, 1];
  azura.rebuild();
  azura.hp = azura.max;
  azura.mana = azura.maxMana;
  Object.assign(ally, { x: 250, z: 0, hp: 280 });
  Object.assign(enemy, { x: 900, z: 0 });

  run(g, 16);
  // Echo W casts W twice -> second cast sees shield -> triggers delayed missing-HP AoE heal!
  expect(ally.shield).toBeGreaterThan(0);
  expect(azura.wHealTimer).toBeGreaterThan(0);
});

it('plays Masamune (Akali) smartly: crosses Assassin Mark ring and avoids suicide E2 under untanked tower', () => {
  const g = duelSetup();
  const akali = g.heroes[3]; // Bot Masamune (team 0)
  const enemy = g.heroes[5]; // Enemy Fee (team 1)
  Object.assign(akali, { x: 0, z: 0, bot: true, hold: false, level: 6 });
  akali.ranks = [3, 1, 1, 1];
  akali.rebuild();
  akali.hp = akali.max;
  akali.mana = 200;

  // 1) Spawn Assassin's Mark ring centered at (400, 0) with radius 500 -> Akali at (0,0) is 400 from center (100 from edge!)
  // Put R & E on CD and AA on cooldown so she steps out across the ring edge to arm Swinging Kama!
  Object.assign(enemy, { x: 400, z: 0 });
  akali.cooldowns = [0, 400, 400, 1200];
  akali.attackMs = 800;
  g.zones.push({
    id: 9999,
    kind: 'assassinRing',
    fromId: akali.id,
    team: akali.team,
    x: 400,
    z: 0,
    radius: 500,
    until: g.tick + 4 * HZ,
    nextTick: 0,
    damage: 0,
    slowPct: 0,
    targetId: enemy.id,
  });
  run(g, 15);
  expect(akali.passiveReady).toBeGreaterThan(0);

  // 2) Enemy marked under a LIVE UN-TANKED enemy turret at full HP -> Akali must NOT suicide-dash E2!
  const enemyMidT1 = g.towers.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)!;
  Object.assign(enemy, { x: enemyMidT1.x + 120, z: enemyMidT1.z - 120, hp: enemy.max });
  Object.assign(akali, {
    x: enemyMidT1.x - 1050,
    z: enemyMidT1.z + 1050,
    markTarget: enemy.id,
    markUntil: g.tick + 3 * HZ,
    hp: Math.round(akali.max * 0.55),
  });
  run(g, 15);
  expect(near(akali, enemyMidT1, enemyMidT1.range)).toBe(false);
});

it('plays Efrigid (Lissandra) smartly: self-R stasis at low HP, Q shatter through minion, and E2 blink escape', () => {
  const g = duelSetup();
  const liss = g.heroes[4]; // Bot Efrigid (team 0)
  const foe = g.heroes[5]; // Enemy Fee (team 1)
  Object.assign(liss, { x: 0, z: 0, bot: true, hold: false, level: 6 });
  liss.ranks = [3, 1, 1, 1];
  liss.rebuild();
  liss.mana = liss.maxMana;

  // 1) Low HP with enemy right in Frozen Tomb blizzard range -> Self-R Stasis + Heal!
  liss.hp = Math.round(liss.max * 0.3);
  Object.assign(foe, { x: 320, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  run(g, 14);
  expect(liss.stasis).toBeGreaterThan(0);
  expect(liss.hp).toBeGreaterThan(Math.round(liss.max * 0.3));

  // 2) E1 -> E2 escape blink when retreating at low HP (R on cooldown, enemy chasing!)
  liss.stasis = 0;
  liss.hp = Math.round(liss.max * 0.25);
  liss.retreat = true;
  liss.cooldowns = [0, 200, 0, 1000];
  Object.assign(liss, { x: 0, z: 0 });
  Object.assign(foe, { x: 350, z: -350 });
  let blinked = false;
  for (let i = 0; i < 35; i++) {
    const prevX = liss.x;
    step(g);
    if (prevX - liss.x > 180) blinked = true; // Instant teleport toward Blue base (-x, +z)!
  }
  expect(blinked).toBe(true);

  // 3) Q Ice Shard shatter geometry: enemy hero 820 units away behind a frontline minion!
  run(g, Math.max(1, FIRST_WAVE_TICK - g.tick + 1));
  Object.assign(liss, {
    x: 0,
    z: 0,
    hp: liss.max,
    mana: liss.maxMana,
    retreat: false,
    clawId: -1,
    casting: undefined,
  });
  liss.cooldowns = [0, 200, 200, 1000];
  Object.assign(foe, { x: 820, z: 0, hp: foe.max });
  const frontMinion = g.units.find((u) => u.kind === 'minion' && u.team === 1)!;
  Object.assign(frontMinion, { x: 660, z: 0, hp: 500, bot: false, hold: true });
  run(g, 20);
  // Lissandra must shatter Q through the frontline minion to damage foe beyond direct 725 range!
  expect(foe.hp).toBeLessThan(foe.max);
});

it('plays Fee (Ashe) smartly: scouts vanished enemies with Hawkshot and lands cross-map Crystal Arrow snipes', () => {
  const g = duelSetup();
  const ashe = g.heroes[0]; // Bot Fee (team 0)
  const ally = g.heroes[1]; // Ally fighting enemy across the map
  const foe = g.heroes[5]; // Enemy Fee (team 1)
  Object.assign(ashe, { x: -2000, z: 2000, bot: true, hold: false, level: 6, aiHawkTick: 0 });
  ashe.ranks = [1, 3, 1, 1];
  ashe.eCharges = 1;
  ashe.rebuild();
  ashe.hp = ashe.max;
  ashe.mana = ashe.maxMana;

  // 1) Cross-map Crystal Arrow snipe onto a fighting enemy champion 3,200 units away!
  Object.assign(ally, { x: 600, z: -600, hp: ally.max });
  Object.assign(foe, { x: 300, z: -300, level: 6 });
  foe.rebuild();
  foe.hp = Math.round(foe.max * 0.55);
  foe.lastHeroHit = g.tick;
  run(g, 12);
  expect(g.missiles.some((m) => m.kind === 'crystalArrow' && m.fromId === ashe.id)).toBe(true);

  // 2) Hawkshot scouting when an enemy hero recently vanished into fog of war
  run(g, 3 * HZ);
  ashe.cooldowns[3] = 1000;
  Object.assign(foe, { x: 5800, z: -5800 }); // Deep in fog out of team 0 vision
  g.lastSeenTick[0][foe.id] = g.tick - 2 * HZ;
  g.lastSeenX[0][foe.id] = 3200;
  g.lastSeenZ[0][foe.id] = -3200;
  run(g, 12);
  expect(g.missiles.some((m) => m.kind === 'hawk' && m.fromId === ashe.id)).toBe(true);
});

it.each([0, 1])('respects a turret shot landing %i ticks before its own shot', (lead) => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[0];
  const tower = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!;
  const [dying, available] = g.units.filter(
    (m) => m.kind === 'minion' && m.team === 1 && m.troop === 'melee',
  );
  Object.assign(bot, { x: tower.x + 230, z: tower.z, bot: true, hold: false });
  Object.assign(dying, { x: tower.x + 350, z: tower.z, hp: 10, bot: false });
  Object.assign(available, { x: tower.x + 520, z: tower.z, hp: 38, bot: false });
  const hit = g.tick + 1 + bot.windup + Math.round((120 * HZ) / bot.projectile);
  const releaseAt = hit - lead - Math.round((350 * HZ) / tower.projectile);
  Object.assign(tower, { winding: dying.id, releaseAt });
  step(g);
  expect(bot.winding).toBe(available.id);
});

it('thins a full enemy wave before drawing its aggro in a level-one duel', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[1];
  Object.assign(bot, { x: 0, z: 0, bot: true, hold: false, cooldowns: [200, 200, 200, 200] });
  Object.assign(g.heroes[6], { x: 200, z: 0 });
  const wave = g.units.filter((m) => m.kind === 'minion' && m.team === 1).slice(0, 3);
  wave.forEach((m, i) => Object.assign(m, { x: 120, z: 95 + i * 100, bot: false }));
  const allies = g.units.filter((m) => m.kind === 'minion' && m.team === 0).slice(0, 3);
  allies.forEach((m, i) => Object.assign(m, { x: -120, z: 95 + i * 100, bot: false }));
  step(g);
  expect(g.get(bot.winding)?.kind).toBe('minion');
});

it('keeps a covered siege on the turret instead of drawing its fire onto the carry', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const tower = g.towers.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)!;
  const bot = g.heroes[0];
  Object.assign(bot, { x: tower.x - 530, z: tower.z, bot: true, hold: false, aiGoal: AI_GOAL.GROUP });
  Object.assign(g.heroes[1], { x: tower.x - 550, z: tower.z + 200 });
  Object.assign(g.heroes[5], { x: tower.x - 200, z: tower.z - 150 });
  const wave = g.units.filter((m) => m.kind === 'minion' && m.team === 0).slice(0, 3);
  wave.forEach((m, i) => Object.assign(m, { x: tower.x - 330, z: tower.z + i * 100, bot: false }));
  step(g);
  expect(bot.winding).toBe(tower.id);
});

it('leaves farm behind to recall for an urgent base defense', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[0];
  Object.assign(bot, {
    x: 0, z: 0, bot: true, hold: false, aiGoal: AI_GOAL.DEFEND,
    aiGoalX: bases[0].x, aiGoalZ: bases[0].z,
  });
  const minion = g.units.find((m) => m.kind === 'minion' && m.team === 1)!;
  Object.assign(minion, { x: 740, z: 0, hp: 15, bot: false });
  step(g);
  expect(bot.recall).toBeGreaterThan(0);
  expect(bot.target).toBe(-1);
});

it('keeps the same Nexus turret while moving between two covered targets', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const bot = g.heroes[6];
  const towers = g.towers.filter((t) => t.team === 0 && t.tier === 4);
  g.inhibitors.find((i) => i.team === 0)!.hp = 0;
  const wave = g.units.filter((m) => m.kind === 'minion' && m.team === 1).slice(0, 4);
  wave.forEach((m, i) => {
    const t = towers[i % 2];
    Object.assign(m, { x: t.x + 140, z: t.z + i * 70, bot: false });
  });
  Object.assign(bot, { x: -5692, z: 5726, bot: true, hold: false, aiGoal: AI_GOAL.GROUP });
  step(g);
  const target = bot.target;
  expect(towers.some((t) => t.id === target)).toBe(true);
  expect(countReversals(g, bot, 10)).toBeLessThanOrEqual(1);
  expect(bot.target).toBe(target);
});

it('attacks an exposed core in range while outnumbered', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const core = g.cores[1];
  for (const t of g.towers) if (t.team === 1 && t.tier === 4) t.hp = 0;
  g.inhibitors.find((i) => i.team === 1)!.hp = 0;
  Object.assign(bot, {
    x: core.x - 500, z: core.z, bot: true, hold: false, cooldowns: [200, 200, 200, 200],
  });
  Object.assign(g.heroes[5], { x: bot.x, z: bot.z + 400 });
  Object.assign(g.heroes[6], { x: bot.x + 200, z: bot.z - 400 });
  step(g);
  expect(bot.winding).toBe(core.id);
});

it('finishes an exposed core with one hit even at retreat health', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const core = g.cores[1];
  for (const t of g.towers) if (t.team === 1 && t.tier === 4) t.hp = 0;
  g.inhibitors.find((i) => i.team === 1)!.hp = 0;
  core.hp = 1;
  Object.assign(bot, { x: core.x - 360, z: core.z, hp: 10, bot: true, hold: false });
  step(g);
  expect(bot.winding).toBe(core.id);
  run(g, HZ);
  expect(g.winner).toBe(0);
});

it('rotates bots to defend threatened allied Nexus/Inhibitor in macro base emergency', () => {
  const g = new Game();
  // Put an enemy hero right beside Blue Nexus and simulate a hit on Blue Core
  const raider = g.heroes[6]; // Enemy Leif (team 1)
  Object.assign(raider, { x: bases[0].x + 350, z: bases[0].z - 350 });
  g.cores[0].lastHit = g.tick;

  // Place Blue bots out in lanes so macro planner must pull defenders back!
  Object.assign(g.heroes[0], { x: 3000, z: 6200 });
  Object.assign(g.heroes[1], { x: -6200, z: -1000 });
  Object.assign(g.heroes[4], { x: 0, z: 0 });

  run(g, HZ + 2);
  const defenders = g.heroes.filter((h) => h.team === 0 && h.aiGoal === AI_GOAL.DEFEND);
  expect(defenders.length).toBeGreaterThanOrEqual(2);
});

it('keeps a mid push together while dragon is available before plates fall', () => {
  const g = new Game();
  g.tick = 10 * 60 * HZ - 1;
  const tower = g.towers.find((t) => t.team === 1 && t.tier === 1 && t.lane === 1)!;
  const squad = g.heroes.filter((h) => h.team === 0);
  for (const h of squad) {
    Object.assign(h, { x: tower.x - 1150, z: tower.z + 700 + h.id * 120, level: 6 });
    h.rebuild();
    h.hp = h.max;
  }
  step(g);
  expect(g.units.some((u) => u.monsterKind === 'drake')).toBe(true);
  expect(squad.every((h) => h.aiGoal === AI_GOAL.GROUP && h.aiLane === 1)).toBe(true);
});

it('waits to attack a fresh Baron until backup arrives', () => {
  const g = duelSetup();
  const pit = g.camps.find((c) => c.type === 'baron')!;
  pit.stage = 'baron';
  pit.respawnAt = BARON_SPAWN_TICK;
  g.tick = BARON_SPAWN_TICK;
  step(g);
  const baron = g.units.find((m) => m.monsterKind === 'baron')!;
  const bot = g.heroes[0];
  Object.assign(bot, {
    x: baron.x + 310, z: baron.z, bot: true, hold: false,
    aiGoal: AI_GOAL.OBJECTIVE, aiGoalX: pit.x, aiGoalZ: pit.z,
    cooldowns: [200, 200, 200, 200],
  });
  run(g, 4);
  expect(bot.winding).toBe(-1);
  expect(bot.target).toBe(-1);
  Object.assign(g.heroes[1], { x: baron.x, z: baron.z + 300 });
  step(g);
  expect(bot.winding).toBe(baron.id);
});

it('does not count Nexus turrets against a mid push when choosing a siege lane', () => {
  const g = new Game();
  g.tick = 15 * 60 * HZ - 1;
  g.towers.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)!.hp = 0;
  step(g);
  const group = g.heroes.filter((h) => h.team === 0 && h.aiGoal === AI_GOAL.GROUP);
  expect(group.length).toBeGreaterThan(0);
  expect(group.every((u) => u.aiLane === 1)).toBe(true);
});

it('keeps Support Azura independent in Bot lane instead of following Jungler, Mid, or recalled ADC', () => {
  const g = new Game();
  const adc = g.heroes[0]; // Bot Fee (team 0, lane 2)
  const sup = g.heroes[2]; // Bot Azura (team 0, lane 2)
  const jg = g.heroes[3]; // Jungler Masamune (team 0, lane 3)
  const mid = g.heroes[4]; // Mid Efrigid (team 0, lane 1)

  const botMid = routePoint(0, 2, 5);
  // Put Azura in Bot lane, ADC back in Fountain, Jungler & Mid right nearby in jungle/mid
  Object.assign(sup, { x: botMid.x - 400, z: botMid.z, wp: 5 });
  Object.assign(adc, { x: -6920, z: 6920 }); // Recalled in Fountain
  Object.assign(jg, { x: botMid.x - 900, z: botMid.z - 900 }); // Jungler nearby in Blue bot jungle
  Object.assign(mid, { x: 0, z: 0 }); // Mid laner in Mid

  run(g, HZ + 2);

  // Azura must hold Bot lane independently (AI_GOAL.LANE, aiLane = 2) — NEVER stalk Jungler or Mid!
  expect(sup.aiGoal).toBe(AI_GOAL.LANE);
  expect(sup.aiLane).toBe(2);

  // Even when ADC is walking out behind Bot T1 (still far from lane clash), Azura must NOT walk backward to follow!
  const botT2 = routePoint(0, 2, 3);
  Object.assign(adc, { x: botT2.x, z: botT2.z, retreat: false });
  run(g, HZ);
  expect(sup.aiGoal).toBe(AI_GOAL.LANE);
  expect(sup.aiLane).toBe(2);

  // When ADC IS actively contesting Bot lane near Azura, Azura takes a parallel inward/river-side flank zone!
  Object.assign(adc, { x: botMid.x - 300, z: botMid.z, retreat: false });
  run(g, HZ);
  expect(sup.aiGoal).toBe(AI_GOAL.SUPPORT);
  expect(sup.aiLane).toBe(2);
  // Anchor must be offset inward toward (0,0) (closer to map center than ADC), NOT directly behind ADC's back!
  const anchorPt = pt(sup.aiGoalX, sup.aiGoalZ);
  expect(dist2(anchorPt, pt(0, 0))).toBeLessThan(dist2(adc, pt(0, 0)));
});

it(
  'keeps Jungler out of Mid lane when all camps are cleared and keeps ranged bots inside monster leash radius',
  { tags: 'simulation' },
  () => {
    const g = new Game();
    // Advance past 1:30 camp spawn
    run(g, CAMP_SPAWN_TICK + 2);
    const jg = g.heroes[3]; // Team 0 Jungler Masamune
    Object.assign(jg, { x: -2400, z: 1200, level: 4, hp: jg.max });

    // Clear all non-epic camps and set future respawn timers (simulating full jungle clear)
    for (const c of g.camps) {
      if (c.epic) continue;
      for (const id of c.aliveIds) {
        const m = g.get(id);
        if (m) m.hp = 0;
      }
      c.aliveIds = [];
      c.respawnAt = g.tick + 40 * HZ;
    }
    run(g, HZ);
    // Jungler must NOT default into Mid lane stealing Mid's wave — stays in JUNGLE/DEFEND/ROAM!
    expect(jg.aiGoal).not.toBe(AI_GOAL.LANE);

    // Test ranged bot (Fee) + Jungler attacking Elemental Drake: Fee steps strictly inside Drake's leash radius (no reset!)
    const g2 = duelSetup();
    run(g2, DRAGON_SPAWN_TICK + 2);
    const dragonCamp = g2.camps.find((c) => c.type === 'dragon')!;
    const drake = g2.get(dragonCamp.aliveIds[0])!;
    const ashe = g2.heroes[0];
    const allyJg = g2.heroes[3];
    Object.assign(ashe, {
      x: drake.homeX - 780,
      z: drake.homeZ + 380,
      bot: true,
      hold: false,
      level: 9,
    });
    ashe.ranks = [4, 2, 1, 1];
    ashe.items = [ITEM.KRAKEN_SLAYER, ITEM.BERSERKERS_GREAVES];
    ashe.rebuild();
    ashe.hp = ashe.max;
    ashe.mana = ashe.maxMana;
    Object.assign(allyJg, {
      x: drake.homeX - 350,
      z: drake.homeZ + 220,
      bot: true,
      hold: false,
      level: 9,
    });
    allyJg.ranks = [4, 2, 1, 1];
    allyJg.items = [ITEM.SCORCHCLAW_PUP, ITEM.LICH_BANE];
    allyJg.rebuild();
    allyJg.hp = allyJg.max;
    allyJg.mana = allyJg.maxMana;

    run(g2, 5 * HZ);
    expect(ashe.aiGoal).toBe(AI_GOAL.OBJECTIVE);
    expect(drake.hp).toBeLessThan(drake.max);
    expect(drake.resetting).toBe(false);
    expect(drake.patience).toBeGreaterThan(50);
    expect(near(ashe, pt(drake.homeX, drake.homeZ), drake.leash)).toBe(true);
  },
);

it('saves for a completed item instead of buying unrelated components', () => {
  const g = duelSetup();
  const bot = g.heroes[0];
  const items = [
    ITEM.DORANS_BLADE, ITEM.BERSERKERS_GREAVES, ITEM.PICKAXE, ITEM.RECURVE_BOW, ITEM.DAGGER,
  ];
  Object.assign(bot, { bot: true, hold: false, items: [...items], gold: 300 });
  bot.rebuild();
  step(g);
  expect(bot.items).toEqual(items);
  bot.gold = purchase(items, ITEM.KRAKEN_SLAYER).cost;
  run(g, HZ);
  expect(bot.items).toContain(ITEM.KRAKEN_SLAYER);
});

it('sells the starter only when the final build item is affordable', () => {
  const g = duelSetup();
  const p = g.heroes[0];
  p.bot = true;
  p.items = [
    ITEM.DORANS_BLADE,
    ITEM.BERSERKERS_GREAVES,
    ITEM.KRAKEN_SLAYER,
    ITEM.PHANTOM_DANCER,
    ITEM.INFINITY_EDGE,
    ITEM.LORD_DOMINIKS,
  ];
  p.gold = 0;
  step(g);
  expect(p.items).toContain(ITEM.DORANS_BLADE);
  p.gold = 4000;
  run(g, HZ);
  expect(p.items).toHaveLength(6);
  expect(p.items).toContain(ITEM.BLOODTHIRSTER);
  expect(p.items).not.toContain(ITEM.DORANS_BLADE);
});

it('plays Yan (Zilean) smartly: saves a dying ally with Chronoshift and chains double Time Bomb', () => {
  const g = new Game(solo('yan'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true, x: h.team === 0 ? -6800 : 6800, z: h.team === 0 ? 6800 : -6800 });
  const yan = g.heroes[0];
  const ally = g.heroes[1];
  const foe = g.heroes[5];
  Object.assign(yan, { x: 0, z: 0, bot: true, hold: false, level: 6, ranks: [2, 1, 1, 1] });
  yan.rebuild();
  yan.mana = yan.maxMana;
  Object.assign(ally, { x: 240, z: 0, hp: 90, lastHeroHit: g.tick });
  Object.assign(foe, { x: 460, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  run(g, 8);
  expect(ally.chronoUntil).toBeGreaterThan(g.tick);
  // Now ally is healthy -> Yan chains Q -> W -> Q double bomb onto foe!
  ally.hp = ally.max;
  ally.chronoUntil = 0;
  run(g, 35);
  expect(foe.stun).toBeGreaterThan(0);
});

it('plays Hogan (Olaf) smartly: cleanses Stun with Ragnarok and retrieves thrown axe', () => {
  const g = new Game(solo('hogan'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true, x: h.team === 0 ? -6800 : 6800, z: h.team === 0 ? 6800 : -6800 });
  const olaf = g.heroes[0];
  const foe = g.heroes[5];
  Object.assign(olaf, { x: 0, z: 0, bot: true, hold: false, level: 6, ranks: [2, 1, 1, 1], stun: 40 });
  olaf.rebuild();
  olaf.mana = olaf.maxMana;
  Object.assign(foe, { x: 350, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  run(g, 4);
  expect(olaf.stun).toBe(0);
  expect(olaf.ragTicks).toBeGreaterThan(0);

  // Dropped Undertow axe nearby -> Hogan walks over to pick it up and refunds Q cooldown to <= 2.5s!
  Object.assign(foe, { x: 5000, z: -5000 });
  olaf.cooldowns[0] = 8 * HZ;
  olaf.qThrowTick = g.tick - 10;
  g.zones.push({
    id: 9997,
    kind: 'droppedAxe',
    fromId: olaf.id,
    team: olaf.team,
    x: olaf.x + 220,
    z: olaf.z,
    radius: 125,
    until: g.tick + 8 * HZ,
    nextTick: 0,
    damage: 0,
    slowPct: 0,
    targetId: -1,
  });
  run(g, 25);
  expect(g.zones.some((z) => z.id === 9997)).toBe(false);
  expect(olaf.cooldowns[0]).toBeLessThanOrEqual(Math.round(2.5 * HZ));
});

it('plays Leif (Ornn) smartly: shatters his own Q Magma Pillar with E and crafts gear away from base', () => {
  const g = new Game(solo('leif'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true, x: h.team === 0 ? -6800 : 6800, z: h.team === 0 ? 6800 : -6800 });
  const ornn = g.heroes[0];
  const foe = g.heroes[5];
  Object.assign(ornn, { x: 0, z: 0, bot: true, hold: false, level: 6, ranks: [2, 1, 1, 1], gold: 1200, lastHit: -1000 });
  ornn.rebuild();
  ornn.mana = ornn.maxMana;
  // Out of combat in Mid lane -> Living Forge automatically crafts starter/component!
  run(g, 6);
  expect(ornn.items.length).toBeGreaterThan(0);
  // Spawn erupted Magma Pillar next to foe -> Leif slams into it with E!
  Object.assign(ornn, { x: 0, z: 0 });
  Object.assign(foe, { x: 420, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  g.zones.push({
    id: 9998,
    kind: 'magmaPillar',
    fromId: ornn.id,
    team: ornn.team,
    x: 420,
    z: 0,
    radius: 100,
    until: g.tick + 4 * HZ,
    nextTick: 0,
    damage: 0,
    slowPct: 0,
    targetId: -1,
    readyAt: g.tick,
  });
  run(g, 20);
  expect(foe.stun).toBeGreaterThan(0);
});

it('plays Bolton (Xerath) smartly: charges Q Arcanopulse and fires R2 Arcane Barrages at distant low-HP targets', () => {
  const g = new Game(solo('bolton'));
  for (const h of g.heroes) Object.assign(h, { bot: false, hold: true, x: h.team === 0 ? -6800 : 6800, z: h.team === 0 ? 6800 : -6800 });
  const xerath = g.heroes[0];
  const ally = g.heroes[1];
  const foe = g.heroes[5];
  Object.assign(xerath, { x: 0, z: 0, bot: true, hold: false, level: 6, ranks: [2, 1, 1, 1] });
  xerath.rebuild();
  xerath.mana = xerath.maxMana;
  // First verify Q1 charge -> Q2 Arcanopulse beam firing at medium-long range
  xerath.cooldowns[1] = 200;
  xerath.cooldowns[2] = 200;
  xerath.cooldowns[3] = 200;
  Object.assign(foe, { x: 980, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  let sawCharge = false;
  for (let i = 0; i < 40; i++) {
    step(g);
    if (xerath.qChargeAt >= 0) sawCharge = true;
  }
  expect(sawCharge).toBe(true);
  expect(foe.hp).toBeLessThan(foe.max);

  // Now put ally near distant low-HP foe so foe is visible at 2200 range -> Bolton opens Rite of the Arcane and rains R2!
  xerath.cooldowns[3] = 0;
  xerath.qChargeAt = -1;
  xerath.mana = xerath.maxMana;
  Object.assign(xerath, { x: 0, z: 0 });
  Object.assign(ally, { x: 2050, z: 0, hp: ally.max });
  Object.assign(foe, { x: 2200, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = 260;
  run(g, 45);
  expect(xerath.rBarrageFired).toBeGreaterThan(0);
  expect(foe.hp).toBeLessThan(260);
});

it('never freezes staring at an under-tower enemy or ping-pongs at untanked enemy turrets', () => {
  // 1) Under-tower enemy + active nearby enemy: bot must engage the reachable enemy instead of freezing!
  const g = duelSetup();
  const hogan = g.heroes[8]; // Team 1 Hogan (Jungler)
  const underTowerFoe = g.heroes[3]; // Team 0 Masamune standing under Blue Mid T1
  const nearbyFoe = g.heroes[4]; // Team 0 Efrigid standing right beside Hogan outside turret
  const blueMidT1 = g.towers.find((t) => t.team === 0 && t.lane === 1 && t.tier === 1)!;
  Object.assign(underTowerFoe, { x: blueMidT1.x + 120, z: blueMidT1.z - 120, hp: underTowerFoe.max });
  Object.assign(hogan, {
    x: blueMidT1.x + 760,
    z: blueMidT1.z - 760,
    bot: true,
    hold: false,
    level: 6,
    ranks: [2, 1, 1, 1],
  });
  hogan.rebuild();
  hogan.hp = hogan.max;
  hogan.mana = hogan.maxMana;
  Object.assign(nearbyFoe, {
    x: hogan.x + 360,
    z: hogan.z - 120,
    level: 6,
  });
  nearbyFoe.rebuild();
  nearbyFoe.hp = nearbyFoe.max;

  run(g, 2 * HZ);
  expect(nearbyFoe.hp).toBeLessThan(nearbyFoe.max);

  // 2) Approaching an untanked enemy side-lane turret with no wave: bot holds smoothly without 180-deg ping-pong!
  const g2 = duelSetup();
  const bot = g2.heroes[5]; // Team 1 Connie (Bot lane)
  const blueBotT2 = g2.towers.find((t) => t.team === 0 && t.lane === 2 && t.tier === 2)!;
  Object.assign(bot, {
    x: blueBotT2.x + 1080,
    z: blueBotT2.z - 320,
    bot: true,
    hold: false,
    lane: 2,
    wp: 7,
    level: 6,
  });
  bot.rebuild();
  bot.hp = bot.max;

  let hardFlips = 0;
  let lastAng: number | null = null;
  for (let i = 0; i < 4 * HZ; i++) {
    step(g2);
    if (bot.dx || bot.dz) {
      const ang = Math.atan2(bot.dx, bot.dz);
      if (lastAng !== null) {
        const diff = Math.abs(Math.atan2(Math.sin(ang - lastAng), Math.cos(ang - lastAng)));
        if (diff > Math.PI * 0.65) hardFlips++;
      }
      lastAng = ang;
    }
  }
  expect(hardFlips).toBeLessThanOrEqual(2);
  expect(near(bot, blueBotT2, blueBotT2.range + blueBotT2.radius)).toBe(false);
});

it('navigates smoothly around jungle walls and allied minion waves without rapid direction flips', () => {
  const g = duelSetup();
  run(g, FIRST_WAVE_TICK + 1);
  const hero = g.heroes[1]; // Team 0 Lancelot walking past allied Top minions
  const wave = g.units.filter((u) => u.kind === 'minion' && u.team === 0 && u.lane === 0);
  const startX = -6200;
  const startZ = 2400;
  Object.assign(hero, { x: startX, z: startZ, bot: true, hold: false, lane: 0, wp: 4 });
  wave.forEach((m, idx) => {
    Object.assign(m, { x: startX + ((idx % 2) * 50 - 25), z: startZ - 90 - idx * 65, wp: 4 });
  });

  let rapidReversals = 0;
  let lastAng: number | null = null;
  let lastFlipTick = -100;
  for (let i = 0; i < 3 * HZ; i++) {
    step(g);
    if (hero.dx || hero.dz) {
      const ang = Math.atan2(hero.dx, hero.dz);
      if (lastAng !== null) {
        const diff = Math.abs(Math.atan2(Math.sin(ang - lastAng), Math.cos(ang - lastAng)));
        if (diff > Math.PI * 0.55) {
          if (g.tick - lastFlipTick <= 6) rapidReversals++;
          lastFlipTick = g.tick;
        }
      }
      lastAng = ang;
    }
  }
  expect(rapidReversals).toBe(0);
  // Hero made steady forward progress along Top lane (-z direction)
  expect(hero.z).toBeLessThan(startZ - 600);
});

it('does not self-cast Efrigid R at full HP on out-of-range sticky focus and exits ground hazards away from epicenter', () => {
  // 1) Efrigid R must NOT fall back to self-stasis when her sticky focus target is > 680u away!
  const g = new Game(solo('efrigid'));
  for (const h of g.heroes)
    Object.assign(h, { bot: false, hold: true, x: h.team === 0 ? -6800 : 6800, z: h.team === 0 ? 6800 : -6800 });
  const liss = g.heroes[0];
  const ally = g.heroes[1];
  const foe = g.heroes[5];
  Object.assign(liss, {
    x: 0,
    z: 0,
    bot: true,
    hold: false,
    level: 6,
    ranks: [2, 1, 1, 1],
    aiFocusId: foe.id,
    aiFocusUntil: g.tick + 18,
  });
  liss.rebuild();
  liss.hp = liss.max;
  liss.mana = liss.maxMana;
  Object.assign(ally, { x: -120, z: 0 });
  Object.assign(foe, { x: 750, z: 0, level: 6 });
  foe.rebuild();
  foe.hp = foe.max;
  run(g, 4);
  expect(liss.stasis).toBe(0);

  // 2) Bot standing on the far side of an enemy AoE zone from base must exit outward, never into the epicenter!
  const g2 = duelSetup();
  const fee = g2.heroes[0];
  Object.assign(fee, { x: 180, z: -180, bot: true, hold: false, level: 6 });
  fee.rebuild();
  fee.hp = fee.max;
  const zoneCenter = pt(0, 0);
  const startD2 = dist2(fee, zoneCenter);
  g2.zones.push({
    id: 9996,
    kind: 'eyeOfDestruction',
    fromId: g2.heroes[9].id,
    team: 1,
    x: 0,
    z: 0,
    radius: 275,
    until: g2.tick + 12,
    nextTick: 0,
    damage: 200,
    slowPct: 25,
    targetId: -1,
    rank: 1,
  });
  run(g2, 5);
  expect(dist2(fee, zoneCenter)).toBeGreaterThan(startD2);
});
