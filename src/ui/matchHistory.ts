import { HZ } from '../game/commands';
import type { Game, Unit } from '../game/game';
import { near, type Point } from '../game/map';
import { laneOpponent } from './coverage';

type Peak = { amount: number; tick: number };
const peak = (): Peak => ({ amount: 0, tick: 0 });
function remember(record: Peak, amount: number, tick: number) {
  if (amount > record.amount) {
    record.amount = amount;
    record.tick = tick;
  }
}

export interface Rivalry {
  pair: [Unit, Unit];
  first: number;
  started: number;
  wins: [number, number];
  last: number;
  previous: number;
  tick: number;
}
export interface Battle extends Point {
  start: number;
  end: number;
  kills: [number, number];
  goldBefore: number;
}

// Match-local facts never depend on which plays were spoken, or where
// the viewer put the camera. Store places and scores at the time of play.
export class MatchHistory {
  readonly rivals = new Map<string, Rivalry>();
  readonly fights: Battle[] = [];
  readonly goldBehind = [peak(), peak()];
  readonly killsBehind = [peak(), peak()];
  readonly roughStart = new Map<number, number>();
  readonly farmBehind = new Map<number, Peak>();
  readonly stopped = new Set<number>();
  readonly savedBase: ({ tick: number; hp: number } | undefined)[] = [];
  readonly drakes: { team: number; tick: number }[] = [];
  opening?: Rivalry;
  objective?: { team: number; tick: number; tower: boolean; at: Point };
  gold = 0;
  scores = [0, 0];
  leadChanges = 0;
  private leader = -1;

  constructor(readonly game: Game) {}

  // Track the head-to-head by seat, even across deaths to other opponents.
  kill(killer: Unit, victim: Unit, where: Point) {
    const { tick } = this.game;
    const side = killer.team;
    const pair: [Unit, Unit] = side === 0 ? [killer, victim] : [victim, killer];
    const key = `${pair[0].id}/${pair[1].id}`;
    let rival = this.rivals.get(key);
    if (!rival) {
      rival = { pair, first: side, started: tick, wins: [0, 0], last: -1, previous: -1, tick };
      this.rivals.set(key, rival);
      this.opening ??= rival;
    }
    rival.previous = rival.last;
    rival.last = side;
    rival.tick = tick;
    rival.wins[side]++;

    const index = this.fights.findIndex((f) => tick - f.end <= 10 * HZ && near(f, where, 1800));
    let fight = this.fights[index];
    if (!fight) {
      fight = {
        x: where.x,
        z: where.z,
        start: tick,
        end: tick,
        kills: [0, 0],
        goldBefore: this.gold,
      };
    } else {
      // Parallel fights can alternate kills. Keep the most recent result first.
      this.fights.splice(index, 1);
    }
    this.fights.unshift(fight);
    fight.kills[side]++;
    fight.end = tick;
    return rival;
  }

  capture(team: number, at: Point, tower: boolean, drake = false) {
    const tick = this.game.tick;
    this.objective = { team, tick, tower, at: { x: at.x, z: at.z } };
    if (drake) this.drakes.push({ team, tick });
  }

  // Sample after the tick's effects so a fight starts with its pre-kill gold.
  update() {
    const { heroes, tick, cores } = this.game;
    this.scores[0] = this.scores[1] = this.gold = 0;
    for (const h of heroes) {
      this.scores[h.team] += h.kills;
      this.gold += h.team === 0 ? h.earned : -h.earned;
      if (h.deaths >= 2 && h.kills === 0 && !this.roughStart.has(h.id))
        this.roughStart.set(h.id, tick);
      if (tick % HZ === 0 && h.lane !== 3) {
        const other = laneOpponent(h, heroes);
        if (other && other.cs > h.cs) {
          const record = this.farmBehind.get(h.id) ?? peak();
          remember(record, other.cs - h.cs, tick);
          this.farmBehind.set(h.id, record);
        }
      }
    }
    for (const c of cores) {
      const side = c.team;
      remember(this.goldBehind[side], this.margin(1 - side), tick);
      remember(this.killsBehind[side], this.scores[1 - side] - this.scores[side], tick);
      if (c.alive && c.hp <= c.max * 0.35 && tick - c.lastHit < HZ && !this.savedBase[side])
        this.savedBase[side] = { tick, hp: c.hp };
    }
    if (Math.abs(this.gold) >= 500) {
      const side = this.gold > 0 ? 0 : 1;
      if (this.leader !== -1 && side !== this.leader) this.leadChanges++;
      this.leader = side;
    }
  }

  margin(team: number) {
    return team === 0 ? this.gold : -this.gold;
  }
}
