import { gear, SLOTS } from './items';
import { heroes, heroIds, type HeroId } from './heroes';
import { LIMIT } from './map';

export const HZ = 20;
export const STEP = 1000 / HZ; // 50ms fixed lockstep tick
export const MAX_COMMANDS = 8;

export interface Seat {
  hero: HeroId;
  name: string;
  bot: boolean;
}

export const botNames = [
  'Nia',
  'Alder',
  'Briar',
  'Jett',
  'Pax',
  'Ash',
  'Rook',
  'Nyx',
  'Ember',
  'Vale',
];

export function lineup(): Seat[] {
  return botNames.map((name, i) => ({ name, hero: heroIds[i % heroIds.length], bot: true }));
}

// Leave human picks alone. Keep bots on their usual hero and role where possible,
// then fill any gaps in the team with unused roles and heroes.
export function fillBots(seats: Seat[]) {
  for (const start of [0, 5]) {
    const team = seats.slice(start, start + 5);
    const takenHeroes = new Set<HeroId>();
    const takenRoles = new Set<string>();
    for (const seat of team) {
      if (!seat.bot) {
        takenHeroes.add(seat.hero);
        takenRoles.add(heroes[seat.hero].kit);
      }
    }
    const gaps: Seat[] = [];
    for (const seat of team) {
      if (!seat.bot) continue;
      const role = heroes[seat.hero].kit;
      if (takenHeroes.has(seat.hero) || takenRoles.has(role)) {
        gaps.push(seat);
      } else {
        takenHeroes.add(seat.hero);
        takenRoles.add(role);
      }
    }
    // Prefer this side's default 5-hero pool first so Team 0 stays classic and Team 1 stays new roster.
    const pool = [...heroIds.slice(start, start + 5), ...heroIds.slice(5 - start, 10 - start)];
    for (const seat of gaps) {
      const pick =
        pool.find((id) => !takenHeroes.has(id) && !takenRoles.has(heroes[id].kit)) ??
        pool.find((id) => !takenHeroes.has(id));
      if (pick) {
        seat.hero = pick;
        takenHeroes.add(pick);
        takenRoles.add(heroes[pick].kit);
      }
    }
  }
}

export function solo(hero: HeroId) {
  const seats = lineup();
  seats[0] = { name: 'You', hero, bot: false };
  fillBots(seats);
  return seats;
}

export type Command =
  | { type: 'move' | 'walk' | 'attackMove'; x: number; z: number }
  | { type: 'attack' | 'smite'; id: number }
  | { type: 'cast'; index: number; x: number; z: number }
  | { type: 'buy' | 'sell' | 'learn' | 'useItem'; index: number }
  | { type: 'recall' | 'stop' };

export type Order = { slot: number; command: Command };
export type Frame = { tick: number; orders: Order[]; leavers: number[]; checksum?: number };

export const integer = (n: unknown, max: number, min = 0): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
export const validName = (name: unknown): name is string =>
  typeof name === 'string' && /^[a-zA-Z0-9 _-]{1,14}$/.test(name) && name.trim().length > 0;
export const validHero = (id: unknown): id is HeroId => heroIds.includes(id as HeroId);

export function validCommand(c: unknown): c is Command {
  if (!c || typeof c !== 'object') return false;
  const obj = c as Record<string, unknown>;
  switch (obj.type) {
    case 'move':
    case 'attackMove':
    case 'cast':
      return (
        (obj.type !== 'cast' || integer(obj.index, 3)) &&
        integer(obj.x, LIMIT, -LIMIT) &&
        integer(obj.z, LIMIT, -LIMIT)
      );
    case 'walk':
      return integer(obj.x, 1, -1) && integer(obj.z, 1, -1);
    case 'attack':
      return integer(obj.id, 1e7);
    case 'smite':
      // No hovered monster. Let the simulation pick the weakest one in range.
      return integer(obj.id, 1e7, -1);
    case 'buy':
      return integer(obj.index, gear.length - 1);
    case 'sell':
    case 'useItem':
      return integer(obj.index, SLOTS - 1);
    case 'learn':
      return integer(obj.index, 3);
    case 'stop':
    case 'recall':
      return true;
    default:
      return false;
  }
}
