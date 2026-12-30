import { heroes, gear, type HeroId } from './heroes';
import {
  bases,
  pt,
  near,
  dist2,
  towards,
  clearTrees,
  findPath,
  segmentHits,
  routePoint,
  type Point,
} from './map';
import { HZ, lineup, type Command, type Seat, type Frame } from './commands';

export type Kind = 'hero' | 'tower' | 'core' | 'minion';
type EffectKind =
  | 'attack'
  | 'hit'
  | 'heal'
  | 'fall'
  | 'cast'
  | 'recall'
  | 'level'
  | 'buy'
  | 'spawn'
  | 'dash'
  | 'blocked'
  | 'gold';
export interface Effect {
  kind: EffectKind;
  from: number;
  to: number;
  a: Point;
  b: Point;
  value: number;
}
export const MP = 300;
export const RECALL = 4 * HZ;
export const lanesBySeat = [1, 0, 0, 2, 2];
export const vision = (u: Unit) => (u.kind === 'minion' ? 960 : 1480);
export const bounty = (lvl: number) => 140 + lvl * 75;
const pos = (p: Point) => pt(p.x, p.z);
export class Unit {
  x = 0;
  z = 0;
  dx = 0;
  dz = 0;
  hp = 1;
  max = 1;
  mana = MP;
  shield = 0;
  guard = 0;
  slow = 0;
  stun = 0;
  boost = 0;
  level = 1;
  xp = 0;
  gold = 120;
  items = [0, 0, 0, 0];
  kills = 0;
  deaths = 0;
  assists = 0;
  cs = 0;
  path: Point[] = [];
  chase: Point[] = [];
  walk = pt(0, 0);
  target = -1;
  attack = 0;
  attackAt = -100;
  lastHit = -200;
  recall = 0;
  respawn = 0;
  cooldowns = [0, 0, 0, 0];
  bot = true;
  name = '';
  hero: HeroId = 'fee';
  wp = 1;
  tier = 0;
  ranged = false;
  siege = false;
  retreat = false;
  damageLog: number[] = Array(10).fill(-1000);
  constructor(
    public id: number,
    public team: number,
    public kind: Kind,
    public lane: number,
    p: Point,
    hp: number,
    public power: number,
    public range: number,
    public speed: number,
    public interval: number,
    public radius: number,
  ) {
    this.x = p.x;
    this.z = p.z;
    this.max = this.hp = hp;
    this.dx = team ? -1 : 1;
    this.dz = -this.dx;
  }
  get structure() {
    return this.kind === 'core' || this.kind === 'tower';
  }
  get alive() {
    return this.hp > 0;
  }
  get distancePerTick() {
    return Math.round(this.speed * (this.slow ? 0.56 : 1) * (this.boost ? 1.45 : 1));
  }
  get inBase() {
    return near(this, bases[this.team], 940);
  }
  get idLabel() {
    return this.kind === 'hero'
      ? this.name
      : this.kind === 'tower'
        ? 'Tower'
        : this.kind === 'core'
          ? 'Core'
          : 'Minion';
  }
  canCast(i: number) {
    return (
      this.alive &&
      !this.stun &&
      !this.cooldowns[i] &&
      this.mana >= heroes[this.hero].skills[i].mana &&
      (i !== 3 || this.level >= 3)
    );
  }
  stop() {
    this.target = -1;
    this.path = [];
    this.chase = [];
    this.walk = pt(0, 0);
    this.recall = 0;
  }
}

