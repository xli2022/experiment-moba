import { runnerImport } from 'vite';
import { resolve } from 'node:path';

const load = async (path) => (await runnerImport(resolve('src/game', path))).module;
const { Game } = await load('game.ts');
const { teamNames } = await load('map.ts');
const { lineup, HZ } = await load('commands.ts');
const { heroIds, heroes } = await load('heroes.ts');

// Run 25 role-balanced 5v5 matches using all 10 heroes (1 per role on each side,
// including Classic 5 vs New 5, New 5 vs Classic 5, and 23 mixed role matchups).
const roles = [
  ['fee', 'connie'],
  ['lancelot', 'leif'],
  ['azura', 'yan'],
  ['masamune', 'hogan'],
  ['efrigid', 'bolton'],
];
const masks = [0, 31];
for (let m = 1; masks.length < 25; m++) {
  const mask = (m * 7) % 32;
  if (!masks.includes(mask)) masks.push(mask);
}
const stats = Object.fromEntries(
  heroIds.map((id) => [
    id,
    { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, cs: 0, earned: 0, level: 0 },
  ]),
);
const wins = [0, 0],
  towers = [0, 0, 0],
  times = [];
let peak = 0;
for (const mask of masks) {
  const seats = lineup();
  for (let r = 0; r < 5; r++) {
    const bit = (mask >> r) & 1;
    seats[r].hero = roles[r][bit];
    seats[r + 5].hero = roles[r][1 - bit];
  }
  const game = new Game(seats);
  let first;
  while (game.winner === -1 && game.tick < HZ * 2700) {
    game.step({ tick: game.tick, orders: [], leavers: [] });
    peak = Math.max(peak, game.units.length);
    first ??= game.towers.find((t) => !t.alive);
  }
  if (game.winner < 0) {
    console.error('No winner after 45 minutes for mask', mask);
    process.exitCode = 1;
  } else {
    wins[game.winner]++;
    times.push(Number((game.tick / HZ / 60).toFixed(2)));
  }
  if (first) towers[first.lane]++;
  for (const u of game.heroes) {
    const row = stats[u.hero];
    row.games++;
    if (game.winner === u.team) row.wins++;
    for (const stat of ['kills', 'deaths', 'assists', 'cs', 'earned', 'level']) row[stat] += u[stat];
  }
}
times.sort((a, b) => a - b);
console.log(`Wins by side (${teamNames.join(', ')})`, wins);
console.log('First tower lost by lane (top, mid, bottom)', towers);
console.log(
  'Duration in minutes (min, median, max)',
  times[0],
  times[Math.floor(times.length / 2)],
  times.at(-1),
);
console.log('Peak units', peak);
console.table(
  heroIds.map((id) => {
    const s = stats[id];
    const n = Math.max(1, s.games);
    return {
      hero: heroes[id].name,
      winPct: Math.round((s.wins * 100) / n) + '%',
      ...Object.fromEntries(
        ['kills', 'deaths', 'assists', 'cs', 'earned', 'level'].map((key) => [
          key,
          Number((s[key] / n).toFixed(1)),
        ]),
      ),
    };
  }),
);
