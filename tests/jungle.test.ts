import { expect, it } from 'vitest';
import { HZ, solo, type Command } from '../src/game/commands';
import { Game, RECALL, campDefs, smiteDamage } from '../src/game/game';
import {
  BARON_SPAWN_TICK,
  CAMP_SPAWN_TICK,
  DRAGON_SPAWN_TICK,
  GROMP_SPAWN_TICK,
  HERALD_DESPAWN_TICK,
  HERALD_SPAWN_TICK,
  SCUTTLE_SPAWN_TICK,
} from '../src/game/jungle';
import { ITEM } from '../src/game/items';
import { inWall, lanes, near } from '../src/game/map';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, ticks: number) {
  for (let i = 0; i < ticks; i++) step(g);
}
function arena(hero: 'masamune' | 'lancelot' | 'fee' = 'masamune') {
  const g = new Game(solo(hero));
  for (const h of g.heroes) {
    h.bot = false;
    h.hold = true;
    h.x = h.team === 0 ? -6800 : 6800;
    h.z = h.team === 0 ? 6800 : -6800;
  }
  return { g, p: g.heroes[0], foe: g.heroes[5] };
}

it('places all 16 Summoner Rift neutral camps cleanly clear of groves and lanes with 1-1-1-2 default roles', () => {
  expect(campDefs).toHaveLength(16);
  const blueCamps = campDefs.filter((c) => c.side === 0);
  const redCamps = campDefs.filter((c) => c.side === 1);
  expect(blueCamps).toHaveLength(6);
  expect(redCamps).toHaveLength(6);

  // Exact 180-degree rotational mirror between Blue and Red jungles
  for (let i = 0; i < 6; i++) {
    expect([redCamps[i].x, redCamps[i].z]).toEqual([-blueCamps[i].x, -blueCamps[i].z]);
  }

  // Every camp sits in an open clearing away from walls and lanes
  for (const c of campDefs) {
    expect(inWall(c, 320)).toBe(false);
    for (const lane of lanes) {
      for (let i = 1; i < lane.length; i++) {
        const a = lane[i - 1],
          b = lane[i];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(
          0,
          Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz)),
        );
        expect(Math.hypot(c.x - (a.x + t * dx), c.z - (a.z + t * dz))).toBeGreaterThanOrEqual(750);
      }
    }
  }

  // Default 5v5 assigns classic LoL 1 Top, 1 Jungle, 1 Mid, 2 Bot roles on both sides
  const g = new Game();
  for (const team of [0, 1]) {
    const roles = g.heroes
      .filter((h) => h.team === team)
      .map((h) => h.lane)
      .sort();
    expect(roles).toEqual([0, 1, 2, 2, 3]);
  }
});