export class Game {
  tick = 0;
  units: Unit[] = [];
  heroes: Unit[] = [];
  towers: Unit[] = [];
  cores: Unit[] = [];
  private buildings: Unit[] = [];
  winner = -1;
  effects: Effect[] = [];
  private nextId = 0;
  private byId = new Map<number, Unit>();
  private shots: { at: number; from: Unit; to: Unit; damage: number }[] = [];
  constructor(seats: Seat[] = lineup()) {
    seats.forEach(({ hero, name, bot }, i) => {
      const h = heroes[hero],
        team = i < 5 ? 0 : 1;
      const u = this.add(
        new Unit(
          this.nextId++,
          team,
          'hero',
          lanesBySeat[i % 5],
          this.spawn(i),
          h.health,
          h.power,
          Math.round(h.range * 100),
          Math.round((h.speed * 100) / HZ),
          h.interval,
          58,
        ),
      );
      u.name = name;
      u.bot = bot;
      u.hero = hero;
      this.heroes.push(u);
    });
    for (const team of [0, 1]) {
      this.cores.push(
        this.add(new Unit(this.nextId++, team, 'core', 1, bases[team], 3900, 130, 870, 0, 18, 182)),
      );
      for (const lane of [0, 1, 2])
        for (const tier of [1, 2]) {
          const tower = this.add(
            new Unit(
              this.nextId++,
              team,
              'tower',
              lane,
              routePoint(team, lane, tier),
              tier === 1 ? 2350 : 1950,
              125,
              940,
              0,
              19,
              112,
            ),
          );
          tower.tier = tier;
          this.towers.push(tower);
        }
    }
  }
  private add(u: Unit) {
    this.units.push(u);
    if (u.structure) this.buildings.push(u);
    this.byId.set(u.id, u);
    return u;
  }
  get(id: number) {
    return this.byId.get(id);
  }
  private spawn(i: number) {
    const offsets = [
      [350, -350],
      [-50, -450],
      [110, -570],
      [460, 20],
      [590, -160],
    ];
    const [x, z] = offsets[i % 5],
      s = i < 5 ? 1 : -1;
    return pt(s * (-3900 + x), s * (3900 + z));
  }
  private effect(
    kind: EffectKind,
    from: Unit,
    to = from,
    value = 0,
    a: Point = from,
    b: Point = to,
  ) {
    this.effects.push({ kind, from: from.id, to: to.id, value, a: pos(a), b: pos(b) });
  }
  visible(team: number, u: Unit) {
    return (
      team === u.team ||
      u.structure ||
      this.units.some((a) => a.alive && a.team === team && near(a, u, vision(a)))
    );
  }
  locked(u: Unit) {
    if (u.kind === 'core')
      return [0, 1, 2].every((lane) =>
        this.towers.some((t) => t.team === u.team && t.lane === lane && t.alive),
      );
    return (
      u.kind === 'tower' &&
      u.tier === 1 &&
      this.towers.some((t) => t.team === u.team && t.lane === u.lane && t.tier === 2 && t.alive)
    );
  }
  private wave() {
    const stage = Math.min(15, Math.floor(this.tick / (24 * HZ)));
    for (const team of [0, 1])
      for (const lane of [0, 1, 2]) {
        // Taking the inner tower opens a lane to a reinforced vanguard.
        const open = !this.towers.some((t) => t.team !== team && t.lane === lane && t.alive);
        for (let i = 0; i < 4; i++) {
          const ranged = i >= 2;
          const siege = i === 0 && open;
          const p = towards(bases[team], routePoint(team, lane, 1), ranged ? 240 : 460);
          const side = i % 2 ? 80 : -80;
          if (lane !== 2) p.x += side;
          if (lane !== 0) p.z += side;
          const m = this.add(
            new Unit(
              this.nextId++,
              team,
              'minion',
              lane,
              p,
              (ranged ? 225 : 355) + stage * 45,
              (ranged ? 31 : 24) + stage * 6,
              ranged ? 540 : 105,
              24,
              22,
              36,
            ),
          );
          m.ranged = ranged;
          if (siege) {
            m.siege = true;
            m.radius = 54;
            m.power += 56;
            m.range = 370;
            m.max += 850 + stage * 100;
            m.hp = m.max;
          }
        }
      }
  }
  private command(u: Unit, c: Command) {
    if (!u.alive || u.bot) return;
    if (c.type === 'buy') {
      this.buy(u, c.index);
      return;
    }
    if (c.type === 'cast') {
      this.cast(u, c.index, c);
      return;
    }
    if (c.type === 'walk') {
      if (c.x || c.z) u.stop();
      u.walk = pt(c.x, c.z);
      return;
    }
    if (c.type === 'attack') {
      const foe = this.get(c.id);
      if (!foe?.alive || foe.team === u.team || !this.visible(u.team, foe)) return;
      if (this.locked(foe)) {
        this.effect('blocked', u, foe);
        return;
      }
      u.stop();
      u.target = foe.id;
      return;
    }
    u.stop();
    if (c.type === 'move') u.path = findPath(u, c);
    if (c.type === 'recall') u.recall = RECALL;
  }
  private buy(u: Unit, i: number) {
    if (u.items[i] >= 3 || u.gold < gear[i].price) return;
    u.gold -= gear[i].price;
    u.items[i]++;
    if (i === 0) u.power += 22;
    if (i === 1) {
      u.max += 260;
      u.hp += 260;
    }
    if (i === 2) u.speed += Math.round(((heroes[u.hero].speed * 100) / HZ) * 0.12);
    this.effect('buy', u, u, i);
  }
  private cast(u: Unit, i: number, point: Point) {
    if (!u.canCast(i)) return;
    const s = heroes[u.hero].skills[i],
      a = pos(u);
    let b = towards(u, point, Math.round(s.range * 100), s.shape === 'line');
    if (s.shape === 'self') b = pos(u);
    if (s.shape === 'line' && near(a, point, 2)) return;
    u.recall = 0;
    u.cooldowns[i] = Math.round(HZ * s.cooldown * (1 - u.items[3] * 0.15));
    u.mana -= s.mana;
    u.attackAt = this.tick;
    if (!near(a, b, 0)) {
      u.dx = b.x - a.x;
      u.dz = b.z - a.z;
    }
    const scale = 100 + (u.level - 1) * 8 + u.items[0] * 18;
    if (s.shape === 'dash' || s.shape === 'leap') {
      u.stop();
      b = clearTrees(b);
      u.x = b.x;
      u.z = b.z;
      this.effect('dash', u, u, i, a, b);
    }
    this.effect('cast', u, u, i, a, b);
    const scaled = (amount: number) => Math.round((amount * scale) / 100);
    if (s.heal || s.shield || s.boost) {
      for (const ally of this.heroes) {
        if (!ally.alive || ally.team !== u.team) continue;
        if (s.allies ? !near(ally, b, Math.round(s.radius * 100) + ally.radius) : ally !== u)
          continue;
        if (s.boost) ally.boost = Math.max(ally.boost, s.boost * HZ);
        if (s.shield) {
          ally.shield = Math.max(ally.shield, scaled(s.shield));
          ally.guard = 4 * HZ;
        }
        if (s.heal && ally.hp < ally.max) {
          const amount = Math.min(ally.max - ally.hp, scaled(s.heal));
          ally.hp += amount;
          this.effect('heal', u, ally, amount);
        }
      }
    }
    if (!s.damage && !s.slow && !s.stun) return;
    for (const v of this.units) {
      if (!v.alive || v.team === u.team || v.structure) continue;
      const r = Math.round(s.radius * 100) + v.radius;
      const inArea =
        s.shape === 'line' || s.shape === 'dash' ? segmentHits(a, b, v, r) : near(b, v, r);
      if (!inArea) continue;
      if (s.slow) v.slow = Math.max(v.slow, s.slow * HZ);
      if (s.stun) v.stun = Math.max(v.stun, s.stun * HZ);
      if (s.damage) {
        const bonus = s.finisher && v.hp * 2 < v.max ? s.finisher : 0;
        this.hit(u, v, scaled(s.damage + bonus));
      }
    }
  }
  private grant(u: Unit, gold: number, xp: number) {
    u.gold += gold;
    if (u.level >= 12) return;
    u.xp += xp;
    while (u.xp >= bounty(u.level) && u.level < 12) {
      u.xp -= bounty(u.level);
      u.level++;
      u.max += 93;
      u.power += 8;
      u.hp += 93;
      u.mana = MP;
      this.effect('level', u);
    }
  }
  private hit(u: Unit, v: Unit, amount: number) {
    if (!v.alive || this.locked(v) || this.winner !== -1) return;
    if (v.structure) {
      const covered =
        u.kind === 'minion' ||
        this.units.some(
          (a) => a.kind === 'minion' && a.team === u.team && a.alive && near(a, v, v.range + 50),
        );
      // Minions amplify siege damage as a match runs long.
      amount = Math.round(
        amount * (covered ? 1 + Math.max(0, Math.floor(this.tick / (45 * HZ)) - 2) * 0.4 : 0.45),
      );
    }
    v.recall = 0;
    if (u.kind === 'hero') v.damageLog[u.id] = this.tick;
    const absorbed = Math.min(v.shield, amount);
    v.shield -= absorbed;
    amount -= absorbed;
    v.hp = Math.max(0, v.hp - amount);
    v.lastHit = this.tick;
    this.effect('hit', u, v, amount);
    if (v.alive) return;
    // A last hit by a tower or minion still credits the recent attacker.
    let killer = u;
    if (v.kind === 'hero') {
      v.deaths++;
      v.respawn = (6 + v.level) * HZ;
      v.stop();
      if (u.kind !== 'hero') {
        const recent = Math.max(...v.damageLog);
        if (this.tick - recent < 6 * HZ) killer = this.heroes[v.damageLog.indexOf(recent)];
      }
      if (killer.kind === 'hero') killer.kills++;
    }
    this.effect('fall', killer, v);
    if (v.kind === 'core') this.winner = u.team;
    if (v.kind === 'minion' && u.kind === 'hero') u.cs++;
    for (const p of this.heroes) {
      if (p.team !== u.team || !p.alive) continue;
      const assist = this.tick - v.damageLog[p.id] < 6 * HZ;
      if (v.kind === 'hero' && assist && killer !== p) p.assists++;
      if (!v.structure && !near(p, v, 1430) && !assist) continue;
      const gold = v.structure
        ? 110
        : v.kind === 'hero'
          ? killer === p
            ? 160
            : 70
          : u === p
            ? 32
            : 11;
      this.grant(p, gold, v.structure ? 170 : v.kind === 'hero' ? 170 : 54);
      if (killer === p) this.effect('gold', p, v, gold);
    }
  }
  private strike(u: Unit, v: Unit) {
    if (u.attack > 0) return;
    u.attack = u.interval;
    u.attackAt = this.tick;
    u.dx = v.x - u.x;
    u.dz = v.z - u.z;
    const delay = u.range > 300 ? Math.max(2, Math.round(Math.sqrt(dist2(u, v)) / 125)) : 2;
    this.effect('attack', u, v, delay);
    this.shots.push({ at: this.tick + delay, from: u, to: v, damage: u.power });
  }
  private update(u: Unit) {
    if (u.attack > 0) u.attack--;
    if (u.stun > 0) u.stun--;
    if (u.slow > 0) u.slow--;
    if (u.kind !== 'hero') return;
    if (u.guard && --u.guard === 0) u.shield = 0;
    if (u.boost) u.boost--;
    for (let i = 0; i < 4; i++) if (u.cooldowns[i]) u.cooldowns[i]--;
    if (!u.alive) {
      if (--u.respawn > 0) return;
      u.hp = u.max;
      u.mana = MP;
      u.damageLog.fill(-1000);
      u.retreat = false;
      u.wp = 1;
      u.shield = u.guard = u.stun = u.boost = u.slow = 0;
      Object.assign(u, this.spawn(u.id));
      this.effect('spawn', u);
    }
    if (u.recall && --u.recall === 0) {
      Object.assign(u, this.spawn(u.id));
      this.effect('recall', u);
    }
    if (this.tick % HZ === 0) {
      u.hp = Math.min(u.max, u.hp + (u.inBase ? Math.ceil(u.max * 0.22) : 6));
      u.mana = Math.min(MP, u.mana + (u.inBase ? 65 : 6 + u.items[3] * 2));
      this.grant(u, 3, 4);
      if (u.bot) {
        const next = [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 2, 3][u.items.reduce((a, b) => a + b, 0)];
        if (next !== undefined) this.buy(u, next);
      }
    }
  }

