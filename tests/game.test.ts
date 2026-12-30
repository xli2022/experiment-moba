import { expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { solo, type Command, HZ } from '../src/game/commands';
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