it('spawns camps on exact LoL timers (1:30, 1:42, 3:30, 5:00, 14:00 Herald -> 20:00 Baron) and enforces patience leashing', () => {
  const { g, p } = arena('lancelot');

  // 1:30 standard camps spawn (Buffs, Wolves, Raptors, Krugs)
  g.tick = CAMP_SPAWN_TICK - 1;
  step(g);
  const blueCamp = g.camps.find((c) => c.side === 0 && c.type === 'blue')!;
  const grompCamp = g.camps.find((c) => c.side === 0 && c.type === 'gromp')!;
  expect(blueCamp.aliveIds).toHaveLength(1);
  expect(grompCamp.aliveIds).toHaveLength(0);

  // 1:42 Gromp spawns
  g.tick = GROMP_SPAWN_TICK - 1;
  step(g);
  expect(grompCamp.aliveIds).toHaveLength(1);

  // 3:30 Scuttles spawn, 5:00 Dragon spawns
  g.tick = SCUTTLE_SPAWN_TICK - 1;
  step(g);
  expect(g.camps.filter((c) => c.type === 'scuttle').every((c) => c.aliveIds.length === 1)).toBe(
    true,
  );
  g.tick = DRAGON_SPAWN_TICK - 1;
  step(g);
  const dragonCamp = g.camps.find((c) => c.type === 'dragon')!;
  expect(dragonCamp.aliveIds).toHaveLength(1);

  // Patience & soft leash reset when pulled south out of Blue Buff pocket past leash radius!
  const blue = g.get(blueCamp.aliveIds[0])!;
  blue.hp = Math.round(blue.max * 0.5);
  Object.assign(p, { x: blue.homeX, z: blue.homeZ + blue.leash + 180 });
  blue.aggro = p.id;
  blue.angryUntil = g.tick + 20 * HZ;
  blue.damageLog[p.id] = g.tick;
  run(g, 16 * HZ); // Walks to leash edge -> patience drains to 0 -> soft resets and heals!
  expect(blue.patience === 100 || blue.resetting).toBe(true);
  expect(blue.hp).toBeGreaterThan(Math.round(blue.max * 0.6));

  // 14:00 Rift Herald spawns -> despawns at 19:45 -> Baron Nashor spawns at 20:00!
  const baronCamp = g.camps.find((c) => c.type === 'baron')!;
  g.tick = HERALD_SPAWN_TICK - 1;
  step(g);
  expect(baronCamp.aliveIds).toHaveLength(1);
  expect(g.get(baronCamp.aliveIds[0])!.monsterKind).toBe('herald');
  g.tick = HERALD_DESPAWN_TICK - 1;
  step(g);
  expect(baronCamp.aliveIds).toHaveLength(0);
  expect(baronCamp.stage).toBe('baron');
  g.tick = BARON_SPAWN_TICK - 1;
  step(g);
  expect(baronCamp.aliveIds).toHaveLength(1);
  expect(g.get(baronCamp.aliveIds[0])!.monsterKind).toBe('baron');
});

it('implements Smite (600 -> 900 -> 1200 true damage), Scorchclaw Pup jungle pet, Ancient Krug split & Blue/Red buff transfer', () => {
  const { g, p, foe } = arena('masamune');
  p.items = [ITEM.SCORCHCLAW_PUP];
  p.rebuild();
  expect(smiteDamage(p, 0)).toBe(600);

  // Spawn 1:30 camps
  g.tick = CAMP_SPAWN_TICK - 1;
  step(g);
  const blueCamp = g.camps.find((c) => c.side === 0 && c.type === 'blue')!;
  const blue = g.get(blueCamp.aliveIds[0])!;
  Object.assign(p, { x: blue.x - 160, z: blue.z, hp: Math.round(p.max * 0.5) });
  blue.hp = 550;

  // Smite executes Blue Sentinel for 600 True Damage, heals, grants Blue Buff & instant Level 2 via first-camp XP!
  const hpBefore = p.hp;
  step(g, { type: 'smite', id: blue.id });
  expect(blue.alive).toBe(false);
  expect(p.hp).toBeGreaterThan(hpBefore);
  expect(p.blueBuff).toBeGreaterThan(0);
  expect(p.level).toBe(2);
  expect(p.jungleCamps).toBe(1);
  expect(blueCamp.respawnAt).toBeGreaterThan(g.tick);

  // Smite scales to 900 at 4 large camps and 1200 at 8 large camps
  p.jungleCamps = 4;
  expect(smiteDamage(p, g.tick)).toBe(900);
  p.jungleCamps = 8;
  expect(smiteDamage(p, g.tick)).toBe(1200);

  // Ancient Krug splits into 2 Mini Krugs on death and only schedules respawn after ALL camp monsters die!
  const krugCamp = g.camps.find((c) => c.side === 0 && c.type === 'krugs')!;
  const ancient = krugCamp.aliveIds
    .map((id) => g.get(id)!)
    .find((m) => m.monsterKind === 'krugLarge')!;
  p.smiteCharges = 2;
  p.smiteCd = 0;
  Object.assign(p, { x: ancient.x - 140, z: ancient.z });
  ancient.hp = 400;
  step(g, { type: 'smite', id: ancient.id });
  expect(ancient.alive).toBe(false);
  // Original Med Krug + 2 newly split Mini Krugs = 3 alive monsters in camp!
  expect(krugCamp.aliveIds).toHaveLength(3);
  expect(krugCamp.respawnAt).toBe(0);

  // Blue & Red buffs transfer to enemy champion on kill!
  p.redBuff = 60 * HZ;
  Object.assign(foe, { x: p.x + 150, z: p.z, power: 2000, baseAd: 2000 });
  p.hp = 50;
  g.step({
    tick: g.tick,
    orders: [{ slot: 5, command: { type: 'attack', id: p.id } }],
    leavers: [],
  });
  run(g, 12);
  expect(p.alive).toBe(false);
  expect(foe.blueBuff).toBeGreaterThan(0);
  expect(foe.redBuff).toBeGreaterThan(0);
});

