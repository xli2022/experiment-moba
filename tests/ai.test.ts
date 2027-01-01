import { expect, it } from 'vitest';
import { AI_GOAL, leadTarget } from '../src/game/ai';
import { HZ, solo, type Command } from '../src/game/commands';
import { FIRST_WAVE_TICK, Game } from '../src/game/game';
import { ITEM } from '../src/game/items';
import { bases, dist2, near, pt, routePoint } from '../src/game/map';
import { CAMP_SPAWN_TICK, DRAGON_SPAWN_TICK } from '../src/game/jungle';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, ticks: number) {
  for (let i = 0; i < ticks; i++) step(g);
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
    if (prevX - liss.x > 180) blinked = true; // Instant teleport toward Azure base (-x, +z)!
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

it('rotates bots to defend threatened allied Nexus/Inhibitor in macro base emergency', () => {
  const g = new Game();
  // Put an enemy hero right beside Azure Nexus and simulate a hit on Azure Core
  const raider = g.heroes[6]; // Enemy Lancelot (team 1)
  Object.assign(raider, { x: bases[0].x + 350, z: bases[0].z - 350 });
  g.cores[0].lastHit = g.tick;

  // Place Azure bots out in lanes so macro planner must pull defenders back!
  Object.assign(g.heroes[0], { x: 3000, z: 6200 });
  Object.assign(g.heroes[1], { x: -6200, z: -1000 });
  Object.assign(g.heroes[4], { x: 0, z: 0 });

  run(g, HZ + 2);
  const defenders = g.heroes.filter((h) => h.team === 0 && h.aiGoal === AI_GOAL.DEFEND);
  expect(defenders.length).toBeGreaterThanOrEqual(2);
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
