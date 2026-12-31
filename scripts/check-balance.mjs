import { runnerImport } from 'vite';
import { resolve } from 'node:path';

const load = async (path) => (await runnerImport(resolve('src/game', path))).module;
const { Game } = await load('game.ts');
const { lineup, HZ } = await load('commands.ts');
const { heroIds, heroes } = await load('heroes.ts');

// Rotate both lineups across seats (25 matches) up to 45 minutes of Summoner's Rift time.
const stats = Object.fromEntries(
  heroIds.map((id) => [id, { kills: 0, deaths: 0, assists: 0, cs: 0, earned: 0, level: 0 }]),
);
const wins = [0, 0],
  towers = [0, 0, 0],
  times = [];
let peak = 0;
for (const a of heroIds.keys()) {
  for (const b of heroIds.keys()) {
    const seats = lineup();
    seats.forEach((s, i) => {
      s.hero = heroIds[(i + (i < 5 ? a : b)) % heroIds.length];
    });
    const game = new Game(seats);
    let first;
    while (game.winner === -1 && game.tick < HZ * 2700) {
      game.step({ tick: game.tick, orders: [], leavers: [] });
      peak = Math.max(peak, game.units.length);
      first ??= game.towers.find((t) => !t.alive);
    }
    if (game.winner < 0) {
      console.error('No winner after 45 minutes for rotations', a, b);
      process.exitCode = 1;
    } else {
      wins[game.winner]++;
      times.push(Number((game.tick / HZ / 60).toFixed(2)));
    }
    if (first) towers[first.lane]++;
    for (const u of game.heroes) {
      for (const stat of Object.keys(stats[u.hero])) stats[u.hero][stat] += u[stat];
    }
  }
}
times.sort((a, b) => a - b);
console.log('Wins by side (Azure, Ember)', wins);
console.log('First tower lost by lane (top, mid, bottom)', towers);
console.log(
  'Duration in minutes (min, median, max)',
  times[0],
  times[Math.floor(times.length / 2)],
  times.at(-1),
);
console.log('Peak units', peak);
console.table(
  heroIds.map((id) => ({
    hero: `${heroes[id].name} (${heroes[id].lolChampion})`,
    ...Object.fromEntries(
      Object.entries(stats[id]).map(([key, sum]) => [
        key,
        Number((sum / (heroIds.length ** 2 * 2)).toFixed(1)),
      ]),
    ),
  })),
);