it('implements Scuttle Speed Shrine, Dragon Soul -> Elder 20% execute, Rift Herald turret charge & Baron empowered recall', () => {
  const { g, p, foe } = arena('lancelot');

  // 1. Scuttle Crab death spawns a river Speed Shrine granting vision & +35% MS
  g.tick = SCUTTLE_SPAWN_TICK - 1;
  step(g);
  const scuttleCamp = g.camps.find((c) => c.type === 'scuttle')!;
  const crab = g.get(scuttleCamp.aliveIds[0])!;
  Object.assign(p, { x: crab.x - 120, z: crab.z });
  crab.hp = 300;
  step(g, { type: 'smite', id: crab.id });
  expect(crab.alive).toBe(false);
  expect(g.zones.some((z) => z.kind === 'shrine' && z.team === p.team)).toBe(true);
  run(g, 3);
  expect(p.msBuffPct).toBeGreaterThanOrEqual(35);

  // 2. Rift Herald (14:00) spawns an Allied Rift Herald that slams an enemy turret for 2000 True Damage!
  const baronCamp = g.camps.find((c) => c.type === 'baron')!;
  g.tick = HERALD_SPAWN_TICK - 1;
  step(g);
  const heraldBoss = g.get(baronCamp.aliveIds[0])!;
  Object.assign(p, { x: heraldBoss.x - 150, z: heraldBoss.z, smiteCharges: 2, smiteCd: 0 });
  heraldBoss.hp = 200;
  step(g, { type: 'smite', id: heraldBoss.id });
  const allyHerald = g.units.find(
    (u) => u.kind === 'minion' && u.troop === 'herald' && u.team === 0,
  )!;
  expect(allyHerald).toBeDefined();
  const enemyTower = g.towers.find(
    (t) => t.team === 1 && t.lane === allyHerald.lane && t.tier === 1,
  )!;
  const towerBefore = enemyTower.hp;
  Object.assign(allyHerald, { x: enemyTower.x - 140, z: enemyTower.z + 140 });
  const impacts = [];
  for (let i = 0; i < 25; i++) {
    step(g);
    for (const e of g.effects)
      if (e.from === allyHerald.id && e.to === enemyTower.id) impacts.push(e.kind);
  }
  expect(towerBefore - enemyTower.hp).toBeGreaterThanOrEqual(2000);
  expect(impacts).toContain('heraldCharge');
  expect(impacts).not.toContain('plate');

  // 3. Elemental Drakes -> 4th Drake grants permanent Dragon Soul & upgrades pit to Elder Dragon!
  const dragonCamp = g.camps.find((c) => c.type === 'dragon')!;
  for (let i = 0; i < 4; i++) {
    g.tick = Math.max(g.tick + 1, dragonCamp.respawnAt) - 1;
    step(g);
    const drake = g.get(dragonCamp.aliveIds[0])!;
    Object.assign(p, { x: drake.x - 150, z: drake.z, smiteCharges: 2, smiteCd: 0 });
    drake.hp = 200;
    step(g, { type: 'smite', id: drake.id });
  }
  expect(g.drakes[0]).toBe(4);
  expect(g.soulTeam).toBe(0);
  expect(p.teamSoul).toBe(true);
  expect(dragonCamp.stage).toBe('elder');

  // 4. Elder Dragon grants Aspect of the Dragon -> executes enemy hero below 20% HP!
  g.tick = dragonCamp.respawnAt - 1;
  step(g);
  const elder = g.get(dragonCamp.aliveIds[0])!;
  expect(elder.monsterKind).toBe('elder');
  Object.assign(p, { x: elder.x - 150, z: elder.z, smiteCharges: 2, smiteCd: 0 });
  elder.hp = 200;
  step(g, { type: 'smite', id: elder.id });
  expect(p.elderBuff).toBeGreaterThan(0);

  Object.assign(foe, { x: p.x + 150, z: p.z, hp: Math.round(foe.max * 0.15) });
  step(g, { type: 'attack', id: foe.id });
  run(g, 10);
  expect(foe.alive).toBe(false);

  // 5. Baron Nashor grants Hand of Baron (+AD/+AP & 4.0s Empowered Recall instead of 8.0s!)
  baronCamp.stage = 'baron';
  baronCamp.aliveIds = [];
  g.tick = Math.max(g.tick + 1, BARON_SPAWN_TICK) - 1;
  baronCamp.respawnAt = g.tick + 1;
  step(g);
  const baron = g.get(baronCamp.aliveIds[0])!;
  const adBefore = p.power;
  Object.assign(p, { x: baron.x - 180, z: baron.z, smiteCharges: 2, smiteCd: 0 });
  baron.hp = 200;
  step(g, { type: 'smite', id: baron.id });
  expect(p.baronBuff).toBeGreaterThan(0);
  expect(p.power).toBeGreaterThan(adBefore);
  step(g, { type: 'recall' });
  expect(p.recall).toBe(Math.round(RECALL / 2));
});