  private move(u: Unit, dest: Point) {
    // Split a wave around the near side of a tower instead of funnelling
    // every unit through its centre. Stay on the side already approached.
    let aim = dest;
    for (const t of this.buildings) {
      if (!t.alive || !near(t, u, t.radius + 228)) continue;
      const r = t.radius + u.radius + 20;
      if (near(dest, t, r) || !segmentHits(u, dest, t, r)) continue;
      const x = dest.x - u.x,
        z = dest.z - u.z;
      const side = x * (u.z - t.z) - z * (u.x - t.x);
      const perp = side > 0 || (side === 0 && u.id % 2) ? pt(-z, x) : pt(z, -x);
      const edge = towards(pt(0, 0), perp, r + 52, true);
      aim = pt(t.x + edge.x, t.z + edge.z);
      break;
    }
    const p = clearTrees(towards(u, aim, u.distancePerTick));
    u.dx = p.x - u.x;
    u.dz = p.z - u.z;
    u.x = p.x;
    u.z = p.z;
  }
  private targetFor(u: Unit, reach: number) {
    let best: Unit | undefined,
      low = Infinity;
    for (const v of this.units) {
      if (v.team === u.team || !v.alive || !near(u, v, reach + v.radius)) continue;
      if (v.structure && this.locked(v)) continue;
      const distance = dist2(u, v);
      let score = distance;
      if (u.structure && v.kind === 'minion') score -= 2000000;
      if (u.kind === 'hero' && v.kind === 'hero') score -= 180000;
      if (u.siege && v.structure) score -= 1200000;
      if (u.kind === 'hero' && v.kind === 'core' && near(u, v, u.range + v.radius))
        score -= 1800000;
      if (v.id === u.target) score -= 90000;
      if (score < low) {
        low = score;
        best = v;
      }
    }
    return best;
  }
  private player(u: Unit) {
    if (u.walk.x || u.walk.z) {
      this.move(u, pt(u.x + 100 * u.walk.x, u.z + 100 * u.walk.z));
      return;
    }
    const next = u.path[0];
    if (next) {
      this.move(u, next);
      if (near(u, next, 8)) u.path.shift();
      return;
    }
    const foe = this.get(u.target);
    if (foe?.alive && this.visible(u.team, foe)) {
      if (near(u, foe, u.range + foe.radius)) this.strike(u, foe);
      else {
        // Keep a chase order through pathfinding, refreshing when the target moves.
        if (!u.chase.length || !near(u.chase[u.chase.length - 1], foe, 140))
          u.chase = findPath(u, foe);
        this.move(u, u.chase[0]);
        if (near(u, u.chase[0], 10)) u.chase.shift();
      }
      return;
    }
    u.target = -1;
    const v = this.targetFor(u, u.range);
    if (v) this.strike(u, v);
  }
  private march(u: Unit, back = false) {
    const point = (i: number) => routePoint(u.team, u.lane, i);
    if (back) {
      if (u.wp > 1 && near(u, point(u.wp - 1), 240)) u.wp--;
      this.move(u, point(u.wp - 1));
    } else {
      if (u.wp < 8 && near(u, point(u.wp), 240)) u.wp++;
      this.move(u, point(u.wp));
    }
  }
  private botHeal(u: Unit) {
    if (heroes[u.hero].kit !== 'support' || !u.canCast(1) || u.inBase) return false;
    const range = heroes[u.hero].skills[1].range * 100;
    let target: Unit | undefined;
    for (const ally of this.heroes) {
      if (!ally.alive || ally.team !== u.team || !near(u, ally, range)) continue;
      if (ally.hp < ally.max * 0.78 && (!target || ally.hp * target.max < target.hp * ally.max))
        target = ally;
    }
    if (!target) return false;
    this.cast(u, 1, target);
    return true;
  }
  private botCast(u: Unit, v: Unit) {
    if (v.structure) return;
    const { kit, skills } = heroes[u.hero];
    const ready = (i: number) => {
      const s = skills[i];
      return u.canCast(i) && near(u, v, (s.range || s.radius) * 100 + v.radius);
    };
    if ((kit === 'knight' || kit === 'assassin') && u.canCast(1) && u.hp < u.max * 0.8)
      return this.cast(u, 1, u);
    if (kit === 'mage' && u.canCast(2) && (ready(2) || u.hp < u.max * 0.6))
      return this.cast(u, 2, u);
    if (
      kit === 'support' &&
      u.canCast(2) &&
      this.heroes.some(
        (ally) =>
          ally.alive &&
          ally.team === u.team &&
          near(u, ally, skills[2].radius * 100) &&
          this.tick - ally.lastHit < 2 * HZ,
      )
    )
      return this.cast(u, 2, u);
    if (v.kind === 'hero' && ready(3) && (kit !== 'assassin' || v.hp * 2 < v.max))
      return this.cast(u, 3, v);
    if (ready(0)) return this.cast(u, 0, v);
    if ((kit === 'archer' || kit === 'mage') && ready(1)) return this.cast(u, 1, v);
    if ((kit === 'assassin' || (kit === 'knight' && !near(u, v, 285))) && ready(2))
      this.cast(u, 2, v);
  }
  private auto(u: Unit) {
    const bot = u.kind === 'hero';
    const castNow = bot && (this.tick + u.id) % 10 === 0 && !this.botHeal(u);
    if (bot) {
      if (u.hp < u.max * 0.17) u.retreat = true;
      if (u.hp > u.max * 0.88) u.retreat = false;
      if (u.retreat) {
        if (!u.inBase) this.march(u, true);
        return;
      }
    }
    const v = this.targetFor(u, bot ? 1020 : u.structure ? u.range : 680);
    u.target = v?.id ?? -1;
    if (!u.structure) {
      if (bot) {
        const danger = this.towers.find(
          (t) => t.team !== u.team && t.alive && near(t, u, t.range + 190),
        );
        if (
          danger &&
          !this.units.some(
            (m) =>
              m.team === u.team && m.kind === 'minion' && m.alive && near(m, danger, danger.range),
          )
        ) {
          if (near(danger, u, danger.range + 118)) this.march(u, true);
          return;
        }
      }
      if (!v) {
        this.march(u);
        return;
      }
      if (castNow) {
        this.botCast(u, v);
        if (!v.alive) return;
      }
      if (!near(u, v, u.range + v.radius)) {
        this.move(u, v);
        return;
      }
    }
    if (v) this.strike(u, v);
  }
  private separate() {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.structure) continue;
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const v = this.units[j];
        if (!v.alive || (!v.structure && j < i)) continue;
        const r = u.radius + v.radius;
        const d = dist2(u, v);
        if (d >= r * r) continue;
        const n = Math.sqrt(d) || 1;
        const push = Math.min(16, (r - n) * (v.structure ? 1 : 0.5));
        const dx = Math.round(((d ? u.x - v.x : 1) * push) / n),
          dz = Math.round(((u.z - v.z) * push) / n);
        u.x += dx;
        u.z += dz;
        if (!v.structure) {
          v.x -= dx;
          v.z -= dz;
          clearTrees(v);
        }
      }
      clearTrees(u);
    }
  }
  step(frame: Frame) {
    if (this.winner !== -1) return;
    if (frame.tick !== this.tick) throw new Error('Out of order simulation frame');
    this.effects = [];
    if (this.tick % (14 * HZ) === 0) this.wave();
    this.tick++;
    for (const slot of frame.leavers) {
      const h = this.heroes[slot];
      h.stop();
      h.bot = true;
      let best = Infinity;
      for (let i = 1; i <= 8; i++) {
        const d = dist2(h, routePoint(h.team, h.lane, i));
        if (d < best) {
          h.wp = i;
          best = d;
        }
      }
    }
    for (const u of this.units) this.update(u);
    for (const order of frame.orders) this.command(this.heroes[order.slot], order.command);
    this.shots = this.shots.filter((s) => {
      if (s.at > this.tick) return true;
      this.hit(s.from, s.to, s.damage);
      return false;
    });
    for (const u of this.units) {
      if (!u.alive || u.stun || u.recall) continue;
      if (u.bot) this.auto(u);
      else this.player(u);
    }
    this.separate();
    this.units = this.units.filter((u) => {
      if (u.kind !== 'minion' || u.alive) return true;
      this.byId.delete(u.id);
      return false;
    });
  }
  // Hash all non-visual state on the same tick on every peer.
  checksum() {
    let h = 2166136261;
    const add = (value: number) => {
      h = Math.imul(h ^ value, 16777619);
    };
    add(this.tick);
    add(this.winner);
    add(this.nextId);
    for (const u of this.units) {
      for (const n of [
        u.id,
        u.x,
        u.z,
        u.team,
        u.wp,
        u.bot ? 1 : 0,
        u.retreat ? 1 : 0,
        u.hp,
        u.max,
        u.power,
        u.speed,
        u.shield,
        u.guard,
        u.boost,
        u.stun,
        u.slow,
        u.target,
        u.attack,
        u.respawn,
        u.mana,
        u.level,
        u.gold,
        u.xp,
        u.recall,
        u.walk.x,
        u.walk.z,
        u.kills,
        u.assists,
        u.deaths,
        u.cs,
        ...u.cooldowns,
        ...u.items,
        ...u.damageLog,
      ])
        add(n);
      for (const path of [u.path, u.chase]) {
        add(path.length);
        for (const p of path) {
          add(p.x);
          add(p.z);
        }
      }
    }
    for (const s of this.shots) {
      add(s.at);
      add(s.from.id);
      add(s.to.id);
      add(s.damage);
    }
    return h >>> 0;
  }
}
