import { expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { heroIds } from '../src/game/heroes';
import { solo, fillBots, type Command, HZ } from '../src/game/commands';
import { findPath, groves, near, pt, segmentHits } from '../src/game/map';

function step(g: Game, ...commands: Command[]) {
  g.step({ tick: g.tick, orders: commands.map((command) => ({ slot: 0, command })), leavers: [] });
}
function run(g: Game, count: number) {
  for (let t = 0; t < count; t++) step(g);
}

it('opens all lanes with equal minion waves and a five vs five roster', () => {
  const game = new Game(solo('lancelot'));
  step(game);
  expect(game.heroes.filter((h) => !h.bot)).toHaveLength(1);
  for (const team of [0, 1]) {
    expect(game.heroes.filter((h) => h.team === team)).toHaveLength(5);
    expect(game.towers.filter((t) => t.team === team)).toHaveLength(6);
    for (const lane of [0, 1, 2])
      expect(
        game.units.filter((u) => u.team === team && u.lane === lane && u.kind === 'minion'),
      ).toHaveLength(4);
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

it('heals only allied heroes with Azura, caps health and protects allies in range', () => {
  const g = new Game(solo('azura'));
  const [p, ally, other] = g.heroes;
  const enemy = g.heroes[5];
  for (const [i, unit] of [p, ally, enemy].entries()) {
    unit.bot = false;
    unit.x = i * 175;
    unit.z = 0;
    unit.hp -= 250;
  }
  const w: Command = { type: 'cast', index: 1, x: 180, z: 0 };
  step(g, w, { ...w, index: 2 });
  expect(p.hp).toBe(p.max - 70);
  expect(ally.hp).toBe(ally.max - 70);
  expect(enemy.hp).toBe(enemy.max - 250);
  expect(ally.shield).toBe(150);
  expect(ally.boost).toBe(2 * HZ);
  expect(other.shield).toBe(0);
  expect(enemy.shield).toBe(0);
  p.level = 3;
  step(g, { ...w, index: 3 });
  expect(ally.hp).toBe(ally.max);
  expect(enemy.hp).toBe(enemy.max - 250 - Math.round(235 * 1.16));
});

it('cuts through targets with Masamune and finishes a wounded hero with bonus damage', () => {
  const g = new Game(solo('masamune'));
  const p = g.heroes[0],
    enemy = g.heroes[5],
    healthy = g.heroes[6];
  Object.assign(p, { x: 0, z: 0, level: 3 });
  Object.assign(enemy, { x: 330, z: 0, bot: false, hp: 490 });
  Object.assign(healthy, { x: 600, z: 260, bot: false });
  const q: Command = { type: 'cast', index: 0, x: 600, z: 0 };
  step(g, q);
  expect(p.x).toBe(600);
  expect(enemy.hp).toBe(490 - Math.round(165 * 1.16));
  expect(healthy.hp).toBe(healthy.max);
  step(g, { ...q, index: 3 });
  expect(g.effects.find((e) => e.kind === 'hit' && e.to === enemy.id)?.value).toBe(
    Math.round(470 * 1.16),
  );
  expect(enemy.alive).toBe(false);
  expect(healthy.hp).toBe(healthy.max - Math.round(290 * 1.16));
});

it('freezes enemies and refreshes longer slows with Efrigid without shielding foes', () => {
  const g = new Game(solo('efrigid')),
    p = g.heroes[0],
    enemy = g.heroes[5];
  Object.assign(p, { x: 0, z: 0 });
  Object.assign(enemy, { x: 300, z: 0, bot: false });
  const c: Command = { type: 'cast', index: 1, x: 300, z: 0 };
  step(g, c, { ...c, index: 2 }, { ...c, index: 0 });
  expect(enemy.stun).toBe(HZ);
  expect(enemy.slow).toBe(3 * HZ);
  expect(enemy.hp).toBe(enemy.max - 135 - 155);
  expect(enemy.shield).toBe(0);
  expect(p.shield).toBe(230);
  run(g, HZ);
  expect(enemy.stun).toBe(0);
  expect(enemy.slow).toBe(2 * HZ);
});
it('unlocks structures only after breaking through an entire lane', () => {
  const game = new Game();
  const [a, b, c] = game.towers;
  expect(game.locked(a)).toBe(true);
  expect(game.locked(b)).toBe(false);
  b.hp = 0;
  expect(game.locked(a)).toBe(false);
  c.hp = 0;
  expect(game.locked(game.cores[0])).toBe(true);
  a.hp = 0;
  expect(game.locked(game.cores[0])).toBe(false);
  expect(game.locked(game.cores[1])).toBe(true);
});
it('routes around forest islands', () => {
  const start = pt(-3900, 0),
    end = pt(-350, -3700);
  const path = findPath(start, end);
  expect(path.length).toBeGreaterThan(1);
  expect(path.at(-1)).toEqual(end);
  let last = start;
  for (const to of path) {
    expect(groves.some((g) => segmentHits(last, to, g, g.r))).toBe(false);
    last = to;
  }
});
it('casts once, checks mana and cooldowns, and keeps an ultimate locked at level one', () => {
  const g = new Game(solo('fee')),
    p = g.heroes[0],
    enemy = g.heroes[5];
  p.x = 0;
  p.z = 0;
  enemy.x = 900;
  enemy.z = 0;
  const q: Command = { type: 'cast', index: 0, x: 1200, z: 0 };
  step(g, q, q, { ...q, index: 3 });
  expect(p.mana).toBe(270);
  expect(enemy.hp).toBe(enemy.max - 170);
  expect(p.cooldowns[0]).toBe(4 * HZ);
  expect(p.cooldowns[3]).toBe(0);
  p.level = 3;
  step(g, { ...q, index: 3 });
  expect(p.cooldowns[3]).toBe(28 * HZ);
  expect(enemy.hp).toBeLessThan(300);
});
it('applies Lancelot shielding, gold costs and upgrade caps in the simulation', () => {
  const g = new Game(solo('lancelot')),
    p = g.heroes[0];
  const buy: Command = { type: 'buy', index: 1 };
  step(g, buy, { type: 'cast', index: 1, x: 0, z: 0 });
  expect(p.shield).toBe(320);
  expect(p.items[1]).toBe(0);
  p.gold = 1300;
  step(g, buy, buy, buy, buy);
  expect(p.items[1]).toBe(3);
  expect(p.max).toBe(1110 + 780);
  expect(p.gold).toBe(400);
  run(g, 4 * HZ);
  expect(p.shield).toBe(0);
});
it('cancels recall on a move, then channels all four seconds to return', () => {
  const g = new Game(solo('fee')),
    p = g.heroes[0];
  p.x = 150;
  p.z = 800;
  step(g, { type: 'recall' });
  step(g, { type: 'move', x: 300, z: 800 });
  expect(p.recall).toBe(0);
  step(g, { type: 'recall' });
  run(g, 4 * HZ - 1);
  expect(p.inBase).toBe(false);
  step(g);
  expect(p.inBase).toBe(true);
});
it('removes a defeated hero from combat until the respawn timer expires', () => {
  const g = new Game(solo('fee')),
    p = g.heroes[0],
    enemy = g.heroes[5];
  const start = pt(p.x, p.z);
  p.x = 0;
  p.z = 0;
  enemy.x = 300;
  enemy.z = 0;
  p.hp = 1;
  run(g, 14);
  expect(p.deaths).toBe(1);
  expect(p.alive).toBe(false);
  run(g, p.respawn);
  expect(p.alive).toBe(true);
  expect(near(p, start, 200)).toBe(true);
});
it('AI pushes all the way through to a destroyed Core in a reproducible match', () => {
  const a = new Game(),
    b = new Game();
  let peak = 0;
  for (let i = 0; i < 10 * 60 * HZ && a.winner === -1; i++) {
    step(a);
    step(b);
    peak = Math.max(peak, a.units.length);
    if (i % 100 === 0) expect(a.checksum()).toBe(b.checksum());
  }
  expect(peak).toBeLessThan(180);
  expect(a.winner).toBeGreaterThanOrEqual(0);
  expect(b.winner).toBe(a.winner);
  expect(a.cores[1 - a.winner].hp).toBe(0);
  expect(a.heroes.some((u) => u.kills > 0 && u.level > 3)).toBe(true);
  const final = a.checksum();
  step(a);
  expect(a.checksum()).toBe(final);
});