it(
  'keeps lockstep checksums bit-identical across full 6-minute matches with junglers, camps, and Dragon',
  { tags: 'simulation' },
  () => {
    const a = new Game(),
      b = new Game();
    for (let i = 0; i < 6 * 60 * HZ; i++) {
      step(a);
      step(b);
      if (i % 600 === 0) expect(a.checksum()).toBe(b.checksum());
    }
    expect(a.checksum()).toBe(b.checksum());
    // Both bot junglers actively farmed multiple camps and leveled up via neutral monsters!
    expect(a.heroes.some((h) => h.jungleCamps >= 4)).toBe(true);
    expect(near(a.camps[0], campDefs[0], 1)).toBe(true);
  },
);

it('uses the Smite number shown in the HUD even with a jungle companion', () => {
  const { g, p } = arena();
  p.items = [ITEM.SCORCHCLAW_PUP];
  p.rebuild();
  g.tick = CAMP_SPAWN_TICK - 1;
  step(g);
  const blue = g.get(g.camps.find((c) => c.type === 'blue')!.aliveIds[0])!;
  Object.assign(p, { x: blue.x - 180, z: blue.z });
  const hp = blue.hp;
  step(g, { type: 'smite', id: blue.id });
  expect(hp - blue.hp).toBe(smiteDamage(p, g.tick));
});

it('moves Scuttle away from a ranged attacker while inside the leash', () => {
  const { g, p } = arena('fee');
  g.tick = SCUTTLE_SPAWN_TICK - 1;
  step(g);
  const crab = g.get(g.camps.find((c) => c.type === 'scuttle')!.aliveIds[0])!;
  Object.assign(p, { x: crab.x - 500, z: crab.z });
  const x = crab.x;
  step(g, { type: 'smite', id: crab.id });
  expect(crab.x).toBeGreaterThan(x);
});
