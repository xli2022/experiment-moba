import { heroes, LEVEL_CAP, skillDamage, type DamageType } from './heroes';
import {
  gear,
  hasPassive,
  PASSIVE_GOLD_PER_10S,
  PASSIVE_GOLD_START,
  purchase,
  refund,
} from './items';
import {
  Unit,
  BOLTON_Q_HOLD_TICKS,
  MASAMUNE_R2_RANGE,
  FIRST_WAVE_TICK,
  WAVE_EARLY,
  WAVE_MID,
  WAVE_LATE,
  PLATING_END_TICK,
  INHIB_RESPAWN,
  NEXUS_TURRET_RESPAWN,
  xpToNext,
  respawnTicks,
  lanesBySeat,
  vision,
  troops,
  type Cast,
  type Kind,
  type Troop,
} from './units';
export {
  Unit,
  RECALL,
  FIRST_WAVE_TICK,
  WAVE_EARLY,
  PLATING_END_TICK,
  xpToNext,
  respawnTicks,
  lanesBySeat,
  vision,
  troops,
  type Kind,
} from './units';
import {
  bases,
  fountains,
  nexusTurrets,
  pt,
  near,
  dist2,
  length,
  towards,
  clearTrees,
  findPath,
  segmentHits,
  routePoint,
  LANE_LAST,
  LIMIT,
  inWall,
  brushAt,
  type Point,
} from './map';
import { HZ, STEP, lineup, validCommand, type Command, type Seat, type Frame } from './commands';
import {
  BARON_BUFF_TICKS,
  BARON_RESPAWN,
  BARON_SPAWN_TICK,
  BLUE_BUFF_TICKS,
  campDefs,
  DRAKE_CYCLE,
  DRAGON_RESPAWN,
  ELDER_BUFF_TICKS,
  ELDER_RESPAWN,
  HERALD_DESPAWN_TICK,
  monsters,
  NEUTRAL_TEAM,
  RED_BUFF_TICKS,
  SHRINE_DURATION,
  SMITE_CD,
  SMITE_RANGE,
  SMITE_RECHARGE,
  smiteDamage,
  type CampState,
  type DrakeElement,
  type MonsterKind,
} from './jungle';
export {
  campDefs,
  monsters,
  NEUTRAL_TEAM,
  smiteDamage,
  type CampState,
  type MonsterKind,
} from './jungle';
import {
  buildAiCache,
  estimateBasicDamage,
  holdBotTurn,
  planTeamMacro,
  smartBotBuild,
  steerAroundHazards,
  stepBot,
  type AiCache,
  type BotHost,
} from './ai';

export type EffectKind =
  | 'attack'
  | 'hit'
  | 'heal'
  | 'fall'
  | 'cast'
  | 'recall'
  | 'level'
  | 'buy'
  | 'sell'
  | 'spawn'
  | 'blocked'
  | 'gold'
  | 'plate'
  | 'heraldCharge'
  | 'inhib'
  | 'spin'
  | 'stasis'
  | 'smite'
  | 'objective';

export interface Effect {
  kind: EffectKind;
  from: number;
  to: number;
  // Fallen minions and monsters leave the unit list before presentation.
  source?: Kind;
  victim?: Kind;
  a: Point;
  b: Point;
  value: number;
  dmgType?: DamageType;
  crit?: boolean;
  revive?: boolean;
  landing?: boolean;
  primaryCast?: boolean; // First release of a spell, excluding echoes, recasts and passive effects.
}

const pos = (p: Point) => pt(p.x, p.z);
const ASSIST_WINDOW = 10 * HZ; // 10s League of Legends assist credit window
const EXECUTE_WINDOW = 13 * HZ; // 13s execution credit window
const MINION_XP_RANGE = 1500;
const KILL_XP_RANGE = 1600;
const TURRET_TRUE_SIGHT = 1095;

// Exact League of Legends kill-streak shutdown bonus gold (capped at +700g for 1000g total payout)
const SHUTDOWN_TABLE = [0, 0, 150, 300, 400, 500, 600, 700];
export const shutdown = (spree: number) =>
  SHUTDOWN_TABLE[Math.max(0, Math.min(SHUTDOWN_TABLE.length - 1, spree))];

// Exact League of Legends death-streak reduced base kill gold
const DEATH_BOUNTY_TABLE = [300, 274, 220, 176, 140, 112, 100];
export const killBaseGold = (deathStreak: number) =>
  DEATH_BOUNTY_TABLE[Math.max(0, Math.min(DEATH_BOUNTY_TABLE.length - 1, deathStreak))];

export type MissileKind =
  | 'volley'
  | 'hawk'
  | 'crystalArrow'
  | 'highNote'
  | 'beatDrop'
  | 'encore'
  | 'shuriken'
  | 'iceShard'
  | 'iceShardShatter'
  | 'glacialClaw'
  | 'explosiveCharge'
  | 'busterShot'
  | 'volcanicFissure'
  | 'forgeRamIn'
  | 'forgeRamOut'
  | 'timeBomb'
  | 'undertowAxe'
  | 'shockingOrb';

export interface Missile {
  id: number;
  fromId: number;
  team: number;
  skillIndex: number;
  rank: number;
  kind: MissileKind;
  a: Point;
  b: Point;
  head: Point;
  speed: number; // LoL units/sec
  radius: number;
  traveled: number;
  maxRange: number;
  hit: Set<number>;
  groupId: number; // Shared hit group (e.g. Ashe W arrows)
  targetId?: number;
  extra?: number;
}

export type ZoneKind =
  | 'vision'
  | 'shroud'
  | 'tombBlizzard'
  | 'hatefog'
  | 'assassinRing'
  | 'shrine'
  | 'magmaPillar'
  | 'timeBomb'
  | 'droppedAxe'
  | 'eyeOfDestruction'
  | 'arcaneBarrage'
  | 'explosiveBomb';
export interface Zone {
  id: number;
  kind: ZoneKind;
  fromId: number;
  team: number;
  x: number;
  z: number;
  radius: number;
  until: number;
  nextTick: number;
  damage: number;
  slowPct: number;
  targetId: number;
  rank?: number;
  stacks?: number;
  readyAt?: number;
  centerDamage?: number;
  centerSlow?: number;
}

export interface Thrall {
  id: number;
  fromId: number;
  team: number;
  x: number;
  z: number;
  until: number;
  damage: number;
}

export interface Dash {
  unitId: number;
  kind:
    | 'akaliE1'
    | 'akaliE2'
    | 'akaliR1'
    | 'akaliR2'
    | 'tristanaW'
    | 'ornnE'
    | 'ornnR2'
    | 'knockback';
  rank: number;
  a: Point;
  b: Point;
  targetId: number;
  speed: number;
  hit: Set<number>;
}

interface EchoCast {
  at: number;
  unitId: number;
  cast: Cast;
}

export interface Shot {
  at: number;
  // Keep the shooter until impact, even if a dead minion leaves the unit list.
  source: Unit;
  toId: number;
  damage: number;
  dmgType: DamageType;
  crit: boolean;
  onHit: boolean;
}

// Damage can create a new thrall or shrine during this pass. Array.filter
// only visits the starting length, so retain the new effects for the next tick.
function advanceEffects<T>(active: T[], advance: (effect: T) => boolean) {
  const count = active.length;
  const kept = active.filter(advance);
  for (let i = count; i < active.length; i++) kept.push(active[i]);
  return kept;
}

export class Game implements BotHost {
  tick = 0;
  units: Unit[] = [];
  heroes: Unit[] = [];
  towers: Unit[] = [];
  inhibitors: Unit[] = [];
  cores: Unit[] = [];
  private buildings: Unit[] = [];
  winner = -1;
  firstBlood = false;
  firstTurret = false;
  waveCount = 0;
  nextWaveTick = FIRST_WAVE_TICK;
  effects: Effect[] = [];
  private nextId = 0;
  private nextEntityId = 1;
  private byId = new Map<number, Unit>();
  missiles: Missile[] = [];
  zones: Zone[] = [];
  thralls: Thrall[] = [];
  private dashes: Dash[] = [];
  private echoes: EchoCast[] = [];
  shots: Shot[] = [];
  private volleyHits = new Map<number, Set<number>>();
  private hasSuperMinion = false;
  private hasBaronBuff = false;
  camps: CampState[] = [];
  drakes: [number, number] = [0, 0];
  barons: [number, number] = [0, 0];
  soulTeam = -1;
  drakeCount = 0;
  lastSeenTick: number[][] = [Array(10).fill(-1000), Array(10).fill(-1000)];
  lastSeenX: number[][] = [Array(10).fill(0), Array(10).fill(0)];
  lastSeenZ: number[][] = [Array(10).fill(0), Array(10).fill(0)];

  constructor(seats: Seat[] = lineup()) {
    // Assign natural League of Legends roles (1 Top, 1 Mid, 2 Bot, 1 Jungle) matching champion roles
    const teamLanes = [0, 1].map((team) => {
      const slice = seats.slice(team * 5, team * 5 + 5);
      const quotas = [1, 1, 2, 1]; // Top=1, Mid=1, Bot=2, Jungle=1
      const assigned = Array(5).fill(-1);
      // First pass: assign each champion to its natural LoL role if quota available
      slice.forEach((seat, idx) => {
        const pref = heroes[seat.hero].defaultLane;
        if (quotas[pref] > 0) {
          assigned[idx] = pref;
          quotas[pref]--;
        }
      });
      // Second pass: fill remaining seats (e.g., duplicate hero picks)
      slice.forEach((_, idx) => {
        if (assigned[idx] !== -1) return;
        const open = quotas.findIndex((q) => q > 0);
        assigned[idx] = open >= 0 ? open : lanesBySeat[idx];
        if (open >= 0) quotas[open]--;
      });
      return assigned;
    });

    seats.forEach(({ hero, name, bot }, i) => {
      const h = heroes[hero],
        team = i < 5 ? 0 : 1;
      const u = this.add(
        new Unit(
          this.nextId++,
          team,
          'hero',
          teamLanes[team][i % 5],
          this.spawn(i),
          h.hp,
          h.ad,
          h.range,
          h.ms,
          Math.round(1000 / h.baseAS / STEP),
          h.radius,
        ),
      );
      u.name = name;
      u.bot = bot;
      u.hero = hero;
      u.mana = h.mana;
      u.maxMana = h.mana;
      u.rebuild();
      u.hp = u.max;
      u.mana = u.resourceMax;
      this.heroes.push(u);
    });

    for (const team of [0, 1]) {
      // Nexus (Core): 5500 HP, 20 HP/s regen, does not attack
      const nexus = this.add(
        new Unit(this.nextId++, team, 'core', 1, bases[team], 5500, 0, 0, 0, 24, 180),
      );
      nexus.armor = 0;
      nexus.ward = 0;
      this.cores.push(nexus);

      // 2 Nexus Turrets (Tier 4): 3500 HP, 170 AD, 70 Armor/MR, 0.833 AS (1200ms)
      for (const posTurret of nexusTurrets[team]) {
        const nt = this.add(
          new Unit(this.nextId++, team, 'tower', 1, posTurret, 3500, 170, 750, 0, 24, 88),
        );
        nt.tier = 4;
        nt.armor = nt.baseArmor = 70;
        nt.ward = nt.baseMr = 70;
        nt.intervalMs = 1200;
        nt.windupMs = 250;
        this.towers.push(nt);
      }

      // Per-lane Inhibitors + Outer (T1), Inner (T2), Inhibitor Turret (T3)
      for (const lane of [0, 1, 2]) {
        const inhib = this.add(
          new Unit(
            this.nextId++,
            team,
            'inhibitor',
            lane,
            routePoint(team, lane, 1),
            4000,
            0,
            0,
            0,
            24,
            110,
          ),
        );
        inhib.armor = 20;
        inhib.ward = 0;
        this.inhibitors.push(inhib);

        const specs: [tier: number, wp: number, hp: number, ad: number, res: number][] = [
          [3, 2, 4750, 195, 70], // Inhibitor Turret
          [2, 3, 5000, 195, 55], // Inner Turret
          [1, 4, 5000, 182, 40], // Outer Turret (with 5 plates until 14:00)
        ];
        for (const [tier, wp, hp, ad, res] of specs) {
          const t = this.add(
            new Unit(
              this.nextId++,
              team,
              'tower',
              lane,
              routePoint(team, lane, wp),
              hp,
              ad,
              750,
              0,
              24,
              88,
            ),
          );
          t.tier = tier;
          t.armor = t.baseArmor = res;
          t.ward = t.baseMr = res;
          t.intervalMs = 1200;
          t.windupMs = 250;
          if (tier === 1) t.plates = 5;
          this.towers.push(t);
        }
      }
    }

    // Initialize all 16 Summoner's Rift neutral jungle camps & epic monster pits
    this.camps = campDefs.map((def) => ({
      id: def.id,
      type: def.type,
      side: def.side,
      x: def.x,
      z: def.z,
      leash: def.leash,
      epic: def.epic,
      buff: def.buff,
      spawned: false,
      respawnAt: def.firstSpawn,
      aliveIds: [],
      element: DRAKE_CYCLE[0],
      stage: def.type === 'baron' ? 'herald' : def.type === 'dragon' ? 'drake' : 'standard',
    }));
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
      [120, -120],
      [-60, -160],
      [160, 60],
      [-120, -30],
      [30, 120],
    ];
    const [x, z] = offsets[i % 5];
    const f = fountains[i < 5 ? 0 : 1];
    return i < 5 ? pt(f.x + x, f.z + z) : pt(f.x + z, f.z + x);
  }
  private effect(
    kind: EffectKind,
    from: Unit,
    to = from,
    value = 0,
    a: Point = from,
    b: Point = to,
    dmgType?: DamageType,
    crit?: boolean,
  ) {
    const event: Effect = {
      kind,
      from: from.id,
      to: to.id,
      source: from.kind,
      victim: to.kind,
      value,
      a: pos(a),
      b: pos(b),
      dmgType,
      crit,
    };
    this.effects.push(event);
    return event;
  }

  // Exact League of Legends vision including Twilight Shroud invisibility, Summoner's Rift brush stealth & Turret True Sight
  visible(team: number, u: Unit) {
    if (team === u.team || u.structure) return true;
    if (u.invis && !this.revealedByTurret(team, u)) return false;
    const b = brushAt(u);
    if (b >= 0) {
      if (this.revealedByTurret(team, u)) return true;
      if (
        this.zones.some(
          (z) =>
            (z.kind === 'vision' || z.kind === 'shrine') &&
            z.team === team &&
            near(z, u, z.radius),
        )
      )
        return true;
      if (
        this.missiles.some(
          (m) => m.kind === 'hawk' && m.team === team && near(m.head, u, m.radius),
        )
      )
        return true;
      if (this.units.some((a) => a.alive && a.team === team && brushAt(a) === b)) return true;
      return this.tick < u.brushRevealUntil && this.hasVision(team, u);
    }
    return this.hasVision(team, u);
  }

  hasVision(team: number, point: Point) {
    if (
      this.zones.some(
        (z) =>
          (z.kind === 'vision' || z.kind === 'shrine') &&
          z.team === team &&
          near(z, point, z.radius),
      )
    )
      return true;
    if (
      this.missiles.some(
        (m) => m.kind === 'hawk' && m.team === team && near(m.head, point, m.radius),
      )
    )
      return true;
    return this.units.some((a) => a.alive && a.team === team && near(a, point, vision(a)));
  }

  locked(u: Unit) {
    if (u.kind === 'core') {
      const anyInhibDown = this.inhibitors.some((i) => i.team === u.team && !i.alive);
      const anyNexusTurretUp = this.towers.some(
        (t) => t.team === u.team && t.tier === 4 && t.alive,
      );
      return !anyInhibDown || anyNexusTurretUp;
    }
    if (u.kind === 'tower' && u.tier === 4) {
      return this.inhibitors.every((i) => i.team !== u.team || i.alive);
    }
    if (u.kind === 'inhibitor') {
      return this.towers.some(
        (t) => t.team === u.team && t.lane === u.lane && t.tier === 3 && t.alive,
      );
    }
    if (u.kind === 'tower' && u.tier > 1 && u.tier <= 3) {
      return this.towers.some(
        (t) => t.team === u.team && t.lane === u.lane && t.tier === u.tier - 1 && t.alive,
      );
    }
    return false;
  }

  // Exact League of Legends Summoner's Rift wave spawning & 90-second minion scaling
  private wave() {
    this.waveCount++;
    const upgrades = Math.floor(this.tick / (90 * HZ));
    const minutes = this.tick / (60 * HZ);
    const msBonus = minutes < 10 ? 0 : Math.min(100, (Math.floor((minutes - 10) / 5) + 1) * 25);
    const minionMs = 325 + msBonus;

    const isSiegeWave =
      minutes >= 25 ? true : minutes >= 15 ? this.waveCount % 2 === 0 : this.waveCount % 3 === 0;

    for (const team of [0, 1]) {
      const enemyTeam = 1 - team;
      const allEnemyInhibsDown = this.inhibitors
        .filter((i) => i.team === enemyTeam)
        .every((i) => !i.alive);

      for (const lane of [0, 1, 2]) {
        const enemyInhib = this.inhibitors.find((i) => i.team === enemyTeam && i.lane === lane);
        const laneBreached = enemyInhib ? !enemyInhib.alive : false;

        // Classic LoL formation spawning right outside the Nexus behind the Inhibitor
        const formation: [Troop, number, number][] = [
          ['melee', 1150, -70],
          ['melee', 1150, 0],
          ['melee', 1150, 70],
          ['caster', 930, -70],
          ['caster', 930, 0],
          ['caster', 930, 70],
        ];
        if (allEnemyInhibsDown) {
          formation.push(['super', 1270, -55], ['super', 1270, 55]);
        } else if (laneBreached) {
          formation.push(['super', 1270, 0]);
        } else if (isSiegeWave) {
          formation.push(['siege', 1040, 0]);
        }

        for (const [kind, along, across] of formation) {
          const spec = troops[kind];
          const p = towards(bases[team], routePoint(team, lane, 1), along);
          const exit = team === 0 ? lane : 2 - lane;
          if (exit !== 2) p.x += across;
          if (exit !== 0) p.z += across;
          const hp = spec.hp + upgrades * spec.hpUp;
          const ad = spec.ad + upgrades * spec.adUp;
          const intervalMs = Math.round(1000 / spec.as);
          const m = this.add(
            new Unit(
              this.nextId++,
              team,
              'minion',
              lane,
              p,
              hp,
              ad,
              spec.range,
              minionMs,
              Math.round(intervalMs / STEP),
              spec.radius,
            ),
          );
          m.troop = kind;
          m.armor = spec.armor + (kind === 'melee' ? Math.min(16, Math.floor(upgrades / 2)) : 0);
          m.ward = spec.mr;
          m.intervalMs = intervalMs;
          m.windupMs = Math.round(intervalMs * spec.windupPct);
          m.troopGold = Math.min(90, spec.gold + upgrades * spec.goldUp);
          m.troopXp = spec.xp;
          m.wp = 1; // March through allied inhibitor down the lane
        }
      }
    }

    const nextGap =
      this.tick < 14 * 60 * HZ ? WAVE_EARLY : this.tick < 30 * 60 * HZ ? WAVE_MID : WAVE_LATE;
    this.nextWaveTick = this.tick + nextGap;
  }

  private learnSkill(u: Unit, i: number) {
    if (!u.canLearn(i)) return false;
    const wasZero = u.ranks[i] === 0;
    u.ranks[i]++;
    // Ashe E Hawkshot starts with 1 charge upon learning rank 1
    if (u.hero === 'fee' && i === 2 && wasZero) {
      u.eCharges = 1;
      u.eRecharge = u.rechargeTicks(2);
    }
    // Olaf R Ragnarok passively grants +10/20/30 Armor & MR
    if (u.hero === 'hogan' && i === 3) u.rebuild();
    return true;
  }

  private cancelBoltonR(u: Unit) {
    if (u.hero !== 'bolton' || u.rBarrageShots <= 0) return;
    if (u.rBarrageFired === 0) u.cooldowns[3] = Math.round(u.cooldowns[3] * 0.5);
    u.rBarrageShots = 0;
    u.rBarrageUntil = 0;
  }

  private cancelBoltonQ(u: Unit, refundMana = true) {
    if (u.hero !== 'bolton' || u.qChargeAt < 0) return;
    u.qChargeAt = -1;
    if (refundMana) {
      u.mana = Math.min(u.resourceMax, u.mana + Math.round(u.skillCost(0) * 0.5));
    }
    u.cooldowns[0] = u.cooldown(0);
  }

  private command(u: Unit, c: Command) {
    if (u.bot) return;
    if (c.type === 'buy' || c.type === 'sell') {
      this.trade(u, c.index, c.type);
      return;
    }
    if (c.type === 'learn') {
      this.learnSkill(u, c.index);
      return;
    }
    if (!u.alive) return;
    if (c.type === 'useItem') {
      this.useItem(u, c.index);
      return;
    }
    if (c.type === 'smite') {
      this.smite(u, c.id);
      return;
    }
    // Releasing a movement key must still take effect while controls are disabled.
    if (c.type === 'walk' && !c.x && !c.z) {
      u.walk = pt(0, 0);
      return;
    }
    if (u.stasis > 0) return;
    // Olaf R Ragnarok can be cast while CC'd (including charmed/stunned) to cleanse all disables!
    if (c.type === 'cast' && u.hero === 'hogan' && c.index === 3) {
      this.cast(u, c.index, c);
      return;
    }
    if (u.charm > 0 || u.wBreathTicks > 0) return;
    if (c.type === 'cast') {
      this.cast(u, c.index, c);
      return;
    }
    if (u.hero === 'bolton' && u.rBarrageShots > 0) this.cancelBoltonR(u);
    if (c.type === 'walk') {
      u.stop();
      u.walk = pt(c.x, c.z);
      return;
    }
    if (c.type === 'attack') {
      const foe = this.get(c.id);
      if (!foe?.alive || foe.stasis || foe.team === u.team || !this.visible(u.team, foe)) return;
      if (this.locked(foe)) {
        this.effect('blocked', u, foe);
        return;
      }
      if (u.winding !== foe.id) u.stop();
      else {
        u.attackMove = false;
        u.path = [];
      }
      u.target = foe.id;
      return;
    }
    if (c.type === 'recall' && !u.casting && !u.stun && !u.silence && u.qChargeAt < 0) {
      u.beginRecall();
      return;
    }
    u.stop();
    if (c.type === 'move' || c.type === 'attackMove') {
      u.attackMove = c.type === 'attackMove';
      u.path = findPath(u, c, u.team);
    }
    if (c.type === 'stop') u.hold = true;
  }

  // Exact League of Legends Smite: 600 -> 900 -> 1200 True Damage vs neutral monsters + sustain heal!
  private smite(u: Unit, targetId: number) {
    if (!u.alive || u.stun > 0 || u.stasis > 0 || u.smiteCharges <= 0 || u.smiteCd > 0)
      return false;
    let target = targetId >= 0 ? this.get(targetId) : undefined;
    if (
      !target ||
      !target.alive ||
      target.kind !== 'monster' ||
      !near(u, target, SMITE_RANGE + u.radius + target.radius)
    ) {
      // Snap to lowest-HP visible monster within Smite range (500u edge-to-edge)
      let lowHp = Infinity;
      target = undefined;
      for (const v of this.units) {
        if (v.kind !== 'monster' || !v.alive) continue;
        if (!near(u, v, SMITE_RANGE + u.radius + v.radius)) continue;
        if (v.hp < lowHp) {
          lowHp = v.hp;
          target = v;
        }
      }
    }
    if (!target) return false;
    const dmg = smiteDamage(u, this.tick);
    u.smiteCharges--;
    u.smiteCd = SMITE_CD;
    if (u.smiteRecharge <= 0) u.smiteRecharge = SMITE_RECHARGE;
    const healPct = hasPassive(u.items, 'junglePet') ? 0.14 : 0.1;
    this.healUnit(u, u, Math.round(u.max * healPct));
    this.effect('smite', u, target, dmg, target, target);
    this.dealDamage(u, target, dmg, 'true', { spell: true, pure: true });
    return true;
  }

  // Average champion level across all 10 heroes (exact LoL neutral camp spawn scaling!)
  private averageChampionLevel() {
    let sum = 0;
    for (const h of this.heroes) sum += h.level;
    return Math.max(1, Math.round(sum / this.heroes.length));
  }

  private spawnMonster(
    camp: CampState,
    kind: MonsterKind,
    ox: number,
    oz: number,
    avgLvl: number,
    element: DrakeElement | '' = '',
  ) {
    const spec = monsters[kind];
    const scaleLvl = Math.max(0, avgLvl - 1);
    const hp = Math.round(spec.hp + spec.hpPerLvl * scaleLvl);
    const ad = Math.round(spec.ad + spec.adPerLvl * scaleLvl);
    const intervalMs = Math.round(1000 / spec.as);
    const p = clearTrees(pt(camp.x + ox, camp.z + oz));
    const m = this.add(
      new Unit(
        this.nextId++,
        NEUTRAL_TEAM,
        'monster',
        3,
        p,
        hp,
        ad,
        spec.range,
        spec.ms,
        Math.round(intervalMs / STEP),
        spec.radius,
      ),
    );
    m.level = avgLvl;
    m.armor = spec.armor + Math.floor(scaleLvl * 1.5);
    m.ward = spec.mr + Math.floor(scaleLvl * 1.2);
    m.intervalMs = intervalMs;
    m.windupMs = Math.round(intervalMs * 0.3);
    m.troopGold = spec.gold;
    m.troopXp = spec.xp;
    m.campId = camp.id;
    m.monsterKind = kind;
    m.monsterElement = element;
    m.homeX = p.x;
    m.homeZ = p.z;
    m.leash = camp.leash;
    m.patience = 100;
    camp.aliveIds.push(m.id);
    this.effect('spawn', m);
    return m;
  }

  private updateCamps() {
    const avgLvl = this.averageChampionLevel();
    for (const camp of this.camps) {
      // Exact LoL: Untaken Rift Herald despawns at 19:45 to make room for Baron Nashor at 20:00!
      if (camp.type === 'baron' && camp.stage === 'herald' && this.tick >= HERALD_DESPAWN_TICK) {
        for (const id of camp.aliveIds) {
          const m = this.get(id);
          if (m) m.hp = 0;
        }
        camp.aliveIds = [];
        camp.stage = 'baron';
        camp.respawnAt = Math.max(BARON_SPAWN_TICK, this.tick + 1);
      }

      if (camp.aliveIds.length > 0 || camp.respawnAt <= 0 || this.tick < camp.respawnAt) continue;

      const def = campDefs[camp.id];
      camp.spawned = true;
      camp.respawnAt = 0;
      if (camp.type === 'dragon') {
        const kind: MonsterKind = camp.stage === 'elder' ? 'elder' : 'drake';
        this.spawnMonster(camp, kind, 0, 0, avgLvl, kind === 'drake' ? camp.element : '');
      } else if (camp.type === 'baron') {
        const kind: MonsterKind = camp.stage === 'baron' ? 'baron' : 'herald';
        this.spawnMonster(camp, kind, 0, 0, avgLvl);
      } else {
        for (const [kind, ox, oz] of def.pack) {
          this.spawnMonster(camp, kind, ox, oz, avgLvl);
        }
      }
    }
  }

  private pullCamp(attacker: Unit, monster: Unit) {
    if (monster.campId < 0) return;
    const camp = this.camps[monster.campId];
    if (!camp) return;
    for (const id of camp.aliveIds) {
      const m = this.get(id);
      if (!m?.alive || m.resetting) continue;
      if (m.aggro < 0 || m.id === monster.id || this.tick >= m.angryUntil) {
        m.aggro = attacker.id;
        m.angryUntil = this.tick + 6 * HZ;
      }
    }
  }

  private spawnAlliedHerald(team: number, nearPoint: Point) {
    // Summon Allied Rift Herald in the closest lane marching toward enemy turrets!
    let bestLane = 1;
    let bestWp = 5;
    let bestD = Infinity;
    for (const lane of [0, 1, 2]) {
      for (let i = 1; i <= 9; i++) {
        const d = dist2(nearPoint, routePoint(team, lane, i));
        if (d < bestD) {
          bestD = d;
          bestLane = lane;
          bestWp = i;
        }
      }
    }
    const spec = troops.herald;
    const upgrades = Math.floor(this.tick / (90 * HZ));
    const hp = spec.hp + upgrades * spec.hpUp;
    const ad = spec.ad + upgrades * spec.adUp;
    const intervalMs = Math.round(1000 / spec.as);
    const spawnPt = clearTrees(routePoint(team, bestLane, bestWp));
    const h = this.add(
      new Unit(
        this.nextId++,
        team,
        'minion',
        bestLane,
        spawnPt,
        hp,
        ad,
        spec.range,
        340,
        Math.round(intervalMs / STEP),
        spec.radius,
      ),
    );
    h.troop = 'herald';
    h.armor = spec.armor;
    h.ward = spec.mr;
    h.intervalMs = intervalMs;
    h.windupMs = Math.round(intervalMs * spec.windupPct);
    h.troopGold = spec.gold;
    h.troopXp = 0;
    h.wp = Math.min(LANE_LAST, bestWp + 1);
    this.effect('spawn', h);
  }

  private killMonster(u: Unit, v: Unit) {
    const kind = v.monsterKind;
    if (!kind) return;
    const spec = monsters[kind];
    const camp = v.campId >= 0 ? this.camps[v.campId] : undefined;

    // 1. Gold, CS, XP & Jungle Companion bonus XP (exact LoL: +165 first large camp -> 115+165=280 exact Level 2, +75 after!)
    if (u.kind === 'hero') {
      u.cs++;
      const firstLarge = spec.large && u.jungleCamps === 0;
      if (spec.large) u.jungleCamps++;
      const xpBonus = spec.large && hasPassive(u.items, 'junglePet') ? (firstLarge ? 165 : 75) : 0;
      this.grant(u, v.troopGold, v.troopXp + xpBonus);
      this.effect('gold', u, v, v.troopGold);
    }

    // 2. Ancient Krug splits into 2 Mini Krugs on death (exact LoL!)
    if (kind === 'krugLarge' && camp) {
      const m1 = this.spawnMonster(camp, 'krugMini', v.x - camp.x - 48, v.z - camp.z + 28, v.level);
      const m2 = this.spawnMonster(camp, 'krugMini', v.x - camp.x + 48, v.z - camp.z - 28, v.level);
      if (u.kind === 'hero') {
        m1.aggro = m2.aggro = u.id;
        m1.angryUntil = m2.angryUntil = this.tick + 6 * HZ;
      }
    }

    // 3. Monster-specific buffs & Epic Objective rewards!
    if (u.kind === 'hero') {
      if (kind === 'gromp') {
        this.healUnit(u, u, Math.round(u.max * 0.1));
        if (heroes[u.hero].resource === 'mana') {
          u.mana = Math.min(u.maxMana, u.mana + Math.round(u.maxMana * 0.12));
        }
      } else if (kind === 'blue') {
        const shared = this.tick >= BARON_SPAWN_TICK;
        for (const h of this.heroes) {
          if (h.alive && h.team === u.team && (shared || h === u)) {
            h.blueBuff = BLUE_BUFF_TICKS;
          }
        }
      } else if (kind === 'red') {
        const shared = this.tick >= BARON_SPAWN_TICK;
        for (const h of this.heroes) {
          if (h.alive && h.team === u.team && (shared || h === u)) {
            h.redBuff = RED_BUFF_TICKS;
          }
        }
      } else if (kind === 'scuttle') {
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'shrine',
          fromId: u.id,
          team: u.team,
          x: v.x,
          z: v.z,
          radius: 750,
          until: this.tick + SHRINE_DURATION,
          nextTick: 0,
          damage: 0,
          slowPct: 0,
          targetId: -1,
        });
      } else if (kind === 'drake') {
        this.drakes[u.team]++;
        this.drakeCount++;
        const el = (v.monsterElement || 'infernal') as DrakeElement;
        const gotSoul = this.drakes[u.team] >= 4 && this.soulTeam === -1;
        if (gotSoul) this.soulTeam = u.team;
        for (const h of this.heroes) {
          if (h.team !== u.team) continue;
          if (el === 'infernal') h.teamInfernal++;
          else if (el === 'mountain') h.teamMountain++;
          else if (el === 'ocean') h.teamOcean++;
          else if (el === 'cloud') h.teamCloud++;
          if (gotSoul) h.teamSoul = true;
          h.rebuild();
        }
        this.effect('objective', u, v, gotSoul ? 2 : 1);
      } else if (kind === 'elder') {
        for (const h of this.heroes) {
          if (h.team !== u.team) continue;
          this.grant(h, 250, 0);
          if (h.alive) h.elderBuff = ELDER_BUFF_TICKS;
        }
        this.effect('objective', u, v, 3);
      } else if (kind === 'herald') {
        this.spawnAlliedHerald(u.team, v);
        this.effect('objective', u, v, 4);
      } else if (kind === 'baron') {
        this.barons[u.team]++;
        for (const h of this.heroes) {
          if (h.team !== u.team) continue;
          this.grant(h, 300, h.alive ? 400 : 0);
          if (h.alive) {
            h.baronBuff = BARON_BUFF_TICKS;
            h.rebuild();
          }
        }
        this.effect('objective', u, v, 5);
      }
    }

    // 4. Camp clear & respawn timer (respawn starts ONLY once entire camp pack is dead — exact LoL!)
    if (camp) {
      camp.aliveIds = camp.aliveIds.filter((id) => id !== v.id);
      if (camp.aliveIds.length === 0) {
        const def = campDefs[camp.id];
        if (camp.type === 'dragon') {
          if (this.soulTeam !== -1) {
            camp.stage = 'elder';
            camp.respawnAt = this.tick + ELDER_RESPAWN;
          } else {
            camp.stage = 'drake';
            camp.element = DRAKE_CYCLE[this.drakeCount % DRAKE_CYCLE.length];
            camp.respawnAt = this.tick + DRAGON_RESPAWN;
          }
        } else if (camp.type === 'baron') {
          if (camp.stage === 'herald') {
            camp.stage = 'baron';
            camp.respawnAt = Math.max(BARON_SPAWN_TICK, this.tick + 60 * HZ);
          } else {
            camp.respawnAt = this.tick + BARON_RESPAWN;
          }
        } else {
          camp.respawnAt = this.tick + def.respawn;
        }
      }
    }
  }

  private stepMonster(u: Unit) {
    const kind = u.monsterKind;
    if (!kind) return;
    const spec = monsters[kind];
    const home = pt(u.homeX, u.homeZ);

    // 1. Scuttle Crab: peaceful river patrol; flees away from attackers when struck!
    if (spec.passive) {
      const attacker = this.tick - u.lastHit < 4 * HZ ? this.get(u.aggro) : undefined;
      if (attacker?.alive) {
        const away = towards(u, pt(2 * u.x - attacker.x, 2 * u.z - attacker.z), 300, true);
        if (near(away, home, u.leash)) this.move(u, away);
        else this.move(u, home);
      } else {
        // Gentle deterministic patrol along river diagonal
        const phase = Math.floor(this.tick / (7 * HZ)) % 2 ? 1 : -1;
        const patrol = pt(u.homeX + phase * 380, u.homeZ + phase * 380);
        if (!near(u, patrol, 50)) this.move(u, patrol);
      }
      return;
    }

    // 2. Soft Reset: run home regenerating 15% max HP/sec!
    if (u.resetting) {
      if (this.tick % 5 === 0) u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * 0.0375));
      if (!near(u, home, 30)) this.move(u, home);
      else if (u.hp >= u.max) {
        u.resetting = false;
        u.patience = 100;
        u.aggro = -1;
      }
      return;
    }

    // 3. Find valid combat target (aggro hero inside leash)
    let foe = u.aggro >= 0 ? this.get(u.aggro) : undefined;
    if (!foe?.alive || foe.stasis > 0 || foe.invis || !near(foe, home, u.leash + 260)) {
      foe = undefined;
      // Check if another nearby hero damaged us recently
      for (const h of this.heroes) {
        if (!h.alive || h.stasis > 0 || h.invis) continue;
        if (this.tick - u.damageLog[h.id] < 5 * HZ && near(h, home, u.leash + 180)) {
          foe = h;
          u.aggro = h.id;
          break;
        }
      }
    }

    if (!foe) {
      if (!near(u, home, 40) || u.hp < u.max) {
        u.resetting = true;
      }
      return;
    }

    // 4. Patience & Leash management (drains -10/sec when pulled outside leash!)
    const outOfLeash = !near(u, home, u.leash) || !near(foe, home, u.leash + 140);
    if (outOfLeash) {
      if (this.tick % 2 === 0) u.patience = Math.max(0, u.patience - 1);
      if (u.patience <= 0) {
        u.resetting = true;
        u.aggro = -1;
        return;
      }
    } else if (u.patience < 100 && this.tick % 2 === 0) {
      u.patience = Math.min(100, u.patience + 1);
    }

    // 5. Attack or chase within leash!
    u.target = foe.id;
    if (near(u, foe, u.range + u.radius + foe.radius)) {
      this.strike(u, foe);
    } else if (u.speed > 0) {
      this.move(u, foe);
    }
  }

  trade(u: Unit, i: number, type: 'buy' | 'sell') {
    if (!u.canShop || !validCommand({ type, index: i })) return false;
    // Ornn Living Forge: outside base while alive, only forge non-consumables (cannot sell)
    if (u.alive && !u.inBase) {
      if (type === 'sell' || gear[i].tier === 'consumable') return false;
    }
    if (type === 'buy') {
      const choice = purchase(u.items, i);
      if (choice.blocked || u.gold < choice.cost) return false;
      u.goldTenths -= choice.cost * 10;
      // Recipes compact the bag. Keep each active timer with its original item.
      u.itemCds = u.itemCds.map((_, slot) => u.itemCds[choice.keptSlots[slot]] ?? 0);
      u.items = choice.items;
      // Grant initial support charges when buying World Atlas
      if (
        gear[i].passive === 'worldAtlas' &&
        u.supportCharges === 0 &&
        u.supportChargeTimer === 0
      ) {
        u.supportCharges = 1;
        u.supportChargeTimer = 20 * HZ;
      }
      this.effect('buy', u, u, i);
    } else {
      if (i >= u.items.length) return false;
      const [id] = u.items.splice(i, 1);
      u.itemCds.splice(i, 1);
      u.itemCds.push(0);
      u.goldTenths += refund(id) * 10;
      this.effect('sell', u, u, id);
    }
    u.rebuild();
    return true;
  }

  private useItem(u: Unit, slot: number) {
    if (!u.alive || u.stasis > 0 || slot < 0 || slot >= u.items.length) return false;
    const item = gear[u.items[slot]];
    if (!item.active || u.itemCds[slot] > 0) return false;

    if (item.active === 'potion') {
      if (u.hp >= u.max && u.potionTicks > 0) return false;
      u.items.splice(slot, 1);
      u.itemCds.splice(slot, 1);
      u.itemCds.push(0);
      u.potionTicks += 15 * HZ; // 120 HP over 15s (8 HP/s)
      u.rebuild();
      this.effect('heal', u, u, 0);
      return true;
    }

    if (u.stun > 0 || u.charm > 0 || u.wBreathTicks > 0) return false;
    if (item.active === 'zhonyas') {
      u.itemCds[slot] = (item.activeCd ?? 120) * HZ;
      this.interrupt(u);
      u.wBreathTicks = 0;
      u.eSpinTicks = 0;
      u.eSpinHits = {};
      u.stasis = Math.round(2.5 * HZ);
      this.effect('stasis', u, u, u.stasis);
      return true;
    }
    if (item.active === 'stridebreaker') {
      u.itemCds[slot] = (item.activeCd ?? 15) * HZ;
      const dmg = Math.round(u.power * 0.8);
      for (const v of this.units) {
        if (!v.alive || v.team === u.team || v.structure || !near(u, v, 450 + v.radius)) continue;
        this.dealDamage(u, v, dmg, 'physical', { spell: true });
        this.applyCC(v, 'slow', 3 * HZ, 35);
      }
      this.effect('spin', u, u, 450);
      return true;
    }
    return false;
  }

  private pickTargetChampion(
    u: Unit,
    point: Point,
    range: number,
    allowSelf = false,
    opts: { allyOnly?: boolean; allyCastable?: boolean; anyEnemy?: boolean; turrets?: boolean } = {},
  ): Unit | undefined {
    let best: Unit | undefined;
    let bestDist = Infinity;
    if (allowSelf && !opts.allyOnly && !opts.allyCastable && near(u, point, 190)) return u;
    const pool = opts.anyEnemy || opts.turrets ? this.units : this.heroes;
    const valid = (v: Unit) => {
      if (!v.alive || v.stasis) return false;
      if (opts.allyOnly) return v.kind === 'hero' && v.team === u.team;
      if (opts.allyCastable)
        return v.kind === 'hero' && (v.team === u.team || this.visible(u.team, v));
      if (v.team === u.team || !this.visible(u.team, v)) return false;
      if (v.structure) return !!opts.turrets && v.kind === 'tower' && !this.locked(v);
      return opts.anyEnemy ? true : v.kind === 'hero';
    };
    const inRange = (v: Unit) => near(u, v, range + u.radius + v.radius);
    for (const v of pool) {
      if (!valid(v) || !inRange(v)) continue;
      const d = dist2(point, v);
      // Slightly prefer champions over minions/turrets when near cursor
      const score = d + (v.kind === 'hero' ? 0 : 90 * 90);
      if (d <= 420 * 420 && score < bestDist) {
        bestDist = score;
        best = v;
      }
    }
    if (!best) {
      for (const v of pool) {
        if (!valid(v) || !inRange(v)) continue;
        const d = dist2(point, v) + (v.kind === 'hero' ? 0 : 180 * 180);
        if (d < bestDist) {
          bestDist = d;
          best = v;
        }
      }
    }
    if (!best && allowSelf) return u;
    return best;
  }

  private triggerSpellblade(u: Unit) {
    if (u.spellbladeCd === 0 && hasPassive(u.items, 'spellblade')) {
      u.spellbladeUntil = this.tick + 10 * HZ;
    }
  }

  private cast(u: Unit, i: number, point: Point) {
    if (!u.canCast(i, this.tick)) return;
    if (u.casting) {
      u.queued = { index: i, ...pos(point) };
      return;
    }

    const h = heroes[u.hero];
    const s = h.skills[i];

    // Check active recasts BEFORE paying resource/cooldown!
    if (u.isRecastReady(i, this.tick)) {
      this.handleRecast(u, i, point);
      return;
    }

    const a = pos(u);
    let targetId = -1;
    let b = pos(u);
    const effRange =
      u.hero === 'connie' && (i === 2 || i === 3) ? u.effectiveRange : s.range;
    if (s.shape === 'target') {
      const target = this.pickTargetChampion(u, point, effRange, s.selfCastable, {
        allyOnly: s.allyOnly,
        allyCastable: s.allyCastable,
        anyEnemy: (u.hero === 'connie' && (i === 2 || i === 3)) || (u.hero === 'hogan' && i === 2),
        turrets: s.turretTargetable,
      });
      if (!target) return;
      targetId = target.id;
      b = pos(target);
    } else if (s.shape !== 'self') {
      if (s.shape === 'line' && near(a, point, 2)) return;
      // Ashe E (Hawkshot) & Olaf Q (Undertow) land at the cursor position (clamped to min/max range in resolve)
      if ((u.hero === 'fee' && i === 2) || (u.hero === 'hogan' && i === 0)) {
        b = pos(point);
      } else {
        b = towards(
          u,
          point,
          effRange >= 9000 ? 22000 : effRange,
          s.shape === 'line' || s.shape === 'cone',
        );
      }
    }

    let echo = false;
    if (!u.ranks[i]) this.learnSkill(u, i);
    if (s.maxCharges) {
      u.eCharges = Math.max(0, u.eCharges - 1);
      if (u.eRecharge <= 0) u.eRecharge = u.rechargeTicks(i);
    }
    // Bolton Q1 (Arcanopulse) starts charging and puts Q on cooldown only when fired/cancelled!
    if (u.hero === 'bolton' && i === 0) {
      if (h.resource !== 'none') u.mana = Math.max(0, u.mana - u.skillCost(i));
      this.triggerSpellblade(u);
      u.qChargeAt = this.tick;
      u.cancelAttack();
      u.hold = false;
      u.recall = 0;
      if (!near(a, b, 0)) {
        u.dx = b.x - a.x;
        u.dz = b.z - a.z;
      }
      this.effect('cast', u, u, 0, a, b).primaryCast = true;
      return;
    }

    // Bolton R1 (Rite of the Arcane) enters anchored artillery stance for 10s with 4/5/6 shots!
    if (u.hero === 'bolton' && i === 3) {
      const rank = Math.max(1, u.ranks[3]);
      u.cooldowns[3] = u.cooldown(3);
      if (h.resource !== 'none') u.mana = Math.max(0, u.mana - u.skillCost(3));
      this.triggerSpellblade(u);
      u.stop();
      u.rBarrageShots = [4, 5, 6][rank - 1];
      u.rBarrageUntil = this.tick + 10 * HZ;
      u.rBarrageNext = this.tick + Math.round(0.5 * HZ);
      u.rBarrageHits = 0;
      u.rBarrageFired = 0;
      if (!near(a, b, 0)) {
        u.dx = b.x - a.x;
        u.dz = b.z - a.z;
      }
      this.effect('cast', u, u, 3, a, b).primaryCast = true;
      return;
    }

    u.cooldowns[i] = u.cooldown(i);
    if (h.resource !== 'none') u.mana = Math.max(0, u.mana - u.skillCost(i));
    this.triggerSpellblade(u);

    // Akali reveals briefly when casting offensive spells in Twilight Shroud
    if (i !== 1) this.revealAttacker(u);

    // Seraphine Passive — Stage Presence (Echo & Harmony Notes)
    if (u.hero === 'azura') {
      const alliesNear = this.heroes.filter(
        (ally) => ally.alive && ally.team === u.team && near(u, ally, 800),
      ).length;
      u.notes = Math.min(20, u.notes + alliesNear);
      u.notesUntil = this.tick + 6 * HZ;
      if (i < 3) {
        u.echoCount++;
        if (u.echoCount >= 3) {
          u.echoCount = 0;
          echo = true;
        }
      }
    }
    if (!s.movableCast) u.cancelAttack();
    u.hold = false;
    u.recall = 0;
    if (!near(a, b, 0)) {
      u.dx = b.x - a.x;
      u.dz = b.z - a.z;
    }

    // Exact LoL dynamic AS-scaled cast times for Tristana E (windupMs) and Olaf E
    const castMs =
      u.hero === 'connie' && i === 2
        ? u.windupMs
        : u.hero === 'hogan' && i === 2
          ? Math.max(150, Math.round(250 - u.bonusAsPct * 0.4))
          : s.castMs;
    const cast: Cast = { index: i, a, b, targetId, castMs, echo };
    if (castMs <= 0) {
      this.resolve(u, cast);
      return;
    }
    const windupTicks = Math.max(1, Math.round(castMs / STEP));
    u.casting = cast;
    this.animate(u, windupTicks, 5);
  }

  private revealAttacker(u: Unit) {
    if (u.hero !== 'masamune' || u.shroudUntil <= this.tick) return;
    u.revealUntil = Math.max(u.revealUntil, this.tick + HZ);
    u.invis = false;
  }

  private startDash(
    u: Unit,
    kind: Dash['kind'],
    rank: number,
    dest: Point,
    speed: number,
    targetId = -1,
  ) {
    // A new dash takes over from the current position. Two simultaneous
    // dashes in opposite directions can otherwise cancel out indefinitely.
    this.dashes = this.dashes.filter((d) => d.unitId !== u.id);
    u.stop();
    if (kind === 'akaliE2' || kind === 'akaliR2') this.revealAttacker(u);
    this.dashes.push({
      unitId: u.id,
      kind,
      rank,
      a: pos(u),
      b: pos(dest),
      targetId,
      speed,
      hit: new Set(),
    });
  }

  private handleRecast(u: Unit, i: number, point: Point) {
    const rank = Math.max(1, u.ranks[i]);
    if (u.hero === 'lancelot' && i === 2 && u.eSpinTicks > 0) {
      u.eSpinTicks = 0;
      u.eSpinHits = {};
      return;
    }
    if (u.hero === 'efrigid' && i === 2 && u.clawId >= 0) {
      const claw = this.missiles.find((m) => m.id === u.clawId);
      if (claw) {
        const dest = clearTrees(pos(claw.head), u.team);
        u.x = dest.x;
        u.z = dest.z;
        u.stop();
        this.missiles = this.missiles.filter((m) => m.id !== claw.id);
        this.effect('cast', u, u, 2, pos(u), dest);
      }
      u.clawId = -1;
      return;
    }
    if (u.hero === 'masamune' && i === 2 && u.markUntil > this.tick && u.markTarget >= 0) {
      const target = this.get(u.markTarget);
      u.markUntil = 0;
      u.markTarget = -1;
      if (!target?.alive) return;
      this.startDash(u, 'akaliE2', rank, target, 1500, target.id);
      this.effect('cast', u, target, 2, pos(u), pos(target));
      return;
    }
    if (u.hero === 'masamune' && i === 3 && u.r2Until > this.tick && this.tick >= u.r2ReadyAt) {
      u.r2Until = 0;
      const dest = clearTrees(towards(u, point, MASAMUNE_R2_RANGE, true), u.team);
      this.startDash(u, 'akaliR2', rank, dest, 3000);
      this.effect('cast', u, u, 3, pos(u), dest);
      return;
    }
    if (u.hero === 'leif' && i === 3 && u.ramId >= 0 && !u.ramRedirected) {
      u.ramRedirected = true;
      const dest = clearTrees(towards(u, point, 350, true), u.team);
      this.startDash(u, 'ornnR2', rank, dest, 1050);
      this.effect('cast', u, u, 3, pos(u), dest);
      return;
    }
    if (u.hero === 'bolton' && i === 0 && u.qChargeAt >= 0) {
      const range = u.boltonQRange(this.tick);
      u.qChargeAt = -1;
      u.cooldowns[0] = u.cooldown(0);
      const a = pos(u);
      const targetPt = near(a, point, 2)
        ? u.dx || u.dz
          ? pt(a.x + u.dx, a.z + u.dz)
          : pt(a.x + 100, a.z)
        : point;
      const b = towards(a, targetPt, range, true);
      u.dx = b.x - a.x;
      u.dz = b.z - a.z;
      u.cancelAttack();
      const castMs = heroes.bolton.skills[0].castMs; // Exact 528ms firing windup!
      u.casting = { index: 0, a, b, targetId: -1, castMs, recast: true, range };
      this.animate(u, Math.max(1, Math.round(castMs / STEP)), 5);
      return;
    }
    if (
      u.hero === 'bolton' &&
      i === 3 &&
      u.rBarrageShots > 0 &&
      u.rBarrageUntil > this.tick &&
      this.tick >= u.rBarrageNext
    ) {
      u.rBarrageShots--;
      u.rBarrageFired++;
      u.rBarrageNext = this.tick + Math.round(0.5 * HZ);
      const dest = towards(u, point, 5000);
      u.dx = dest.x - u.x;
      u.dz = dest.z - u.z;
      this.zones.push({
        id: this.nextEntityId++,
        kind: 'arcaneBarrage',
        fromId: u.id,
        team: u.team,
        x: dest.x,
        z: dest.z,
        radius: 200,
        until: this.tick + Math.round(0.627 * HZ), // Exact LoL 0.627s barrage delay!
        nextTick: 0,
        damage: Math.round([180, 230, 280][rank - 1] + u.ap * 0.4),
        slowPct: 0,
        targetId: -1,
        rank,
      });
      this.zones.push({
        id: this.nextEntityId++,
        kind: 'vision',
        fromId: u.id,
        team: u.team,
        x: dest.x,
        z: dest.z,
        radius: 500,
        until: this.tick + 2 * HZ,
        nextTick: 0,
        damage: 0,
        slowPct: 0,
        targetId: -1,
      });
      this.effect('cast', u, u, 3, pos(u), dest).primaryCast = false;
      if (u.rBarrageShots <= 0) u.rBarrageUntil = 0;
    }
  }

  private advanceCast(u: Unit, c: Cast) {
    if (this.tick < u.releaseAt) return;
    u.casting = undefined;
    this.resolve(u, c);
    // Echo is a second release of the completed spell. It must not claim the
    // casting slot or reset the windup of a newly queued spell.
    if (c.echo) this.echoes.push({ at: this.tick + Math.round(0.35 * HZ), unitId: u.id, cast: c });
    const next = u.queued;
    u.queued = undefined;
    if (next) this.cast(u, next.index, next);
  }

  private resolve(u: Unit, c: Cast, isEcho = false) {
    const { index, a, b, targetId } = c;
    const rank = Math.max(1, u.ranks[index]);
    const r = rank - 1;
    // Validate after the windup so a canceled spell never signals an impact.
    const target = targetId < 0 ? undefined : this.get(targetId);
    if (
      targetId >= 0 &&
      (!target?.alive || target.stasis || (u.hero === 'lancelot' && !this.visible(u.team, target)))
    ) {
      if (u.hero === 'lancelot') u.cooldowns[3] = 5 * HZ;
      return;
    }
    this.effect('cast', u, u, index, a, target ?? b).primaryCast = !isEcho && !c.recast;

    // ================= FEE (ASHE) =================
    if (u.hero === 'fee') {
      if (index === 0) {
        // Q: Ranger's Focus — consumes 4 Focus, AA reset, +25..55% AS & 5-arrow flurry for 6s
        u.focusStacks = 0;
        u.qActive = 6 * HZ;
        u.asBuff = Math.max(u.asBuff, 6 * HZ);
        u.asBuffPct = [25, 32.5, 40, 47.5, 55][r];
        u.attackMs = 0;
        u.rebuild();
        return;
      }
      if (index === 1) {
        // W: Volley — 7..11 arrows in a 42° cone
        const count = [7, 8, 9, 10, 11][r];
        const baseAngle = Math.atan2(b.z - a.z, b.x - a.x);
        const spread = 0.76; // ~43.5 degrees
        const groupId = this.nextEntityId++;
        this.volleyHits.set(groupId, new Set());
        for (let k = 0; k < count; k++) {
          const frac = count === 1 ? 0 : k / (count - 1) - 0.5;
          const ang = baseAngle + frac * spread;
          const dest = pt(
            Math.round(a.x + Math.cos(ang) * 1200),
            Math.round(a.z + Math.sin(ang) * 1200),
          );
          this.missiles.push({
            id: this.nextEntityId++,
            fromId: u.id,
            team: u.team,
            skillIndex: 1,
            rank,
            kind: 'volley',
            a: pos(a),
            b: dest,
            head: pos(a),
            speed: 2000,
            radius: 30,
            traveled: 0,
            maxRange: 1200,
            hit: new Set(),
            groupId,
          });
        }
        return;
      }
      if (index === 2) {
        // E: Hawkshot — global vision falcon
        const dest = pt(b.x, b.z);
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'hawk',
          a: pos(a),
          b: dest,
          head: pos(a),
          speed: 1400,
          radius: 1000,
          traveled: 0,
          maxRange: length(dest.x - a.x, dest.z - a.z),
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 3) {
        // R: Enchanted Crystal Arrow — global stun missile spanning full Summoner's Rift
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 3,
          rank,
          kind: 'crystalArrow',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1600,
          radius: 130,
          traveled: 0,
          maxRange: 22000,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
    }

    // ================= LANCELOT (GAREN) =================
    if (u.hero === 'lancelot') {
      if (index === 0) {
        // Q: Decisive Strike — cleanses slows, +35% MS, AA reset, next AA bonus dmg + 1.5s Silence
        u.clearSlows();
        const msDur = Math.round([1.0, 1.65, 2.3, 2.95, 3.6][r] * HZ);
        u.msBuff = Math.max(u.msBuff, msDur);
        u.msBuffPct = Math.max(u.msBuffPct, 35);
        u.qEmpower = Math.round(4.5 * HZ);
        u.attackMs = 0;
        return;
      }
      if (index === 1) {
        // W: Courage — 30% DR for 4s, 60% Tenacity + Shield for 0.75s
        u.drUntil = this.tick + 4 * HZ;
        u.tenacityBuff = Math.round(0.75 * HZ);
        u.tenacityBuffPct = 60;
        const shieldAmt = Math.round([65, 85, 105, 125, 145][r] + u.stats.hp * 0.18);
        this.shieldUnit(u, u, shieldAmt, Math.round(0.75 * HZ));
        u.rebuild();
        return;
      }
      if (index === 2) {
        // E: Judgment — 7 + floor(bonusAS/25) spins over 3s
        u.eSpinTicks = 3 * HZ;
        u.eSpinCount = 7 + Math.floor(Math.max(0, u.bonusAsPct) / 25);
        u.eSpinHits = {};
        return;
      }
      if (index === 3 && target) {
        // R: Demacian Justice — True Damage execute
        const missing = Math.max(0, target.max - target.hp);
        const dmg = Math.round([150, 300, 450][r] + missing * [0.25, 0.3, 0.35][r]);
        this.dealDamage(u, target, dmg, 'true', { spell: true, ult: true });
        return;
      }
    }

    // ================= AZURA (SERAPHINE) =================
    if (u.hero === 'azura') {
      if (index === 0) {
        // Q: High Note — lobbed AoE missile
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 0,
          rank,
          kind: 'highNote',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1300,
          radius: 350,
          traveled: 0,
          maxRange: length(b.x - a.x, b.z - a.z),
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 1) {
        // W: Surround Sound — AoE Shield + MS; if already shielded, schedules missing-HP AoE heal
        const alreadyShielded = u.totalShield > 0;
        const shieldBase = [60, 80, 100, 120, 140][r] + u.ap * 0.2;
        const dur = Math.round(2.5 * HZ);
        for (const ally of this.heroes) {
          if (!ally.alive || ally.team !== u.team || !near(u, ally, 800)) continue;
          this.shieldUnit(u, ally, Math.round(shieldBase), dur);
          const msPct = ally === u ? 20 + Math.floor(u.ap / 50) : 8 + Math.floor(u.ap / 125);
          ally.msBuff = Math.max(ally.msBuff, dur);
          ally.msBuffPct = Math.max(ally.msBuffPct, msPct);
        }
        if (alreadyShielded) {
          u.wHealTimer = dur;
          u.wHealPct = [0.03, 0.035, 0.04, 0.045, 0.05][r];
        }
        return;
      }
      if (index === 2) {
        // E: Beat Drop — piercing line CC upgrade wave
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'beatDrop',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1200,
          radius: 70,
          traveled: 0,
          maxRange: 1300,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 3) {
        // R: Encore — extending Charm wave
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 3,
          rank,
          kind: 'encore',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1600,
          radius: 160,
          traveled: 0,
          maxRange: 1200,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
    }

    // ================= MASAMUNE (AKALI) =================
    if (u.hero === 'masamune') {
      if (index === 0) {
        // Q: Five Point Strike — 500-unit cone magic dmg + 50% slow at outer edge
        const baseAngle = Math.atan2(b.z - a.z, b.x - a.x);
        const dmg = Math.round([45, 70, 95, 120, 145][r] + u.power * 0.65 + u.ap * 0.6);
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure) continue;
          const dist = Math.sqrt(dist2(a, v));
          if (dist > 500 + v.radius) continue;
          const ang = Math.atan2(v.z - a.z, v.x - a.x);
          const diff = Math.abs(Math.atan2(Math.sin(ang - baseAngle), Math.cos(ang - baseAngle)));
          if (diff > 0.56) continue;
          this.dealDamage(u, v, dmg, 'magic', { spell: true });
          if (dist >= 360) this.applyCC(v, 'slow', Math.round(0.5 * HZ), 50);
          if (v.kind === 'hero') this.spawnAssassinRing(u, v);
        }
        return;
      }
      if (index === 1) {
        // W: Twilight Shroud — restores 100 Energy, +100 max Energy, 5..7s smoke invisibility + MS
        const dur = Math.round([5, 5.5, 6, 6.5, 7][r] * HZ);
        u.shroudUntil = this.tick + dur;
        u.mana = Math.min(u.resourceMax, u.mana + 100);
        u.msBuff = Math.max(u.msBuff, 2 * HZ);
        u.msBuffPct = Math.max(u.msBuffPct, [30, 35, 40, 45, 50][r]);
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'shroud',
          fromId: u.id,
          team: u.team,
          x: u.x,
          z: u.z,
          radius: 325,
          until: this.tick + dur,
          nextTick: 0,
          damage: 0,
          slowPct: 0,
          targetId: -1,
        });
        return;
      }
      if (index === 2) {
        // E1: Shuriken Flip — flip backward 250 units & fire shuriken forward
        const back = clearTrees(
          towards(a, pt(a.x - (b.x - a.x), a.z - (b.z - a.z)), 250, true),
          u.team,
        );
        this.startDash(u, 'akaliE1', rank, back, 1100);
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'shuriken',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1800,
          radius: 60,
          traveled: 0,
          maxRange: 825,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 3 && target) {
        // R1: Perfect Execution — dash through target enemy champion, unlock R2 after 2.5s
        const dest = clearTrees(
          towards(a, target, length(target.x - a.x, target.z - a.z) + 180, true),
          u.team,
        );
        u.r2ReadyAt = this.tick + Math.round(2.5 * HZ);
        u.r2Until = this.tick + 10 * HZ;
        this.startDash(u, 'akaliR1', rank, dest, 1500, target.id);
        return;
      }
    }

    // ================= EFRIGID (LISSANDRA) =================
    if (u.hero === 'efrigid') {
      if (index === 0) {
        // Q: Ice Shard — shatters behind first target hit
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 0,
          rank,
          kind: 'iceShard',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 2200,
          radius: 75,
          traveled: 0,
          maxRange: 725,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 1) {
        // W: Ring of Frost — instant 450-radius AoE magic dmg + Root 1.25..1.65s
        const dmg = Math.round([70, 105, 140, 175, 210][r] + u.ap * 0.7);
        const rootTicks = Math.round([1.25, 1.35, 1.45, 1.55, 1.65][r] * HZ);
        for (const v of this.units) {
          if (!v.alive || v.team === u.team || v.structure || !near(u, v, 450 + v.radius)) continue;
          this.dealDamage(u, v, dmg, 'magic', { spell: true });
          this.applyCC(v, 'root', rootTicks);
        }
        return;
      }
      if (index === 2) {
        // E1: Glacial Path — slow piercing claw, recast blinks Efrigid to claw
        const mId = this.nextEntityId++;
        u.clawId = mId;
        this.missiles.push({
          id: mId,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'glacialClaw',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 850,
          radius: 125,
          traveled: 0,
          maxRange: 1050,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 3 && target) {
        // R: Frozen Tomb — enemy Stun 1.5s OR self Stasis 2.5s + missing-HP Heal; both erupt blizzard!
        const center = pos(target);
        if (target === u) {
          this.interrupt(u);
          u.stasis = Math.round(2.5 * HZ);
          const missingPct = Math.min(1, (u.max - u.hp) / Math.max(1, u.max));
          const healAmt = Math.round(([100, 150, 200][r] + u.ap * 0.55) * (1 + missingPct));
          this.healUnit(u, u, healAmt);
          this.effect('stasis', u, u, u.stasis);
        } else {
          this.applyCC(target, 'stun', Math.round(1.5 * HZ));
        }
        const dmg = Math.round([150, 250, 350][r] + u.ap * 0.75);
        const slowPct = [30, 45, 75][r];
        for (const v of this.units) {
          if (!v.alive || v.team === u.team || v.structure || !near(center, v, 550 + v.radius))
            continue;
          this.dealDamage(u, v, dmg, 'magic', { spell: true, ult: true });
          this.applyCC(v, 'slow', 3 * HZ, slowPct);
        }
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'tombBlizzard',
          fromId: u.id,
          team: u.team,
          x: center.x,
          z: center.z,
          radius: 550,
          until: this.tick + 3 * HZ,
          nextTick: 0,
          damage: 0,
          slowPct,
          targetId: -1,
        });
        return;
      }
    }

    // ================= CONNIE (TRISTANA) =================
    if (u.hero === 'connie') {
      if (index === 0) {
        // Q: Rapid Fire — +60..120% Attack Speed for 7s
        u.asBuff = Math.max(u.asBuff, 7 * HZ);
        u.asBuffPct = [60, 75, 90, 105, 120][r];
        u.rebuild();
        return;
      }
      if (index === 1) {
        // W: Rocket Jump — 900-range leap at 1100 u/s; landing deals magic dmg + 60% slow
        const dest = clearTrees(towards(a, b, 900), u.team);
        this.startDash(u, 'tristanaW', rank, dest, 1100);
        return;
      }
      if (index === 2 && target) {
        // E: Explosive Charge — attach 4s stacking bomb to enemy unit or turret
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'explosiveCharge',
          a: pos(a),
          b: pos(target),
          head: pos(a),
          speed: 2400,
          radius: 40,
          traveled: 0,
          maxRange: 1400,
          hit: new Set(),
          groupId: 0,
          targetId: target.id,
        });
        return;
      }
      if (index === 3 && target) {
        // R: Buster Shot — heavy knockback boulder blast
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 3,
          rank,
          kind: 'busterShot',
          a: pos(a),
          b: pos(target),
          head: pos(a),
          speed: 2000,
          radius: 70,
          traveled: 0,
          maxRange: 1400,
          hit: new Set(),
          groupId: 0,
          targetId: target.id,
        });
        return;
      }
    }

    // ================= LEIF (ORNN) =================
    if (u.hero === 'leif') {
      if (index === 0) {
        // Q: Volcanic Rupture — magma fissure line + delayed magma pillar
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 0,
          rank,
          kind: 'volcanicFissure',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1800,
          radius: 65,
          traveled: 0,
          maxRange: 800,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 1) {
        // W: Bellows Breath — 0.75s (15 ticks) Unstoppable march breathing 5 ticks of % max HP flame + Brittle
        const dx = b.x - a.x,
          dz = b.z - a.z;
        u.stop();
        u.wBreathTicks = 15;
        u.wBreathDx = dx || dz ? dx : u.dx || u.dz ? u.dx : 100;
        u.wBreathDz = dx || dz ? dz : u.dx || u.dz ? u.dz : 0;
        u.unstoppable = Math.max(u.unstoppable, 15);
        return;
      }
      if (index === 2) {
        // E: Searing Charge — 650u charge at 1600 u/s; terrain/structure/pillar collision -> 360u knockup!
        const dest = towards(a, b, 650, true);
        this.startDash(u, 'ornnE', rank, dest, 1600);
        return;
      }
      if (index === 3) {
        // R1: Call of the Forge God — elemental magma ram stampedes from 2550u away back toward Leif!
        const start = towards(a, b, 2550, true);
        const mId = this.nextEntityId++;
        u.ramId = mId;
        u.ramRedirected = false;
        this.missiles.push({
          id: mId,
          fromId: u.id,
          team: u.team,
          skillIndex: 3,
          rank,
          kind: 'forgeRamIn',
          a: start,
          b: pos(a),
          head: pos(start),
          speed: 550,
          radius: 170,
          traveled: 0,
          maxRange: 3000,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
    }

    // ================= YAN (ZILEAN) =================
    if (u.hero === 'yan') {
      if (index === 0) {
        // Q: Time Bomb — lobs bomb to point; sticks to closest unit & explodes after 3s (double bomb = instant stun!)
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 0,
          rank,
          kind: 'timeBomb',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 2000,
          radius: 120,
          traveled: 0,
          maxRange: Math.max(10, length(b.x - a.x, b.z - a.z)),
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 1) {
        // W: Rewind — instantly reduce Q and E remaining cooldowns by 10 seconds!
        u.cooldowns[0] = Math.max(0, u.cooldowns[0] - 10 * HZ);
        u.cooldowns[2] = Math.max(0, u.cooldowns[2] - 10 * HZ);
        return;
      }
      if (index === 2 && target) {
        // E: Time Warp — 40%..99% MS haste on ally/self OR slow on enemy for 2.5s
        const pct = [40, 55, 70, 85, 99][r];
        const dur = Math.round(2.5 * HZ);
        if (target.team === u.team) {
          target.msBuff = Math.max(target.msBuff, dur);
          target.msBuffPct = Math.max(target.msBuffPct, pct);
          if (target !== u) {
            target.aidLog[u.id] = this.tick;
            this.triggerSupportBuffs(u, target, 0, 0, false);
          }
        } else {
          this.applyCC(target, 'slow', dur, pct);
        }
        return;
      }
      if (index === 3 && target && target.team === u.team) {
        // R: Chronoshift — 5s death-defying hourglass rune (2s stasis + revive heal!)
        target.chronoUntil = this.tick + 5 * HZ;
        target.chronoFrom = u.id;
        target.chronoRank = rank;
        if (target !== u) target.aidLog[u.id] = this.tick;
        return;
      }
    }

    // ================= HOGAN (OLAF) =================
    if (u.hero === 'hogan') {
      if (index === 0) {
        // Q: Undertow — throw piercing axe 425..1000u, slow + 20% armor shred, drops pickup axe for 8s
        u.qThrowTick = this.tick;
        const dist = Math.max(425, Math.min(1000, length(b.x - a.x, b.z - a.z)));
        const dest = towards(a, b, dist, true);
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 0,
          rank,
          kind: 'undertowAxe',
          a: pos(a),
          b: dest,
          head: pos(a),
          speed: 1600,
          radius: 90,
          traveled: 0,
          maxRange: dist,
          hit: new Set(),
          groupId: 0,
        });
        return;
      }
      if (index === 1) {
        // W: Tough It Out — AA reset + 50..90% AS for 5s + missing-HP shield for 2.5s
        u.attackMs = 0;
        u.asBuff = Math.max(u.asBuff, 5 * HZ);
        u.asBuffPct = [50, 60, 70, 80, 90][r];
        const shieldAmt = Math.round([10, 40, 70, 100, 130][r] + (u.max - u.hp) * 0.175);
        this.shieldUnit(u, u, shieldAmt, Math.round(2.5 * HZ));
        u.rebuild();
        return;
      }
      if (index === 2 && target) {
        // E: Reckless Swing — True Damage cleave costing 30% dmg as HP (refunded on kill!)
        const dmg = Math.round([70, 115, 160, 205, 250][r] + u.power * 0.5);
        const hpCost = Math.round(dmg * 0.3);
        const paid = Math.min(Math.max(0, u.hp - 1), hpCost);
        u.hp -= paid;
        this.dealDamage(u, target, dmg, 'true', { spell: true });
        if (!target.alive && u.alive) u.hp = Math.min(u.max, u.hp + paid);
        if (target.kind === 'hero' && u.ragTicks > 0) {
          u.ragTicks = Math.max(u.ragTicks, Math.round(2.5 * HZ));
          u.unstoppable = Math.max(u.unstoppable, u.ragTicks);
        }
        u.rebuild();
        return;
      }
      if (index === 3) {
        // R: Ragnarok — cleanse all CC, Unstoppable 3s, bonus AD & burst MS
        u.clearSlows();
        u.stun = u.root = u.silence = u.charm = 0;
        u.ragTicks = 3 * HZ;
        u.ragRank = rank;
        u.unstoppable = Math.max(u.unstoppable, 3 * HZ);
        u.msBuff = Math.max(u.msBuff, HZ);
        u.msBuffPct = Math.max(u.msBuffPct, [20, 45, 70][r]);
        u.rebuild();
        return;
      }
    }

    // ================= BOLTON (XERATH) =================
    if (u.hero === 'bolton') {
      if (index === 0 && c.recast) {
        // Q2: Arcanopulse — instant piercing lightning beam after 0.528s cast!
        const dmg = Math.round([70, 110, 150, 190, 230][r] + u.ap * 0.85);
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure) continue;
          if (!segmentHits(a, b, v, 100 + v.radius)) continue;
          this.dealDamage(u, v, dmg, 'magic', { spell: true });
        }
        return;
      }
      if (index === 1) {
        // W: Eye of Destruction — 0.528s delayed lightning blast (center +66.7% dmg & heavy slow!)
        const outer = Math.round([60, 95, 130, 165, 200][r] + u.ap * 0.6);
        const center = Math.round(outer * 1.667);
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'eyeOfDestruction',
          fromId: u.id,
          team: u.team,
          x: b.x,
          z: b.z,
          radius: 275,
          until: this.tick + Math.round(0.528 * HZ), // Exact LoL 0.528s delay!
          nextTick: 0,
          damage: outer,
          slowPct: 25,
          targetId: -1,
          rank,
          centerDamage: center,
          centerSlow: [60, 65, 70, 75, 80][r],
        });
        return;
      }
      if (index === 2) {
        // E: Shocking Orb — lightning stun orb (0.75s..2.25s scaling with distance!)
        this.missiles.push({
          id: this.nextEntityId++,
          fromId: u.id,
          team: u.team,
          skillIndex: 2,
          rank,
          kind: 'shockingOrb',
          a: pos(a),
          b: pos(b),
          head: pos(a),
          speed: 1400,
          radius: 60,
          traveled: 0,
          maxRange: 1125,
          hit: new Set(),
          groupId: 0,
        });
      }
    }
  }

  private spawnAssassinRing(akali: Unit, victim: Unit) {
    // Only one active Assassin's Mark ring per Akali
    this.zones = this.zones.filter((z) => !(z.kind === 'assassinRing' && z.fromId === akali.id));
    this.zones.push({
      id: this.nextEntityId++,
      kind: 'assassinRing',
      fromId: akali.id,
      team: akali.team,
      x: victim.x,
      z: victim.z,
      radius: 500,
      until: this.tick + 4 * HZ,
      nextTick: 0,
      damage: 0,
      slowPct: 0,
      targetId: victim.id,
    });
  }

  private applyFrost(ashe: Unit, v: Unit, empowered = false) {
    if (v.structure || v.stasis || !v.alive) return;
    v.frost = Math.max(v.frost, 2 * HZ);
    const baseSlow = 20 + Math.floor(((ashe.level - 1) * 10) / 17); // 20%..30%
    this.applyCC(v, 'slow', 2 * HZ, empowered ? baseSlow * 2 : baseSlow);
  }

  private addExplosiveStack(connie: Unit, target: Unit) {
    const bomb = this.zones.find(
      (z) =>
        z.kind === 'explosiveBomb' &&
        z.fromId === connie.id &&
        z.targetId === target.id &&
        z.until > 0,
    );
    if (!bomb) return;
    bomb.stacks = (bomb.stacks ?? 0) + 1;
    if (bomb.stacks >= 4) {
      this.detonateExplosiveBomb(connie, bomb);
      bomb.until = 0;
    }
  }

  private detonateExplosiveBomb(connie: Unit, bomb: Zone) {
    const target = this.get(bomb.targetId);
    const center = target ? pos(target) : pt(bomb.x, bomb.z);
    const r = Math.max(0, (bomb.rank ?? 1) - 1);
    const stacks = Math.min(4, bomb.stacks ?? 0);
    const base =
      [60, 70, 80, 90, 100][r] +
      connie.bonusAd * [1.0, 1.1, 1.2, 1.3, 1.4][r] +
      connie.ap * 0.5;
    const mult = (1 + 0.3 * stacks) * (1 + 0.0075 * connie.critChance);
    const dmg = Math.round(base * mult);
    const blastRadius = target?.kind === 'tower' ? 600 : 300;
    if (target?.alive && target.kind === 'tower') {
      this.dealDamage(connie, target, dmg, 'physical', { spell: true, siegeSpell: true });
    }
    for (const v of this.units) {
      if (!v.alive || v.stasis || v.team === connie.team || v.structure) continue;
      if (!near(center, v, blastRadius + v.radius)) continue;
      this.dealDamage(connie, v, dmg, 'physical', { spell: true });
    }
    // Fully stacked Explosive Charge on an enemy champion resets W (Rocket Jump)!
    if (stacks >= 4 && target?.kind === 'hero') {
      connie.cooldowns[1] = 0;
    }
    this.effect('cast', connie, target ?? connie, 2, pos(connie), center).landing = true;
  }

  private detonateTimeBomb(yan: Unit, bomb: Zone, stun: boolean) {
    const host = bomb.targetId >= 0 ? this.get(bomb.targetId) : undefined;
    const center = host?.alive ? pos(host) : pt(bomb.x, bomb.z);
    const r = Math.max(0, (bomb.rank ?? 1) - 1);
    const stunTicks = Math.round([1.1, 1.2, 1.3, 1.4, 1.5][r] * HZ);
    for (const v of this.units) {
      if (!v.alive || v.stasis || v.team === yan.team || v.structure) continue;
      if (!near(center, v, bomb.radius + v.radius)) continue;
      this.dealDamage(yan, v, bomb.damage, 'magic', { spell: true });
      if (stun) this.applyCC(v, 'stun', stunTicks);
    }
    this.effect('cast', yan, yan, 0, pos(yan), center).landing = true;
  }

  private canDisplace(v: Unit) {
    return (
      v.alive &&
      !v.structure &&
      v.unstoppable === 0 &&
      v.speed > 0 &&
      !(v.kind === 'monster' && !!v.monsterKind && monsters[v.monsterKind].epic)
    );
  }

  private procBrittle(ornn: Unit | undefined, v: Unit, knockbackFrom?: Unit) {
    if (!v.alive || v.stasis || v.brittle <= 0) return;
    v.brittle = 0;
    const src = ornn ?? this.get(v.brittleFrom);
    if (src) {
      const pct = 0.1 + ((src.level - 1) * 0.08) / 17; // 10%..18% max HP
      let dmg = Math.round(v.max * pct);
      if (v.kind === 'monster') dmg = Math.min(250, dmg);
      this.dealDamage(src, v, dmg, 'magic', { spell: true });
    }
    if (knockbackFrom && this.canDisplace(v)) {
      const away = clearTrees(
        towards(v, pt(2 * v.x - knockbackFrom.x, 2 * v.z - knockbackFrom.z), 150, true),
        v.team,
      );
      this.startDash(v, 'knockback', 1, away, 750);
      v.stun = Math.max(v.stun, Math.round(0.35 * HZ));
      this.interrupt(v);
    }
  }

  private ornnTerrainHit(u: Unit, p: Point): Zone | undefined {
    if (Math.abs(p.x) >= LIMIT - 25 || Math.abs(p.z) >= LIMIT - 25) return { id: -1 } as Zone;
    if (inWall(p, u.pathRadius, u.team)) return { id: -1 } as Zone;
    for (const b of this.buildings) {
      if (b.alive && near(p, b, b.radius + u.pathRadius + 10)) return { id: -1 } as Zone;
    }
    for (const z of this.zones) {
      if (z.kind === 'magmaPillar' && z.fromId === u.id && (z.readyAt ?? 0) <= this.tick) {
        if (near(p, z, z.radius + u.pathRadius + 40)) return z;
      }
    }
    return undefined;
  }

  private advanceDashes() {
    this.dashes = this.dashes.filter((d) => {
      const u = this.get(d.unitId);
      if (!u?.alive || u.stasis > 0) {
        if (u) clearTrees(u, u.team);
        return false;
      }
      const last = pos(u);
      const dest = d.kind === 'akaliE2' ? (this.get(d.targetId) ?? d.b) : d.b;
      const step = Math.round(d.speed / HZ);
      // Project onto walkable ground on landing. Pushing every intermediate
      // point out of a grove can pin the dash at the same tree forever.
      const next = towards(u, dest, step);
      if (d.kind !== 'knockback') {
        u.dx = next.x - u.x;
        u.dz = next.z - u.z;
      }
      u.x = next.x;
      u.z = next.z;
      const r = d.rank - 1;

      if (d.kind === 'akaliR1' || d.kind === 'akaliR2') {
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure || d.hit.has(v.id)) continue;
          if (!segmentHits(last, next, v, 110 + v.radius)) continue;
          d.hit.add(v.id);
          if (d.kind === 'akaliR1') {
            const dmg = Math.round([110, 220, 330][r] + u.bonusAd * 0.5 + u.ap * 0.3);
            this.dealDamage(u, v, dmg, 'magic', { spell: true, ult: true });
          } else {
            // R2 scales 1x to 3x based on missing HP (max at <=30% HP)
            const missingRatio = Math.min(1, (v.max - v.hp) / Math.max(1, v.max * 0.7));
            const base = [70, 140, 210][r] + u.ap * 0.3;
            const dmg = Math.round(base * (1 + 2 * missingRatio));
            this.dealDamage(u, v, dmg, 'magic', { spell: true, ult: true });
          }
          if (v.kind === 'hero') this.spawnAssassinRing(u, v);
        }
      }

      if (d.kind === 'ornnE') {
        const dmg = Math.round(
          [80, 125, 170, 215, 260][r] + (u.bonusArmor + u.bonusMr) * 0.4,
        );
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure || d.hit.has(v.id)) continue;
          if (!segmentHits(last, next, v, 110 + v.radius)) continue;
          d.hit.add(v.id);
          this.dealDamage(u, v, dmg, 'physical', { spell: true });
        }
        const hitTerrain = this.ornnTerrainHit(u, next);
        if (hitTerrain) {
          // Shatter Q magma pillar if hit, then trigger 360-unit shockwave + 1.25s knockup!
          if (hitTerrain.id > 0) hitTerrain.until = 0;
          clearTrees(u, u.team);
          for (const v of this.units) {
            if (!v.alive || v.stasis || v.team === u.team || v.structure) continue;
            if (!near(u, v, 360 + v.radius)) continue;
            if (!d.hit.has(v.id)) {
              d.hit.add(v.id);
              this.dealDamage(u, v, dmg, 'physical', { spell: true });
            }
            this.applyCC(v, 'stun', Math.round(1.25 * HZ));
          }
          this.effect('cast', u, u, 2, pos(u), pos(u)).landing = true;
          return false;
        }
      }

      if (d.kind === 'ornnR2' && u.ramId >= 0) {
        const ram = this.missiles.find((m) => m.id === u.ramId && m.kind === 'forgeRamIn');
        if (ram && near(u, ram.head, 280)) {
          // Redirect incoming ram forward in Leif's headbutt direction!
          const dx = d.b.x - d.a.x,
            dz = d.b.z - d.a.z;
          const dirX = dx || dz ? dx : u.dx || u.dz ? u.dx : 100;
          const dirZ = dx || dz ? dz : u.dx || u.dz ? u.dz : 0;
          const dirEnd = towards(ram.head, pt(ram.head.x + dirX, ram.head.z + dirZ), 2550, true);
          ram.kind = 'forgeRamOut';
          ram.a = pos(ram.head);
          ram.b = dirEnd;
          ram.speed = 1650;
          ram.traveled = 0;
          ram.maxRange = 2550;
          ram.hit.clear();
          ram.extra = 0;
          u.ramId = -1;
          this.effect('cast', u, u, 3, pos(u), dirEnd).landing = true;
        }
      }

      const arrived =
        d.kind === 'akaliE2'
          ? near(u, dest, u.radius + (this.get(d.targetId)?.radius ?? 65) + 30)
          : near(u, dest, 12);
      if (arrived && d.kind === 'akaliE2') {
        const target = this.get(d.targetId);
        if (target?.alive && !target.stasis) {
          const dmg = Math.round([70, 131, 192, 253, 315][r] + u.power * 0.595 + u.ap * 0.84);
          this.dealDamage(u, target, dmg, 'magic', { spell: true });
          if (target.kind === 'hero') this.spawnAssassinRing(u, target);
        }
      }
      if (arrived && d.kind === 'tristanaW') {
        clearTrees(u, u.team);
        const dmg = Math.round([70, 105, 140, 175, 210][r] + u.bonusAd * 0.75 + u.ap * 0.5);
        const slowTicks = Math.round([1.0, 1.5, 2.0, 2.5, 3.0][r] * HZ);
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure) continue;
          if (!near(u, v, 350 + v.radius)) continue;
          this.dealDamage(u, v, dmg, 'magic', { spell: true });
          this.applyCC(v, 'slow', slowTicks, 60);
          this.addExplosiveStack(u, v);
        }
        this.effect('cast', u, u, 1, d.a, pos(u)).landing = true;
      }
      if (arrived) clearTrees(u, u.team);
      return !arrived;
    });
  }

  // A fast projectile can enter several hitboxes in one tick. Compare entry
  // distances along the ray, including the radius of each potential blocker.
  private firstImpact(m: Missile, last: Point) {
    const dx = m.head.x - last.x,
      dz = m.head.z - last.z;
    const distance = Math.hypot(dx, dz) || 1;
    let closest: Unit | undefined;
    let best = Infinity;
    for (const v of this.units) {
      if (!v.alive || v.stasis || v.structure || v.team === m.team) continue;
      if (m.kind === 'crystalArrow' && v.kind !== 'hero') continue;
      const radius = m.radius + v.radius;
      if (!segmentHits(last, m.head, v, radius)) continue;
      const projection = ((v.x - last.x) * dx + (v.z - last.z) * dz) / distance;
      const chord = Math.sqrt(Math.max(0, radius ** 2 - dist2(last, v) + projection ** 2));
      const entry = Math.max(0, projection - chord);
      if (entry < best) {
        best = entry;
        closest = v;
      }
    }
    return closest;
  }

  private advanceMissiles() {
    const spawned: Missile[] = [];
    this.missiles = this.missiles.filter((m) => {
      const from = this.get(m.fromId);
      if (!from) return false;
      const last = pos(m.head);
      // Targeted homing missiles & Ornn incoming ram track live destination
      if ((m.kind === 'explosiveCharge' || m.kind === 'busterShot') && m.targetId !== undefined) {
        const target = this.get(m.targetId);
        if (!target?.alive || target.stasis) return false;
        m.b = pos(target);
      } else if (m.kind === 'forgeRamIn') {
        if (from.alive) m.b = pos(from);
        m.speed = Math.min(1250, m.speed + 25); // Smooth acceleration toward Leif!
      }
      const step = Math.round(m.speed / HZ);
      m.head = towards(last, m.b, step);
      m.traveled += length(m.head.x - last.x, m.head.z - last.z);
      const r = m.rank - 1;

      if (m.kind === 'explosiveCharge') {
        const target = m.targetId !== undefined ? this.get(m.targetId) : undefined;
        if (!target?.alive) return false;
        if (!near(m.head, target, target.radius + 30)) return true;
        // Replace any previous Explosive Charge from Connie
        this.zones = this.zones.filter(
          (z) => !(z.kind === 'explosiveBomb' && z.fromId === from.id),
        );
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'explosiveBomb',
          fromId: from.id,
          team: m.team,
          x: target.x,
          z: target.z,
          radius: target.kind === 'tower' ? 600 : 300,
          until: this.tick + 4 * HZ,
          nextTick: 0,
          damage: 0,
          slowPct: 0,
          targetId: target.id,
          rank: m.rank,
          stacks: 0,
        });
        return false;
      }

      if (m.kind === 'busterShot') {
        const target = m.targetId !== undefined ? this.get(m.targetId) : undefined;
        if (!target?.alive) return false;
        if (!near(m.head, target, target.radius + 45)) return true;
        const dmg = Math.round([275, 325, 375][r] + from.bonusAd * 0.7 + from.ap);
        const knockDist = [600, 800, 1000][r];
        const stunTicks = Math.round([0.4, 0.55, 0.7][r] * HZ);
        const origin = pos(from);
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === m.team || v.structure) continue;
          if (v.id !== target.id && !near(target, v, 200 + v.radius)) continue;
          this.dealDamage(from, v, dmg, 'magic', { spell: true, ult: true });
          this.addExplosiveStack(from, v);
          if (v.alive && v.unstoppable === 0) {
            this.applyCC(v, 'stun', stunTicks);
            if (this.canDisplace(v)) {
              const away = clearTrees(
                towards(origin, v, length(v.x - origin.x, v.z - origin.z) + knockDist, true),
                v.team,
              );
              this.startDash(v, 'knockback', m.rank, away, 1800);
            }
          }
        }
        this.effect('cast', from, target, 3, pos(from), pos(target)).landing = true;
        return false;
      }

      if (m.kind === 'timeBomb') {
        if (!near(m.head, m.b, 14)) return true;
        // Attach to nearest unit within 120u (priority: already bombed -> enemy champ -> ally champ -> enemy unit -> ground)
        let host: Unit | undefined;
        let bestPri = 99;
        let bestD = Infinity;
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.structure || !near(m.head, v, 120 + v.radius)) continue;
          const hasBomb = this.zones.some((z) => z.kind === 'timeBomb' && z.targetId === v.id);
          const pri = hasBomb
            ? 0
            : v.kind === 'hero' && v.team !== m.team
              ? 1
              : v.kind === 'hero'
                ? 2
                : v.team !== m.team
                  ? 3
                  : 4;
          const d = dist2(m.head, v);
          if (pri < bestPri || (pri === bestPri && d < bestD)) {
            bestPri = pri;
            bestD = d;
            host = v;
          }
        }
        const dmg = Math.round([75, 115, 165, 230, 300][r] + from.ap * 0.9);
        if (host) {
          const existing = this.zones.find(
            (z) => z.kind === 'timeBomb' && z.fromId === from.id && z.targetId === host.id && z.until > this.tick,
          );
          if (existing) {
            // Double Time Bomb! Immediately detonate first bomb + AoE Stun!
            this.detonateTimeBomb(from, existing, true);
            existing.until = 0;
          }
        }
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'timeBomb',
          fromId: from.id,
          team: m.team,
          x: host ? host.x : m.head.x,
          z: host ? host.z : m.head.z,
          radius: 350,
          until: this.tick + 3 * HZ,
          nextTick: 0,
          damage: dmg,
          slowPct: 0,
          targetId: host ? host.id : -1,
          rank: m.rank,
        });
        return false;
      }

      if (m.kind === 'hawk') {
        if (near(m.head, m.b, 10)) {
          this.zones.push({
            id: this.nextEntityId++,
            kind: 'vision',
            fromId: from.id,
            team: m.team,
            x: m.head.x,
            z: m.head.z,
            radius: 1000,
            until: this.tick + 5 * HZ,
            nextTick: 0,
            damage: 0,
            slowPct: 0,
            targetId: -1,
          });
          return false;
        }
        return true;
      }

      if (m.kind === 'highNote') {
        if (!near(m.head, m.b, 10)) return true;
        const base = [60, 85, 110, 135, 160][r] + from.ap * 0.5;
        for (const v of this.units) {
          if (!v.alive || v.team === m.team || v.structure || !near(m.head, v, m.radius + v.radius))
            continue;
          const missingAmp =
            v.kind === 'hero'
              ? 1 + 0.6 * Math.min(1, (v.max - v.hp) / Math.max(1, v.max * 0.75))
              : 1;
          this.dealDamage(from, v, Math.round(base * missingAmp), 'magic', { spell: true });
        }
        this.effect('cast', from, from, 0, m.a, m.head).landing = true;
        return false;
      }

      // Check collisions along [last, m.head]
      let stop = false;
      let targets = this.units;
      if (
        m.kind === 'volley' ||
        m.kind === 'shuriken' ||
        m.kind === 'crystalArrow' ||
        m.kind === 'iceShard' ||
        m.kind === 'shockingOrb'
      ) {
        const first = this.firstImpact(m, last);
        targets = first ? [first] : [];
      }
      for (const v of targets) {
        if (!v.alive || v.stasis || v.structure) continue;
        // Seraphine R extends through ALLIED champions too!
        if (m.kind === 'encore' && v.team === m.team && v.kind === 'hero' && v.id !== from.id) {
          if (!m.hit.has(v.id) && segmentHits(last, m.head, v, m.radius + v.radius)) {
            m.hit.add(v.id);
            m.maxRange += 1200;
            m.b = towards(m.a, m.b, m.maxRange, true);
          }
          continue;
        }
        if (v.team === m.team || m.hit.has(v.id)) continue;
        if (!segmentHits(last, m.head, v, m.radius + v.radius)) continue;

        if (m.kind === 'volley') {
          const group = this.volleyHits.get(m.groupId);
          if (!group?.has(v.id)) {
            group?.add(v.id);
            const dmg = Math.round([20, 35, 50, 65, 80][r] + from.power);
            this.dealDamage(from, v, dmg, 'physical', { spell: true });
            this.applyFrost(from, v, true);
          }
          stop = true;
          break;
        }

        if (m.kind === 'crystalArrow') {
          if (v.kind !== 'hero') continue; // Passes through minions!
          const dmg = Math.round([200, 400, 600][r] + from.ap * 1.2);
          const stunSec = 1.0 + 2.5 * Math.min(1, m.traveled / 2800);
          this.dealDamage(from, v, dmg, 'magic', { spell: true, ult: true });
          this.applyCC(v, 'stun', Math.round(stunSec * HZ));
          // AoE splash damage & Frost slow around impact
          for (const splash of this.units) {
            if (
              !splash.alive ||
              splash.team === m.team ||
              splash.structure ||
              splash.id === v.id ||
              !near(v, splash, 250 + splash.radius)
            )
              continue;
            this.dealDamage(from, splash, Math.round(dmg * 0.5), 'magic', {
              spell: true,
              ult: true,
            });
            this.applyFrost(from, splash, true);
          }
          stop = true;
          break;
        }

        if (m.kind === 'beatDrop') {
          m.hit.add(v.id);
          const ccDur = Math.round([1.1, 1.2, 1.3, 1.4, 1.5][r] * HZ);
          const raw =
            ([70, 100, 130, 160, 190][r] + from.ap * 0.5) * (v.kind === 'minion' ? 0.7 : 1);
          this.dealDamage(from, v, Math.round(raw), 'magic', { spell: true });
          if (v.root > 0 || v.stun > 0 || v.charm > 0) this.applyCC(v, 'stun', ccDur);
          else if (v.slow > 0) this.applyCC(v, 'root', ccDur);
          else this.applyCC(v, 'slow', ccDur, 99);
          continue;
        }

        if (m.kind === 'encore') {
          m.hit.add(v.id);
          const dmg = Math.round([150, 200, 250][r] + from.ap * 0.4);
          const charmDur = Math.round([1.25, 1.5, 1.75][r] * HZ);
          this.dealDamage(from, v, dmg, 'magic', { spell: true, ult: true });
          this.applyCC(v, 'charm', charmDur, 40, from.id);
          if (v.kind === 'hero') {
            m.maxRange += 1200;
            m.b = towards(m.a, m.b, m.maxRange, true);
          }
          continue;
        }

        if (m.kind === 'shuriken') {
          const dmg = Math.round([30, 56, 82, 108, 135][r] + from.power * 0.255 + from.ap * 0.36);
          this.dealDamage(from, v, dmg, 'magic', { spell: true });
          if (v.alive) {
            from.markTarget = v.id;
            from.markUntil = this.tick + 3 * HZ;
          }
          if (v.kind === 'hero') this.spawnAssassinRing(from, v);
          stop = true;
          break;
        }

        if (m.kind === 'iceShard') {
          m.hit.add(v.id);
          const dmg = Math.round([80, 115, 150, 185, 220][r] + from.ap * 0.85);
          const slowPct = [20, 24, 28, 32, 36][r];
          this.dealDamage(from, v, dmg, 'magic', { spell: true });
          this.applyCC(v, 'slow', Math.round(1.5 * HZ), slowPct);
          // Keep the original direction even on the last step of the missile.
          const shatterEnd = towards(
            m.a,
            m.b,
            length(m.head.x - m.a.x, m.head.z - m.a.z) + 200,
            true,
          );
          spawned.push({
            id: this.nextEntityId++,
            fromId: from.id,
            team: m.team,
            skillIndex: 0,
            rank: m.rank,
            kind: 'iceShardShatter',
            a: pos(m.head),
            b: shatterEnd,
            head: pos(m.head),
            speed: 2200,
            radius: 140,
            traveled: 0,
            maxRange: 200,
            hit: new Set([v.id]),
            groupId: 0,
          });
          stop = true;
          break;
        }

        if (m.kind === 'iceShardShatter') {
          m.hit.add(v.id);
          const dmg = Math.round([80, 115, 150, 185, 220][r] + from.ap * 0.85);
          const slowPct = [20, 24, 28, 32, 36][r];
          this.dealDamage(from, v, dmg, 'magic', { spell: true });
          this.applyCC(v, 'slow', Math.round(1.5 * HZ), slowPct);
          continue;
        }

        if (m.kind === 'glacialClaw') {
          m.hit.add(v.id);
          const dmg = Math.round([70, 105, 140, 175, 210][r] + from.ap * 0.6);
          this.dealDamage(from, v, dmg, 'magic', { spell: true });
          continue;
        }

        if (m.kind === 'volcanicFissure') {
          m.hit.add(v.id);
          const dmg = Math.round([20, 45, 70, 95, 120][r] + from.power * 1.1);
          this.dealDamage(from, v, dmg, 'physical', { spell: true });
          this.applyCC(v, 'slow', 2 * HZ, 40);
          if (v.kind === 'hero' && !m.extra) {
            m.extra = 1;
            const end = towards(m.a, m.b, Math.min(800, m.traveled + 175), true);
            m.b = end;
            m.maxRange = length(end.x - m.a.x, end.z - m.a.z);
          }
          continue;
        }

        if (m.kind === 'forgeRamIn' || m.kind === 'forgeRamOut') {
          m.hit.add(v.id);
          const dmg = Math.round([125, 175, 225][r] + from.ap * 0.2);
          this.dealDamage(from, v, dmg, 'magic', { spell: true, ult: true });
          if (m.kind === 'forgeRamIn') {
            this.applyCC(v, 'slow', 2 * HZ, [40, 50, 60][r]);
          } else {
            const firstHit = (m.extra ?? 0) === 0;
            if (v.kind === 'hero') m.extra = (m.extra ?? 0) + 1;
            this.applyCC(v, 'stun', Math.round((firstHit ? 1.0 : 0.5) * HZ));
          }
          if (v.alive) {
            v.brittle = Math.max(v.brittle, 3 * HZ);
            v.brittleFrom = from.id;
          }
          continue;
        }

        if (m.kind === 'undertowAxe') {
          m.hit.add(v.id);
          const monsterBonus = v.kind === 'monster' ? [15, 25, 35, 45, 55][r] : 0;
          const dmg = Math.round([60, 110, 160, 210, 260][r] + from.bonusAd + monsterBonus);
          const slowPct = [25, 30, 35, 40, 45][r];
          const slowDur = Math.round((1.5 + Math.min(1, m.maxRange / 1000)) * HZ);
          this.dealDamage(from, v, dmg, 'physical', { spell: true });
          this.applyCC(v, 'slow', slowDur, slowPct);
          if (v.kind === 'hero') {
            v.armorShred = Math.max(v.armorShred, 4 * HZ);
            v.armorShredPct = Math.max(v.armorShredPct, 20);
          }
          continue;
        }

        if (m.kind === 'shockingOrb') {
          const dmg = Math.round([70, 100, 130, 160, 190][r] + from.ap * 0.45);
          const stunSec = 0.75 + 1.5 * Math.min(1, m.traveled / 1125);
          this.dealDamage(from, v, dmg, 'magic', { spell: true });
          this.applyCC(v, 'stun', Math.round(stunSec * HZ));
          stop = true;
          break;
        }
      }

      const done = stop || near(m.head, m.b, 8) || m.traveled >= m.maxRange;
      if (done && m.kind === 'glacialClaw' && from.clawId === m.id) from.clawId = -1;
      if (done && m.kind === 'forgeRamIn' && from.ramId === m.id) from.ramId = -1;
      if (done && m.kind === 'volcanicFissure') {
        const spot = clearTrees(pos(m.head));
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'magmaPillar',
          fromId: from.id,
          team: m.team,
          x: spot.x,
          z: spot.z,
          radius: 75,
          readyAt: this.tick + Math.round(1.125 * HZ), // Exact LoL 1.125s magma pillar eruption!
          until: this.tick + Math.round(5.125 * HZ), // Persists 4.0s after eruption!
          nextTick: 0,
          damage: 0,
          slowPct: 0,
          targetId: -1,
        });
      }
      if (done && m.kind === 'undertowAxe') {
        const spot = clearTrees(pos(m.head), from.team);
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'droppedAxe',
          fromId: from.id,
          team: m.team,
          x: spot.x,
          z: spot.z,
          radius: 125,
          until: this.tick + 8 * HZ,
          nextTick: 0,
          damage: 0,
          slowPct: 0,
          targetId: -1,
        });
      }
      return !done;
    });
    if (spawned.length) this.missiles.push(...spawned);
    // Prune completed volley groups
    if (this.volleyHits.size > 0) {
      const activeGroups = new Set(this.missiles.map((m) => m.groupId));
      for (const id of this.volleyHits.keys()) {
        if (!activeGroups.has(id)) this.volleyHits.delete(id);
      }
    }
  }

  private advanceZonesAndThralls() {
    // Reset Akali invisibility before re-evaluating active shrouds
    for (const h of this.heroes) if (h.hero === 'masamune') h.invis = false;

    this.zones = advanceEffects(this.zones, (z) => {
      const from = this.get(z.fromId);
      if (z.kind === 'explosiveBomb') {
        const host = this.get(z.targetId);
        if (host?.alive) {
          z.x = host.x;
          z.z = host.z;
        }
        if (z.until <= 0) return false;
        if (this.tick >= z.until || !host?.alive) {
          if (from) this.detonateExplosiveBomb(from, z);
          return false;
        }
        return true;
      }
      if (z.kind === 'timeBomb') {
        const host = z.targetId >= 0 ? this.get(z.targetId) : undefined;
        if (host?.alive) {
          z.x = host.x;
          z.z = host.z;
        }
        if (z.until <= 0) return false;
        if (this.tick >= z.until || (z.targetId >= 0 && !host?.alive)) {
          if (from) this.detonateTimeBomb(from, z, false);
          return false;
        }
        return true;
      }
      if (z.kind === 'eyeOfDestruction') {
        if (this.tick >= z.until) {
          if (from) {
            for (const v of this.units) {
              if (!v.alive || v.stasis || v.team === z.team || v.structure) continue;
              if (!near(z, v, z.radius + v.radius)) continue;
              const center = near(z, v, 125 + v.radius);
              this.dealDamage(from, v, center ? (z.centerDamage ?? z.damage) : z.damage, 'magic', {
                spell: true,
              });
              this.applyCC(v, 'slow', Math.round(2.5 * HZ), center ? (z.centerSlow ?? 60) : z.slowPct);
            }
            this.effect('cast', from, from, 1, pos(from), pt(z.x, z.z)).landing = true;
          }
          return false;
        }
        return true;
      }
      if (z.kind === 'arcaneBarrage') {
        if (this.tick >= z.until) {
          if (from) {
            const r = Math.max(0, (z.rank ?? 1) - 1);
            const bonusPerHit = [20, 25, 30][r] + from.ap * 0.05;
            const dmg = Math.round(z.damage + from.rBarrageHits * bonusPerHit);
            let hitChamp = false;
            for (const v of this.units) {
              if (!v.alive || v.stasis || v.team === z.team || v.structure) continue;
              if (!near(z, v, z.radius + v.radius)) continue;
              this.dealDamage(from, v, dmg, 'magic', { spell: true, ult: true });
              if (v.kind === 'hero') hitChamp = true;
            }
            if (hitChamp) from.rBarrageHits++;
            this.effect('cast', from, from, 3, pos(from), pt(z.x, z.z)).landing = true;
          }
          return false;
        }
        return true;
      }
      if (this.tick >= z.until) return false;
      if (z.kind === 'droppedAxe' && from?.alive) {
        if (near(from, z, z.radius)) {
          const minRem = Math.max(0, Math.round(2.5 * HZ) - (this.tick - from.qThrowTick));
          from.cooldowns[0] = Math.min(from.cooldowns[0], minRem);
          return false;
        }
      } else if (z.kind === 'magmaPillar' && (z.readyAt ?? 0) === this.tick) {
        // Push colliding enemies off the erupting pillar
        for (const v of this.units) {
          if (!this.canDisplace(v) || v.stasis || !near(z, v, z.radius + v.pathRadius)) continue;
          const out = clearTrees(towards(z, v, z.radius + v.pathRadius + 20, true), v.team);
          v.x = out.x;
          v.z = out.z;
        }
      } else if (z.kind === 'shroud' && from?.alive) {
        if (near(from, z, z.radius) && this.tick >= from.revealUntil) from.invis = true;
      } else if (z.kind === 'assassinRing' && from?.alive) {
        if (!near(from, z, z.radius)) {
          from.passiveReady = 4 * HZ;
          from.msBuff = Math.max(from.msBuff, 2 * HZ);
          from.msBuffPct = Math.max(from.msBuffPct, 30);
          return false;
        }
      } else if (z.kind === 'tombBlizzard') {
        for (const v of this.units) {
          if (!v.alive || v.team === z.team || v.structure || !near(z, v, z.radius)) continue;
          this.applyCC(v, 'slow', Math.round(0.5 * HZ), z.slowPct);
        }
      } else if (z.kind === 'hatefog' && from && this.tick >= z.nextTick) {
        z.nextTick = this.tick + Math.round(0.5 * HZ);
        for (const v of this.units) {
          if (!v.alive || v.team === z.team || v.structure || !near(z, v, z.radius)) continue;
          if (v.stasis) continue;
          v.mrShred = Math.max(v.mrShred, HZ);
          this.dealDamage(from, v, z.damage, 'magic', { spell: true });
        }
      } else if (z.kind === 'shrine') {
        for (const ally of this.heroes) {
          if (!ally.alive || ally.team !== z.team || !near(z, ally, 320)) continue;
          ally.msBuff = Math.max(ally.msBuff, Math.round(1.5 * HZ));
          ally.msBuffPct = Math.max(ally.msBuffPct, 35);
        }
      }
      return true;
    });

    this.thralls = advanceEffects(this.thralls, (th) => {
      const from = this.get(th.fromId);
      if (!from) return false;
      // Chase nearest enemy champion (or minion)
      let target: Unit | undefined;
      let best = Infinity;
      for (const v of this.units) {
        if (!v.alive || v.team === th.team || v.structure || !this.visible(th.team, v)) continue;
        const d = dist2(th, v) - (v.kind === 'hero' ? 400000 : 0);
        if (d < best) {
          best = d;
          target = v;
        }
      }
      if (target) {
        const next = clearTrees(towards(th, target, Math.round(300 / HZ)), th.team);
        th.x = next.x;
        th.z = next.z;
      }
      for (const v of this.units) {
        if (!v.alive || v.team === th.team || v.structure || !near(th, v, 350)) continue;
        this.applyCC(v, 'slow', Math.round(0.5 * HZ), 25);
      }
      if (this.tick >= th.until) {
        for (const v of this.units) {
          if (!v.alive || v.team === th.team || v.structure || !near(th, v, 350 + v.radius))
            continue;
          this.dealDamage(from, v, th.damage, 'magic', { spell: true });
        }
        this.effect('cast', from, from, 1, th, th);
        return false;
      }
      return true;
    });
  }

  private applyCC(
    v: Unit,
    kind: 'slow' | 'root' | 'silence' | 'stun' | 'charm',
    ticks: number,
    value = 0,
    sourceId = -1,
  ) {
    if (!v.alive || v.structure || v.stasis > 0 || v.unstoppable > 0) return;
    // Ornn Brittle: immobilizing CC lasts +30% longer and consumes Brittle for % max HP magic damage!
    const immobilize = kind === 'root' || kind === 'stun' || kind === 'charm';
    const brittleBonus = immobilize && v.brittle > 0;
    const rawTicks = brittleBonus ? Math.round(ticks * 1.3) : ticks;
    const dur =
      kind === 'slow'
        ? Math.max(2, Math.round(rawTicks * (1 - v.tenacity / 100)))
        : Math.max(Math.round(0.3 * HZ), Math.round(rawTicks * (1 - v.tenacity / 100)));
    if (brittleBonus) this.procBrittle(undefined, v);
    if (!v.alive) return;
    if (kind === 'slow') {
      v.addSlow(value, dur);
      return;
    }
    if (kind === 'root') {
      v.root = Math.max(v.root, dur);
      v.recall = 0;
      return;
    }
    if (kind === 'silence') {
      v.silence = Math.max(v.silence, dur);
      v.recall = 0;
      return;
    }
    if (kind === 'stun') {
      v.stun = Math.max(v.stun, dur);
      this.interrupt(v);
      return;
    }
    if (kind === 'charm') {
      v.charm = Math.max(v.charm, dur);
      v.charmFrom = sourceId;
      this.applyCC(v, 'slow', ticks, value || 40);
      this.interrupt(v);
    }
  }

  private healUnit(source: Unit, target: Unit, base: number, chainAllowed = true) {
    if (!target.alive || base <= 0) return 0;
    let amt = base * (1 + source.stats.healShield / 100);
    if (hasPassive(target.items, 'visage')) amt *= 1.25;
    if (target.grievous > 0) amt *= 0.6;
    const final = Math.min(target.max - target.hp, Math.round(amt));
    if (final > 0) {
      target.hp += final;
      if (target.hero === 'hogan') target.rebuild();
      this.effect('heal', source, target, final);
    }
    if (source !== target) {
      target.aidLog[source.id] = this.tick;
      this.triggerSupportBuffs(source, target, final, 0, chainAllowed);
    }
    return final;
  }

  private shieldUnit(source: Unit, target: Unit, base: number, dur: number, chainAllowed = true) {
    if (!target.alive || base <= 0) return 0;
    let amt = base * (1 + source.stats.healShield / 100);
    if (hasPassive(target.items, 'visage')) amt *= 1.25;
    const final = Math.round(amt);
    target.shield = Math.max(target.shield, final);
    target.guard = Math.max(target.guard, dur);
    if (source !== target) {
      target.aidLog[source.id] = this.tick;
      this.triggerSupportBuffs(source, target, 0, final, chainAllowed);
    }
    return final;
  }

  private triggerSupportBuffs(
    source: Unit,
    target: Unit,
    healed: number,
    shielded: number,
    chainAllowed: boolean,
  ) {
    if (hasPassive(source.items, 'flowingWater')) {
      source.apBuffUntil = Math.max(source.apBuffUntil, 6 * HZ);
      target.apBuffUntil = Math.max(target.apBuffUntil, 6 * HZ);
      source.rebuild();
      target.rebuild();
    }
    if (hasPassive(source.items, 'ardent')) {
      source.ardentUntil = Math.max(source.ardentUntil, 6 * HZ);
      target.ardentUntil = Math.max(target.ardentUntil, 6 * HZ);
      source.rebuild();
      target.rebuild();
    }
    if (chainAllowed && hasPassive(source.items, 'moonstone')) {
      const other = this.heroes
        .filter((a) => a.alive && a.team === source.team && a !== target && near(target, a, 800))
        .sort((x, y) => dist2(target, x) - dist2(target, y))[0];
      if (other) {
        if (healed > 0) this.healUnit(source, other, Math.round(healed * 0.3), false);
        if (shielded > 0)
          this.shieldUnit(source, other, Math.round(shielded * 0.35), 3 * HZ, false);
      }
    }
  }

  private grant(u: Unit, gold: number, xp: number) {
    if (gold > 0) {
      u.earned += gold;
      u.goldTenths += gold * 10;
    }
    if (xp <= 0 || u.level >= LEVEL_CAP || !u.alive) return;
    u.xp += xp;
    while (u.xp >= xpToNext(u.level) && u.level < LEVEL_CAP) {
      u.xp -= xpToNext(u.level);
      u.level++;
      u.rebuild();
      if (hasPassive(u.items, 'lostChapter') && heroes[u.hero].resource === 'mana') {
        u.mana = Math.min(u.maxMana, u.mana + Math.round(u.maxMana * 0.2));
      }
      this.effect('level', u);
    }
  }

  private paySupportQuest(u: Unit, bonus: number, target: Point) {
    if (u.supportCharges <= 0 || !hasPassive(u.items, 'worldAtlas')) return;
    u.supportCharges--;
    if (u.supportChargeTimer <= 0) u.supportChargeTimer = 20 * HZ;
    this.grant(u, bonus, 0);
    u.supportGold += bonus;
    const nextTier = u.supportGold >= 800 ? 2 : u.supportGold >= 400 ? 1 : 0;
    if (nextTier > u.supportTier) {
      u.supportTier = nextTier;
      u.rebuild();
    }
    this.effect('gold', u, u, bonus, target, target);
  }

  private inBaronAura(u: Unit) {
    return (
      this.hasBaronBuff &&
      u.kind === 'minion' &&
      this.heroes.some((h) => h.alive && h.team === u.team && h.baronBuff > 0 && near(h, u, 1000))
    );
  }

  private superResists(u: Unit) {
    if (!this.hasSuperMinion || u.kind !== 'minion' || u.troop === 'super') return 0;
    return this.units.some(
      (m) => m.alive && m.team === u.team && m.troop === 'super' && near(m, u, 600),
    )
      ? 70
      : 0;
  }

  lastHitDamage(u: Unit, minion: Unit) {
    return estimateBasicDamage(
      u,
      minion,
      this.tick,
      this.superResists(minion),
      this.inBaronAura(minion) ? 0.65 : 1,
    );
  }

  private dealDamage(
    u: Unit,
    v: Unit,
    raw: number,
    type: DamageType,
    opts: {
      basic?: boolean;
      crit?: boolean;
      spell?: boolean;
      siegeSpell?: boolean;
      ult?: boolean;
      pure?: boolean;
      elderTick?: boolean;
    } = {},
  ) {
    if (!v.alive || this.locked(v) || this.winner !== -1 || raw <= 0 || type === 'none') return 0;
    if (v.stasis > 0 && !opts.pure) return 0;
    if (v.structure && opts.spell && !opts.basic && !opts.siegeSpell) return 0;

    let amount = raw;
    // Jungle Companion (+25% damage vs neutral monsters)
    if (
      !opts.pure &&
      u.kind === 'hero' &&
      v.kind === 'monster' &&
      hasPassive(u.items, 'junglePet')
    ) {
      amount *= 1.25;
    }
    // Hand of Baron Minion Siege Aura: minions near Baron-buffed ally deal +35% damage & take -35% damage!
    if (!opts.pure && this.inBaronAura(u)) amount *= 1.35;
    if (!opts.pure && this.inBaronAura(v)) amount *= 0.65;
    // Structure Backdoor Protection (66.66% damage reduction when no allied minions near turret)
    if (v.kind === 'tower') {
      const covered =
        u.kind === 'minion' ||
        this.units.some(
          (a) =>
            a.kind === 'minion' &&
            a.team === u.team &&
            a.alive &&
            near(a, v, v.range + v.radius + 80),
        );
      if (!covered) amount *= 0.333;
    }

    // Shadowflame Cinderbloom (+20% crit on magic & true damage below 40% HP)
    let isCrit = !!opts.crit;
    if (
      !opts.pure &&
      u.kind === 'hero' &&
      (type === 'magic' || type === 'true') &&
      v.hp * 100 < v.max * 40 &&
      hasPassive(u.items, 'cinderbloom')
    ) {
      amount *= 1.2;
      isCrit = true;
    }

    if (type !== 'true' && !opts.pure) {
      const superAura = this.superResists(v);

      if (type === 'physical') {
        let eff = v.armor + superAura;
        if (v.kind === 'tower' && v.tier === 1 && this.tick < PLATING_END_TICK) {
          eff += (5 - v.plates) * 40;
          if (v.bulwarkUntil > this.tick) eff += v.bulwarkStacks * 45;
        }
        if (v.armorShred > 0) eff *= 1 - (v.armorShredPct || 25) / 100;
        if (v.cleaverStacks > 0) eff *= 1 - v.cleaverStacks * 0.06;
        if (eff > 0 && u.kind === 'hero' && u.stats.armorPen > 0) eff *= 1 - u.stats.armorPen / 100;
        const mult = eff >= 0 ? 100 / (100 + eff) : 2 - 100 / (100 - eff);
        amount *= mult;
      } else {
        let eff = v.ward + superAura;
        if (v.kind === 'tower' && v.tier === 1 && this.tick < PLATING_END_TICK) {
          eff += (5 - v.plates) * 40;
          if (v.bulwarkUntil > this.tick) eff += v.bulwarkStacks * 45;
        }
        if (v.mrShred > 0) eff -= 10;
        if (eff > 0 && u.kind === 'hero' && u.stats.magicPenPct > 0)
          eff *= 1 - u.stats.magicPenPct / 100;
        if (eff > 0 && u.kind === 'hero' && u.stats.magicPen > 0)
          eff = Math.max(0, eff - u.stats.magicPen);
        const mult = eff >= 0 ? 100 / (100 + eff) : 2 - 100 / (100 - eff);
        amount *= mult;
      }

      if (v.kind === 'hero') {
        if (v.drUntil > this.tick) amount *= 0.7; // Garen W 30% DR
        if (opts.basic && hasPassive(v.items, 'steelcaps')) amount *= 0.9; // Plated Steelcaps
      }
    }

    let final = Math.max(1, Math.round(amount));

    // Exact LoL brush combat reveal: attacking/damaging an enemy from brush reveals you for 4.5s!
    if (u.kind === 'hero' && v.team !== u.team && brushAt(u) >= 0) {
      u.brushRevealUntil = Math.max(u.brushRevealUntil, this.tick + Math.round(4.5 * HZ));
    }

    // Champion aggro & item triggers on champion damage
    if (v.kind === 'hero' && u.kind === 'hero') {
      v.damageLog[u.id] = this.tick;
      v.lastHeroHit = this.tick;
      if (hasPassive(v.items, 'doransShield')) v.doransShieldTicks = 8 * HZ;
      if (type === 'physical' && hasPassive(u.items, 'cleaver')) {
        v.cleaverStacks = Math.min(5, v.cleaverStacks + 1);
        v.cleaverUntil = this.tick + 6 * HZ;
        u.msBuffFlat = Math.max(u.msBuffFlat, 20);
        u.msBuffFlatUntil = this.tick + 2 * HZ;
      }
      if (u.revvedCd === 0 && hasPassive(u.items, 'revved')) {
        u.revvedCd = 40 * HZ;
        this.dealDamage(u, v, 65, 'magic');
        if (!v.alive) return 0;
      }
      if (opts.ult && hasPassive(u.items, 'malignance')) {
        this.zones.push({
          id: this.nextEntityId++,
          kind: 'hatefog',
          fromId: u.id,
          team: u.team,
          x: v.x,
          z: v.z,
          radius: 260,
          until: this.tick + 3 * HZ,
          nextTick: this.tick,
          damage: Math.round(30 + u.ap * 0.025),
          slowPct: 0,
          targetId: -1,
        });
      }
      if (u.supportCharges > 0 && hasPassive(u.items, 'worldAtlas')) {
        this.paySupportQuest(u, 22, v);
      }
      // Nearby allied turrets & minions switch aggro to attacking champion
      for (const guard of this.units) {
        if (guard.team !== v.team || guard.kind === 'hero' || !guard.alive) continue;
        if (guard.kind === 'core' || guard.kind === 'inhibitor') continue;
        const gRange = guard.structure ? guard.range + guard.radius + u.radius : 650;
        const vRange = guard.structure ? guard.range + guard.radius + 200 : 650;
        if (!near(guard, u, gRange) || !near(guard, v, vRange)) continue;
        guard.aggro = u.id;
        guard.angryUntil = this.tick + 2 * HZ;
      }
    } else if (v.kind === 'hero' && u.kind === 'tower') {
      v.lastHeroHit = this.tick;
    } else if (v.kind === 'hero' && u.kind === 'monster') {
      if (u.monsterKind && monsters[u.monsterKind].epic) v.lastHeroHit = this.tick;
    } else if (v.kind === 'monster' && u.kind === 'hero') {
      v.damageLog[u.id] = this.tick;
      this.pullCamp(u, v);
      // Jungle Companion 12% Omnivamp vs neutral monsters (keeps junglers healthy on full clears!)
      if (hasPassive(u.items, 'junglePet') && final > 0) {
        this.healUnit(u, u, Math.max(1, Math.round(final * 0.12)));
      }
    } else if (v.kind === 'tower' && u.kind === 'hero') {
      if (u.supportCharges > 0 && hasPassive(u.items, 'worldAtlas')) {
        this.paySupportQuest(u, 22, v);
      }
    }

    // Shields absorb damage before HP (unless Fountain pure damage)
    let hpDmg = final;
    if (!opts.pure) {
      const fromOver = Math.min(v.overShield, hpDmg);
      v.overShield -= fromOver;
      hpDmg -= fromOver;
      const fromShield = Math.min(v.shield, hpDmg);
      v.shield -= fromShield;
      hpDmg -= fromShield;
    }
    if (hpDmg > 0) v.recall = 0;

    // Life Steal (on basic attacks vs non-structures, including Olaf Berserker Rage passive!)
    const ls = u.lifesteal;
    if (opts.basic && !v.structure && u.alive && ls > 0 && hpDmg > 0) {
      let heal = (Math.min(v.hp, hpDmg) * ls) / 100;
      if (u.grievous > 0) heal *= 0.6;
      const healAmt = Math.round(heal);
      const missing = u.max - u.hp;
      const applied = Math.min(missing, healAmt);
      u.hp += applied;
      if (healAmt > applied && hasPassive(u.items, 'bloodthirster')) {
        u.overShield = Math.min(50 + u.level * 6, u.overShield + (healAmt - applied));
      }
      if (u.hero === 'hogan' && applied > 0) u.rebuild();
    }

    // Thornmail reflection
    if (
      opts.basic &&
      v.kind === 'hero' &&
      u.kind === 'hero' &&
      u.alive &&
      hasPassive(v.items, 'thornmail')
    ) {
      u.grievous = Math.max(u.grievous, 3 * HZ);
      const bonusArm = Math.max(0, v.armor - v.baseArmor);
      this.dealDamage(v, u, Math.round(20 + bonusArm * 0.1), 'magic');
    }

    v.hp = Math.max(0, v.hp - hpDmg);
    if (v.hero === 'hogan' && v.alive && hpDmg > 0) v.rebuild();
    v.lastHit = this.tick;
    this.effect('hit', u, v, final, u, v, type, isCrit);

    // Aspect of the Dragon (Elder Buff): burn + execute enemy champions who drop below 20% HP!
    if (u.kind === 'hero' && u.elderBuff > 0 && v.kind === 'hero' && v.alive && !opts.pure) {
      if (!opts.elderTick) {
        v.elderBurn = 3 * HZ;
        v.elderBurnFrom = u.id;
      }
      if (v.hp * 100 < v.max * 20) {
        this.effect('smite', u, v, v.hp, v, v);
        // Complete this hit as lethal so defeat and bounties run exactly once.
        v.hp = 0;
      }
    }

    // Zilean R — Chronoshift: prevent lethal damage, enter 2.0s invulnerable Stasis, then revive!
    if (v.hp === 0 && v.kind === 'hero' && !opts.pure && v.chronoUntil > this.tick) {
      const yan = this.get(v.chronoFrom);
      const r = Math.max(0, v.chronoRank - 1);
      let reviveHp = [600, 850, 1100][r] + (yan?.ap ?? 0) * 2.0;
      if (yan) reviveHp *= 1 + yan.stats.healShield / 100;
      if (hasPassive(v.items, 'visage')) reviveHp *= 1.25;
      v.hp = 1;
      v.chronoUntil = 0;
      this.interrupt(v);
      v.wBreathTicks = 0;
      v.eSpinTicks = 0;
      v.eSpinHits = {};
      v.clearSlows();
      v.stun = v.root = v.silence = v.charm = v.grievous = v.redBurn = v.elderBurn = 0;
      v.stasis = 2 * HZ;
      v.chronoReviveAt = this.tick + 2 * HZ;
      v.chronoReviveHp = Math.min(v.max, Math.round(reviveHp));
      this.effect('stasis', yan ?? v, v, v.stasis);
      return final;
    }

    // Outer Turret Plating check (5 plates of 1000 HP until 14:00)
    if (v.kind === 'tower' && v.tier === 1 && v.plates > 0 && this.tick < PLATING_END_TICK) {
      const remainingPlates = Math.max(0, Math.ceil(v.hp / 1000));
      while (v.plates > remainingPlates) {
        v.plates--;
        const raiders = this.heroes.filter((p) => p.team === u.team && p.alive && near(p, v, 1200));
        const recipients = raiders.length ? raiders : u.kind === 'hero' ? [u] : [];
        if (recipients.length) {
          const share = Math.floor(125 / recipients.length);
          for (const p of recipients) {
            this.grant(p, share, 0);
            this.effect('gold', p, v, share);
          }
        }
        v.bulwarkUntil = this.tick + 20 * HZ;
        v.bulwarkStacks = Math.max(0, raiders.length - 1);
        this.effect('plate', u, v, v.plates);
      }
    }

    if (v.alive) return final;

    // Unit died!
    this.interrupt(v);
    for (const hero of this.heroes) {
      if (hero.markTarget === v.id) {
        hero.markTarget = -1;
        hero.markUntil = 0;
      }
    }
    // Garen W Courage passive stacks (+0.25 Armor & MR per unit killed up to 120 CS)
    if (u.kind === 'hero' && u.hero === 'lancelot' && u.ranks[1] > 0 && u.courageStacks < 120) {
      u.courageStacks++;
      u.rebuild();
    }
    // Xerath Passive Mana Surge: unit kills reduce cooldown by 2.5s
    if (u.kind === 'hero' && u.hero === 'bolton' && u.manaSurgeCd > 0) {
      u.manaSurgeCd = Math.max(0, u.manaSurgeCd - Math.round(2.5 * HZ));
    }
    // Tristana E Passive: enemies killed by basic attacks explode for 45..105 (+25% AP) magic damage!
    if (u.kind === 'hero' && u.hero === 'connie' && opts.basic && !v.structure && u.ranks[2] > 0) {
      const r = u.ranks[2] - 1;
      const blast = Math.round([45, 60, 75, 90, 105][r] + u.ap * 0.25);
      for (const other of this.units) {
        if (!other.alive || other.stasis || other.team === u.team || other.structure || other.id === v.id)
          continue;
        if (!near(v, other, 300 + other.radius)) continue;
        this.dealDamage(u, other, blast, 'magic', { spell: true });
      }
    }

    if (v.kind === 'hero') {
      this.defeat(u, v);
      return final;
    }

    this.effect('fall', u, v);
    if (v.kind === 'core') {
      this.winner = u.team;
      return final;
    }
    if (v.kind === 'inhibitor') {
      v.respawnStructure = INHIB_RESPAWN;
      if (u.kind === 'hero') {
        this.grant(u, 50, 0);
        this.effect('gold', u, v, 50);
      }
      this.effect('inhib', u, v, v.lane);
      return final;
    }
    if (v.kind === 'tower') {
      if (v.tier === 4) v.respawnStructure = NEXUS_TURRET_RESPAWN;
      const localGold =
        v.tier === 1
          ? 250 + (this.firstTurret ? 0 : 150)
          : v.tier === 2
            ? v.lane === 1
              ? 425
              : 675
            : v.tier === 3
              ? 50
              : 0;
      if (!this.firstTurret) this.firstTurret = true;
      const globalGold = 50;
      const raiders = this.heroes.filter((p) => p.team === u.team && p.alive && near(p, v, 1200));
      for (const p of this.heroes) {
        if (p.team !== u.team) continue;
        const bonus =
          localGold > 0 && raiders.includes(p) ? Math.floor(localGold / raiders.length) : 0;
        this.grant(p, globalGold + bonus, 0);
        this.effect('gold', p, v, globalGold + bonus);
      }
      return final;
    }

    if (v.kind === 'monster') {
      this.killMonster(u, v);
      return final;
    }

    // Minion killed: exact LoL CS gold, Support Quest share, and 1500-unit shared XP (130.4% pool)
    if (v.kind === 'minion') {
      const gold = v.troopGold;
      const xp = v.troopXp;
      const nearby = this.heroes.filter(
        (p) => p.team === u.team && p.alive && near(p, v, MINION_XP_RANGE),
      );
      if (u.kind === 'hero') {
        u.cs++;
        this.grant(u, gold, 0);
        this.effect('gold', u, v, gold);
        if (!nearby.includes(u)) nearby.push(u);
      }
      for (const p of nearby) {
        const xpShare = nearby.length === 1 ? xp : Math.round((xp * 1.304) / nearby.length);
        this.grant(p, 0, xpShare);
        // World Atlas Shared Riches when allied hero last-hits nearby minion
        if (
          u.kind === 'hero' &&
          p !== u &&
          p.supportCharges > 0 &&
          hasPassive(p.items, 'worldAtlas')
        ) {
          this.paySupportQuest(p, gold, v);
        }
      }
    }
    return final;
  }

  private defeat(u: Unit, v: Unit) {
    v.deaths++;
    v.respawn = respawnTicks(v.level, this.tick);
    v.stop();
    v.wHealTimer = 0;

    // Lissandra Passive — Iceborn Subjugation: spawn Frozen Thrall if Efrigid is nearby
    for (const mage of this.heroes) {
      if (mage.alive && mage.team !== v.team && mage.hero === 'efrigid' && near(mage, v, 1400)) {
        const baseDmg = Math.round(120 + ((mage.level - 1) * 400) / 17 + mage.ap * 0.5);
        this.thralls.push({
          id: this.nextEntityId++,
          fromId: mage.id,
          team: mage.team,
          x: v.x,
          z: v.z,
          until: this.tick + 4 * HZ,
          damage: baseDmg,
        });
      }
    }

    let killer = u;
    if (u.kind !== 'hero') {
      const recent = Math.max(...v.damageLog);
      if (this.tick - recent < EXECUTE_WINDOW) killer = this.heroes[v.damageLog.indexOf(recent)];
    }
    this.effect('fall', killer, v);

    const baseGold = killBaseGold(v.deathStreak);
    const shutGold = shutdown(v.spree);
    const fbGold = !this.firstBlood && killer.kind === 'hero' ? 100 : 0;
    v.spree = 0;
    v.deathStreak++;

    // Exact LoL Buff Transfer: Blue & Red buffs transfer to killer; Baron & Elder expire on death
    if (killer.kind === 'hero') {
      if (v.blueBuff > 0) killer.blueBuff = Math.max(killer.blueBuff, BLUE_BUFF_TICKS);
      if (v.redBuff > 0) killer.redBuff = Math.max(killer.redBuff, RED_BUFF_TICKS);
    }
    const lostBaron = v.baronBuff > 0;
    v.blueBuff = v.redBuff = v.baronBuff = v.elderBuff = 0;
    if (lostBaron) v.rebuild();
    v.redBurn = v.elderBurn = 0;

    if (killer.kind !== 'hero') return; // Executed!
    if (fbGold) this.firstBlood = true;
    killer.kills++;
    killer.deathStreak = 0;
    if (killer.alive) killer.spree++;

    const fighters = this.heroes.filter(
      (p) => p.team === killer.team && this.tick - v.damageLog[p.id] < ASSIST_WINDOW,
    );
    const helpers = this.heroes.filter(
      (p) =>
        p.team === killer.team &&
        p !== killer &&
        (fighters.includes(p) || fighters.some((a) => this.tick - a.aidLog[p.id] < ASSIST_WINDOW)),
    );
    const xpGroup = this.heroes.filter(
      (p) =>
        p.team === killer.team &&
        (p === killer || helpers.includes(p) || (p.alive && near(p, v, KILL_XP_RANGE))),
    );

    const killReward = baseGold + shutGold + fbGold;
    const assistPool = Math.min(150, Math.round(baseGold * 0.5));
    const baseKillXp = 90 + 50 * v.level;

    for (const p of xpGroup) {
      const isKiller = p === killer;
      const isHelper = helpers.includes(p);
      // Tristana W Rocket Jump resets immediately on champion kill or assist!
      if ((isKiller || isHelper) && p.hero === 'connie') p.cooldowns[1] = 0;
      const gold = isKiller ? killReward : isHelper ? Math.floor(assistPool / helpers.length) : 0;
      if (isHelper) p.assists++;
      const diffMult = Math.max(0.2, Math.min(2.0, 1 + 0.07 * (v.level - p.level)));
      const xpShare = Math.round((baseKillXp * diffMult) / xpGroup.length);
      this.grant(p, gold, xpShare);
      if (gold > 0) this.effect('gold', p, v, gold);
    }
  }

  private interrupt(u: Unit) {
    u.uncancellable = false;
    u.cancelAttack();
    u.queued = u.casting = undefined;
    u.recoverAt = -1;
    u.recall = 0;
    if (u.hero === 'bolton') {
      if (u.qChargeAt >= 0) this.cancelBoltonQ(u, true);
      if (u.rBarrageShots > 0) this.cancelBoltonR(u);
    }
  }

  private animate(u: Unit, windupTicks: number, recoveryTicks: number) {
    u.attackAt = this.tick;
    u.releaseAt = this.tick + windupTicks;
    u.recoverAt = u.releaseAt + recoveryTicks;
  }

  private strike(u: Unit, v: Unit) {
    if (
      u.attackMs > 0 ||
      u.casting ||
      u.winding !== -1 ||
      u.eSpinTicks > 0 ||
      u.stasis > 0 ||
      u.wBreathTicks > 0 ||
      u.qChargeAt >= 0 ||
      u.rBarrageShots > 0
    )
      return;
    u.winding = v.id;
    u.uncancellable =
      (u.hero === 'lancelot' && u.qEmpower > 0) ||
      (u.hero === 'masamune' && u.passiveReady > 0) ||
      (u.hero === 'azura' && u.notes > 0 && u.notesUntil > 0);
    u.dx = v.x - u.x;
    u.dz = v.z - u.z;
    const wTicks = u.windup;
    const recTicks = Math.max(2, Math.min(10, Math.round((u.intervalMs - u.windupMs) / STEP)));
    this.animate(u, wTicks, recTicks);
  }

  private rollCrit(u: Unit) {
    if (u.critChance <= 0) return false;
    if (u.critChance >= 100) return true;
    // Deterministic PRD crit accumulator (100% lockstep-safe!)
    u.critPrd += u.critChance * 10;
    if (u.critPrd >= 1000) {
      u.critPrd -= 1000;
      return true;
    }
    return false;
  }

  // Exact League of Legends basic attack release & orb-walking
  private advanceAttack(u: Unit) {
    const v = this.get(u.winding);
    if (
      !v?.alive ||
      v.stasis > 0 ||
      (!u.uncancellable && !near(u, v, u.effectiveRange + u.radius + v.radius + 90))
    ) {
      u.uncancellable = false;
      u.cancelAttack();
      return;
    }
    if (this.tick < u.releaseAt) return;
    u.winding = -1;
    u.uncancellable = false;
    const elapsedMs = (this.tick - u.attackAt) * STEP;
    u.attackMs = Math.max(STEP, u.intervalMs - elapsedMs);

    if (u.kind === 'tower') {
      u.chain = u.focus === v.id ? Math.min(3, u.chain + 1) : 0;
      u.focus = v.id;
    }

    // Akali reveals for 1s on attacking from Twilight Shroud
    this.revealAttacker(u);

    let dmg = u.basicDamage(v);
    let dmgType: DamageType = 'physical';
    let isCrit = false;

    if (u.kind === 'hero' && v.structure) {
      if (u.ap * 0.6 > u.bonusAd) dmgType = 'magic';
    } else if (u.kind === 'hero' && !v.structure) {
      isCrit = this.rollCrit(u);
      // Ashe does NOT deal normal crit spikes; crits double Frost slow while critChance scales Frost Shot damage
      if (u.hero === 'fee') {
        if (u.qActive === 0) {
          u.focusStacks = Math.min(4, u.focusStacks + 1);
          u.focusTimer = 4 * HZ;
        }
      } else if (isCrit) {
        dmg = Math.round(dmg * u.critDmg);
      }
    }

    const dist = Math.sqrt(dist2(u, v));
    const delay = u.projectile > 0 ? Math.max(1, Math.round((dist * HZ) / u.projectile)) : 0;
    this.effect('attack', u, v, delay);

    if (delay > 0) {
      this.shots.push({
        at: this.tick + delay,
        source: u,
        toId: v.id,
        damage: dmg,
        dmgType,
        crit: isCrit,
        onHit: u.kind === 'hero',
      });
    } else {
      this.landBasicHit(u, v, dmg, dmgType, isCrit, u.kind === 'hero');
    }
  }

  private landBasicHit(
    u: Unit,
    v: Unit,
    dmg: number,
    dmgType: DamageType,
    isCrit: boolean,
    onHit: boolean,
  ) {
    if (!v.alive || v.stasis) return;
    // Ashe Frost Shot
    if (onHit && u.hero === 'fee' && !v.structure) {
      this.applyFrost(u, v, isCrit);
    }

    // Garen Q Decisive Strike empower
    if (onHit && u.hero === 'lancelot' && u.qEmpower > 0) {
      u.qEmpower = 0;
      const r = Math.max(0, u.ranks[0] - 1);
      dmg += Math.round([30, 60, 90, 120, 150][r] + u.power * 0.5);
      if (!v.structure) this.applyCC(v, 'silence', Math.round(1.5 * HZ));
    }

    // Dead Man's Plate discharge
    if (onHit && !v.structure && u.deadmansStacks > 0 && hasPassive(u.items, 'deadmans')) {
      const frac = u.deadmansStacks / 100;
      dmg += Math.round((40 + u.baseAd) * frac);
      if (u.deadmansStacks >= 100) this.applyCC(v, 'slow', HZ, 50);
      u.deadmansStacks = 0;
    }

    // Allied Rift Herald Turret Headbutt Charge (2000 True Damage on first turret impact!)
    if (u.kind === 'minion' && u.troop === 'herald' && v.kind === 'tower' && !u.heraldCharged) {
      u.heraldCharged = true;
      u.hp = Math.max(1, Math.round(u.hp * 0.65));
      this.dealDamage(u, v, 2000, 'true', { pure: true });
      this.effect('heraldCharge', u, v, 2000);
      return;
    }

    this.dealDamage(u, v, dmg, dmgType, { basic: true, crit: isCrit });

    // Baron Nashor ranged acid splash (50% AoE damage around primary target)
    if (u.kind === 'monster' && u.monsterKind === 'baron' && v.kind === 'hero') {
      for (const other of this.heroes) {
        if (!other.alive || other.id === v.id || !near(v, other, 240)) continue;
        this.dealDamage(u, other, Math.round(dmg * 0.5), 'magic');
      }
    }

    // Crest of Cinders (Red Buff): basic attacks slow (10% ranged / 20% melee) & apply True Damage burn!
    if (onHit && u.kind === 'hero' && u.redBuff > 0 && !v.structure && v.alive) {
      const slowAmt = heroes[u.hero].projectile > 0 ? 10 : 20;
      this.applyCC(v, 'slow', 3 * HZ, slowAmt);
      v.redBurn = 3 * HZ;
      v.redBurnFrom = u.id;
      v.redBurnDmg = Math.round(4 + u.level * 1.6);
    }

    if (!onHit || !u.alive) return;

    // Phage / Stridebreaker MS on hit
    if (hasPassive(u.items, 'phage') || hasPassive(u.items, 'stridebreaker')) {
      u.msBuffFlat = Math.max(u.msBuffFlat, u.projectile > 0 ? 10 : 20);
      u.msBuffFlatUntil = Math.max(u.msBuffFlatUntil, this.tick + 2 * HZ);
    }

    // Stridebreaker Cleave AoE (40% AD to nearby enemies)
    if (!v.structure && hasPassive(u.items, 'stridebreaker')) {
      const cleave = Math.round(u.power * 0.4);
      for (const other of this.units) {
        if (!other.alive || other.team === u.team || other.structure || other.id === v.id) continue;
        if (!near(v, other, 350)) continue;
        this.dealDamage(u, other, cleave, 'physical');
      }
    }

    // Spend on-hit charges even when the physical hit was lethal. dealDamage
    // ignores any remaining bonus damage once the target has died.
    // Akali Passive Swinging Kama empowered AA
    if (u.hero === 'masamune' && u.passiveReady > 0 && !v.structure) {
      u.passiveReady = 0;
      const bonus = Math.round(35 + ((u.level - 1) * 147) / 17 + u.bonusAd * 0.6 + u.ap * 0.55);
      this.dealDamage(u, v, bonus, 'magic');
    }

    // Seraphine Harmony Notes consumption
    if (u.hero === 'azura' && u.notes > 0 && u.notesUntil > this.tick) {
      const noteDmg = Math.round(4 + ((u.level - 1) * 21) / 17 + u.ap * 0.04);
      const totalNotes = Math.round(noteDmg * (1 + (u.notes - 1) * 0.25));
      u.notes = 0;
      this.dealDamage(u, v, totalNotes, 'magic');
    }

    // Tristana E Explosive Charge stacking on basic attacks (works on units AND turrets!)
    if (u.hero === 'connie') {
      this.addExplosiveStack(u, v);
    }

    // Ornn Passive Brittle detonation on basic attack (bonus % max HP magic dmg + 150u knockback!)
    if (u.hero === 'leif' && v.brittle > 0 && !v.structure && v.alive) {
      this.procBrittle(u, v, u);
    }

    // Olaf E cooldown refund on basic attacks (-1s, -2s vs monsters) & R Ragnarok extension vs champions!
    if (u.hero === 'hogan') {
      if (u.cooldowns[2] > 0) {
        u.cooldowns[2] = Math.max(0, u.cooldowns[2] - (v.kind === 'monster' ? 2 * HZ : HZ));
      }
      if (v.kind === 'hero' && u.ragTicks > 0) {
        u.ragTicks = Math.max(u.ragTicks, Math.round(2.5 * HZ));
        u.unstoppable = Math.max(u.unstoppable, u.ragTicks);
      }
    }

    // Xerath Passive Mana Surge: every 16s restores 30..195 Mana on AA (doubled vs enemy champions!)
    if (u.hero === 'bolton' && u.manaSurgeCd === 0) {
      const baseRestore = Math.round(30 + ((u.level - 1) * 165) / 17);
      const restore = v.kind === 'hero' ? baseRestore * 2 : baseRestore;
      u.mana = Math.min(u.resourceMax, u.mana + restore);
      u.manaSurgeCd = 16 * HZ;
    }

    // Lich Bane Spellblade
    if (
      u.spellbladeUntil > this.tick &&
      u.spellbladeCd === 0 &&
      hasPassive(u.items, 'spellblade')
    ) {
      u.spellbladeUntil = 0;
      u.spellbladeCd = Math.round(1.5 * HZ);
      const sb = Math.round(u.baseAd * 0.75 + u.ap * 0.4);
      this.dealDamage(u, v, sb, 'magic');
    }

    // Recurve Bow (+15 magic on-hit) & Ardent Censer (+20 magic on-hit)
    if (!v.structure) {
      const onHitMagic = (hasPassive(u.items, 'recurve') ? 15 : 0) + (u.ardentUntil > 0 ? 20 : 0);
      if (onHitMagic > 0) this.dealDamage(u, v, onHitMagic, 'magic');
    }

    // Kraken Slayer (every 3rd attack deals 150-200 + up to 50% missing HP physical damage)
    if (!v.structure && hasPassive(u.items, 'kraken')) {
      u.krakenHits = (u.krakenHits + 1) % 3;
      if (u.krakenHits === 0) {
        const base = 150 + ((u.level - 1) * 50) / 17;
        const missingMult = 1 + 0.5 * ((v.max - v.hp) / Math.max(1, v.max));
        this.dealDamage(u, v, Math.round(base * missingMult), 'physical');
      }
    }
  }

  private botBuild(u: Unit) {
    smartBotBuild(this, u);
  }
  botMove(u: Unit, dest: Point) {
    if (u.hero === 'bolton' && u.rBarrageShots > 0) this.cancelBoltonR(u);
    this.move(u, steerAroundHazards(this, u, dest), true);
  }
  botMarch(u: Unit, back = false, lane = u.lane) {
    this.botMove(u, this.marchPoint(u, back, lane));
  }
  botStrike(u: Unit, v: Unit) {
    this.strike(u, v);
  }
  botCast(u: Unit, index: number, point: Point) {
    this.cast(u, index, point);
  }
  botUseItem(u: Unit, slot: number) {
    return this.useItem(u, slot);
  }
  botRecall(u: Unit) {
    if (u.hero === 'bolton' && u.rBarrageShots > 0) this.cancelBoltonR(u);
    u.beginRecall();
  }
  botSmite(u: Unit, targetId: number) {
    return this.smite(u, targetId);
  }
  botLearn(u: Unit, index: number) {
    return this.learnSkill(u, index);
  }
  private update(u: Unit) {
    if (u.attackMs > 0) u.attackMs = Math.max(0, u.attackMs - STEP);
    if (u.stun > 0) u.stun--;
    if (u.root > 0) u.root--;
    if (u.silence > 0) u.silence--;
    if (u.charm > 0) u.charm--;
    if (u.stasis > 0) u.stasis--;
    if (u.grievous > 0) u.grievous--;
    if (u.frost > 0) u.frost--;
    if (u.armorShred > 0 && --u.armorShred === 0) u.armorShredPct = 0;
    if (u.mrShred > 0) u.mrShred--;
    if (u.brittle > 0 && --u.brittle === 0) u.brittleFrom = -1;
    if (u.unstoppable > 0) u.unstoppable--;
    if (u.cleaverUntil > 0 && this.tick >= u.cleaverUntil) {
      u.cleaverStacks = 0;
      u.cleaverUntil = 0;
    }
    u.tickSlows();

    // Structure updates: scaling turret AD, regen thresholds, Inhibitor & Nexus Turret respawn
    if (u.structure) {
      if (!u.alive && u.respawnStructure > 0) {
        if (--u.respawnStructure === 0) {
          u.hp = u.max;
          this.effect('spawn', u);
        }
        return;
      }
      if (!u.alive) return;
      if (this.tick % HZ === 0) {
        if (u.kind === 'tower') {
          // Exact LoL Turret AD scaling by game minute
          const mins = Math.floor(this.tick / (60 * HZ));
          if (u.tier === 1) u.power = Math.min(350, 182 + Math.max(0, mins - 1) * 16);
          else if (u.tier === 2 || u.tier === 3)
            u.power = Math.min(380, 195 + Math.max(0, mins - 1) * 14);
          else if (u.tier === 4) u.power = Math.min(305, 170 + Math.max(0, mins - 1) * 10);

          if (u.tier === 1 && this.tick === PLATING_END_TICK) u.plates = 0;

          // Inhibitor (3 HP/s) & Nexus Turret (6 HP/s) regenerate up to next 1/3 threshold
          if ((u.tier === 3 || u.tier === 4) && u.hp < u.max) {
            const first = Math.ceil(u.max / 3),
              second = Math.ceil((u.max * 2) / 3);
            const cap = u.hp <= first ? first : u.hp <= second ? second : u.max;
            u.hp = Math.min(cap, u.hp + (u.tier === 4 ? 6 : 3));
          }
        } else if (u.kind === 'inhibitor' && u.hp < u.max && this.tick - u.lastHit > 5 * HZ) {
          u.hp = Math.min(u.max, u.hp + 15);
        } else if (u.kind === 'core' && u.hp < u.max && this.tick - u.lastHit > 5 * HZ) {
          u.hp = Math.min(u.max, u.hp + 20);
        }
      }
      return;
    }

    // Red buff also applies to minions and neutral monsters.
    if (u.redBurn > 0) {
      u.redBurn--;
      if (u.alive && u.redBurn % HZ === 0) {
        const src = this.get(u.redBurnFrom);
        if (src) this.dealDamage(src, u, u.redBurnDmg, 'true');
      }
    }
    if (u.kind !== 'hero') return;

    // Champion timers & buffs
    let needRebuild = false;
    if (u.guard > 0 && --u.guard === 0) u.shield = 0;
    if (u.msBuff > 0 && --u.msBuff === 0) u.msBuffPct = 0;
    if (u.msBuffFlatUntil > 0 && this.tick >= u.msBuffFlatUntil) {
      u.msBuffFlat = 0;
      u.msBuffFlatUntil = 0;
    }
    if (u.asBuff > 0 && --u.asBuff === 0) {
      u.asBuffPct = 0;
      needRebuild = true;
    }
    if (u.tenacityBuff > 0 && --u.tenacityBuff === 0) {
      u.tenacityBuffPct = 0;
      needRebuild = true;
    }
    if (u.apBuffUntil > 0 && --u.apBuffUntil === 0) needRebuild = true;
    if (u.ardentUntil > 0 && --u.ardentUntil === 0) needRebuild = true;
    if (u.qActive > 0) u.qActive--;
    if (u.qEmpower > 0) u.qEmpower--;
    if (u.focusTimer > 0 && --u.focusTimer === 0) u.focusStacks = 0;
    if (u.passiveReady > 0) u.passiveReady--;
    if (u.spellbladeCd > 0) u.spellbladeCd--;
    if (u.revvedCd > 0) u.revvedCd--;
    if (u.notesUntil > 0 && this.tick >= u.notesUntil) u.notes = 0;
    if (u.shroudUntil > 0 && this.tick >= u.shroudUntil) {
      u.shroudUntil = 0;
      u.mana = Math.min(u.resourceMax, u.mana);
    }
    if (u.chronoReviveAt > 0 && this.tick >= u.chronoReviveAt) {
      u.chronoReviveAt = 0;
      if (u.alive) {
        const gain = Math.max(0, Math.min(u.max, u.chronoReviveHp) - u.hp);
        u.hp = Math.min(u.max, Math.max(u.hp, u.chronoReviveHp));
        if (gain > 0) {
          if (u.hero === 'hogan') needRebuild = true;
          this.effect('heal', this.get(u.chronoFrom) ?? u, u, gain).revive = true;
        }
      }
      u.chronoReviveHp = 0;
    }
    if (u.hero === 'leif') {
      u.canForge = u.alive && this.tick - u.lastHeroHit >= 4 * HZ && !u.casting;
    }
    if (u.hero === 'hogan' && u.ragTicks > 0 && --u.ragTicks === 0) {
      u.ragRank = 0;
      needRebuild = true;
    }
    if (u.hero === 'bolton') {
      if (u.manaSurgeCd > 0) u.manaSurgeCd--;
      if (u.qChargeAt >= 0 && this.tick - u.qChargeAt >= BOLTON_Q_HOLD_TICKS) {
        this.cancelBoltonQ(u, true);
      }
      if (u.rBarrageShots > 0 && this.tick >= u.rBarrageUntil) {
        this.cancelBoltonR(u);
      }
    }
    // Zilean Passive — Time in a Bottle: passively store XP and auto-impart to nearby out-of-combat ally to level up!
    if (u.hero === 'yan' && u.alive) {
      if (u.bottleCd > 0) u.bottleCd--;
      if (this.tick % (5 * HZ) === 0) {
        const per5 = u.level >= 18 ? 120 : u.level >= 16 ? 60 : u.level >= 11 ? 50 : u.level >= 6 ? 35 : 20;
        u.bottleXp += per5;
      }
      if (u.bottleCd === 0 && u.bottleXp >= 10 && this.tick - u.lastHeroHit >= 5 * HZ) {
        const stored = Math.floor(u.bottleXp / 10);
        const ally = this.heroes.find(
          (a) =>
            a.alive &&
            a.team === u.team &&
            a !== u &&
            a.level < LEVEL_CAP &&
            this.tick - a.lastHeroHit >= 5 * HZ &&
            near(u, a, 1000) &&
            xpToNext(a.level) - a.xp <= stored,
        );
        if (ally) {
          const need = xpToNext(ally.level) - ally.xp;
          u.bottleXp -= need * 10;
          u.bottleCd = 120 * HZ;
          this.grant(ally, 0, need);
          this.grant(u, 0, need);
        }
      }
    }
    // Ornn W — Bellows Breath: 0.75s (15 ticks) Unstoppable forward march breathing 5 ticks of molten flame + Brittle!
    if (u.alive && u.stasis === 0 && u.wBreathTicks > 0) {
      const elapsed = 15 - u.wBreathTicks;
      u.wBreathTicks--;
      const dir = pt(u.x + u.wBreathDx, u.z + u.wBreathDz);
      const stepPt = clearTrees(towards(u, dir, Math.round(200 / HZ)), u.team);
      u.dx = u.wBreathDx;
      u.dz = u.wBreathDz;
      u.x = stepPt.x;
      u.z = stepPt.z;
      if (elapsed % 3 === 2) {
        const finalTick = elapsed === 14;
        const r = Math.max(0, u.ranks[1] - 1);
        const totalPct = [0.12, 0.13, 0.14, 0.15, 0.16][r];
        const minTotal = [80, 130, 180, 230, 280][r];
        const monsterCap = [155, 180, 205, 230, 255][r];
        const baseAngle = Math.atan2(u.wBreathDz, u.wBreathDx);
        for (const v of this.units) {
          if (!v.alive || v.stasis || v.team === u.team || v.structure) continue;
          const dist = Math.sqrt(dist2(u, v));
          if (dist > 500 + v.radius) continue;
          const ang = Math.atan2(v.z - u.z, v.x - u.x);
          const diff = Math.abs(Math.atan2(Math.sin(ang - baseAngle), Math.cos(ang - baseAngle)));
          if (diff > 0.52) continue;
          let raw = Math.max(minTotal, v.max * totalPct);
          if (v.kind === 'monster') raw = Math.min(monsterCap, raw);
          this.dealDamage(u, v, Math.round(raw / 5), 'magic', { spell: true });
          if (finalTick && v.alive) {
            v.brittle = Math.max(v.brittle, 3 * HZ);
            v.brittleFrom = u.id;
          }
        }
      }
    }

    for (let i = 0; i < 4; i++) if (u.cooldowns[i] > 0) u.cooldowns[i]--;
    for (let i = 0; i < u.itemCds.length; i++) if (u.itemCds[i] > 0) u.itemCds[i]--;

    // Smite charges (max 2, 90s recharge, 15s between casts)
    if (u.smiteCd > 0) u.smiteCd--;
    if (u.smiteCharges < 2) {
      if (u.smiteRecharge <= 0) u.smiteRecharge = SMITE_RECHARGE;
      else if (--u.smiteRecharge <= 0) {
        u.smiteCharges++;
        if (u.smiteCharges < 2) u.smiteRecharge = SMITE_RECHARGE;
      }
    }

    // Jungle & Epic Buff timers + Red/Elder DoT burn ticks
    if (u.blueBuff > 0) u.blueBuff--;
    if (u.redBuff > 0) u.redBuff--;
    if (u.baronBuff > 0 && --u.baronBuff === 0) needRebuild = true;
    if (u.elderBuff > 0) u.elderBuff--;
    if (u.elderBurn > 0) {
      u.elderBurn--;
      if (u.alive && u.elderBurn % HZ === 0) {
        const src = this.get(u.elderBurnFrom);
        const dmg = Math.round(25 + (this.tick / (60 * HZ)) * 2.5);
        if (src) this.dealDamage(src, u, dmg, 'true', { elderTick: true });
      }
    }

    // Ashe E Hawkshot charge recharge
    if (u.hero === 'fee' && u.ranks[2] > 0 && u.eCharges < 2) {
      if (--u.eRecharge <= 0) {
        u.eCharges++;
        if (u.eCharges < 2) u.eRecharge = u.rechargeTicks(2);
      }
    }

    // World Atlas support quest charges (1 charge every 20s, max 3)
    if (hasPassive(u.items, 'worldAtlas') && u.supportCharges < 3) {
      if (--u.supportChargeTimer <= 0) {
        u.supportCharges++;
        if (u.supportCharges < 3) u.supportChargeTimer = 20 * HZ;
      }
    }

    // Seraphine W delayed missing-HP AoE heal
    if (u.alive && u.wHealTimer > 0 && --u.wHealTimer === 0) {
      const allies = this.heroes.filter((a) => a.alive && a.team === u.team && near(u, a, 800));
      const pct = u.wHealPct * allies.length;
      for (const ally of allies) {
        const missing = Math.max(0, ally.max - ally.hp);
        this.healUnit(u, ally, Math.round(missing * pct));
      }
    }

    // Garen E Judgment spinning damage ticks
    if (u.alive && u.stasis === 0 && u.eSpinTicks > 0) {
      const elapsed = 3 * HZ - u.eSpinTicks;
      u.eSpinTicks--;
      // Distribute the exact number of spins over the channel without rounding the interval.
      if ((elapsed * u.eSpinCount) % (3 * HZ) < u.eSpinCount) {
        const baseSpin = skillDamage(heroes.lancelot.skills[2], u.ranks[2], u.level, u.power);
        const inRange = this.units.filter(
          (v) =>
            v.alive && !v.stasis && v.team !== u.team && !v.structure && near(u, v, 325 + v.radius),
        );
        let nearest: Unit | undefined;
        let lowD = Infinity;
        for (const v of inRange) {
          const d = dist2(u, v);
          if (d < lowD) {
            lowD = d;
            nearest = v;
          }
        }
        const spinCrit = this.rollCrit(u);
        for (const v of inRange) {
          let dmg = baseSpin * (v === nearest ? 1.25 : 1);
          if (spinCrit) dmg *= 1.4;
          this.dealDamage(u, v, Math.round(dmg), 'physical', { spell: true, crit: spinCrit });
          u.eSpinHits[v.id] = (u.eSpinHits[v.id] ?? 0) + 1;
          if (u.eSpinHits[v.id] >= 6) {
            v.armorShred = Math.max(v.armorShred, 6 * HZ);
            v.armorShredPct = Math.max(v.armorShredPct, 25);
          }
        }
        this.effect('spin', u, u, 325);
      }
      if (u.eSpinTicks === 0) u.eSpinHits = {};
    }

    if (needRebuild) u.rebuild();

    // Exact League of Legends Jungle Companion (Scorchclaw Pup) 1/sec AoE monster burn + sustain heal!
    if (u.alive && this.tick % HZ === 0 && hasPassive(u.items, 'junglePet')) {
      const petDmg = Math.round(
        18 + u.level * 4 + u.bonusAd * 0.12 + u.ap * 0.14 + u.stats.hp * 0.04,
      );
      let hitAny = false;
      for (const m of this.units) {
        if (m.kind !== 'monster' || !m.alive || !near(u, m, 520)) continue;
        if (this.tick - m.damageLog[u.id] > 4 * HZ && m.aggro !== u.id) continue;
        hitAny = true;
        this.dealDamage(u, m, petDmg, 'magic', { spell: true });
      }
      if (hitAny) this.healUnit(u, u, Math.round(16 + u.level * 2));
    }

    // Exact League of Legends passive gold (20.4g/10s starting at 1:50 + item gp10)
    if (this.tick % HZ === 0) {
      let tenths = u.stats.gp10;
      const elapsed = this.tick / HZ - PASSIVE_GOLD_START;
      if (elapsed >= 0) {
        // Difference the cumulative payouts so 20.4 tenths/s never rounds down to 20.
        tenths +=
          Math.floor(((elapsed + 1) * PASSIVE_GOLD_PER_10S) / 10) -
          Math.floor((elapsed * PASSIVE_GOLD_PER_10S) / 10);
      }
      if (tenths > 0) {
        const before = u.gold;
        u.goldTenths += tenths;
        u.earned += u.gold - before;
      }
    }

    if (u.bot && (u.points || (u.canShop && (this.tick === 1 || this.tick % HZ === 0)))) {
      this.botBuild(u);
    }

    const potion = u.potionTicks > 0;
    if (potion) u.potionTicks--;
    const endurance = u.doransShieldTicks > 0;
    if (endurance) u.doransShieldTicks--;

    // Respawn handling
    if (!u.alive) {
      if (--u.respawn > 0) return;
      u.hp = u.max;
      u.mana = u.resourceMax;
      u.damageLog.fill(-1000);
      u.aidLog.fill(-1000);
      u.retreat = false;
      u.aiGoal = 0;
      u.aiLane = -1;
      u.aiStance = 2;
      u.aiStanceTick = -1000;
      u.aiFocusId = -1;
      u.aiFocusUntil = -1000;
      u.aiCommitKind = 0;
      u.aiCommitUntil = -1000;
      u.aiTurnUntil = -1000;
      u.vx = 0;
      u.vz = 0;
      u.wp = 1;
      u.shield = u.overShield = u.guard = u.stun = u.root = u.silence = u.charm = u.stasis = 0;
      u.brittle = u.unstoppable = u.wBreathTicks = u.ragTicks = u.ragRank = 0;
      u.chronoUntil = u.chronoReviveAt = u.chronoReviveHp = 0;
      u.qChargeAt = -1;
      u.rBarrageShots = u.rBarrageUntil = 0;
      u.brushRevealUntil = 0;
      u.clearSlows();
      u.eSpinTicks = 0;
      u.rebuild();
      Object.assign(u, this.spawn(u.id));
      this.effect('spawn', u);
      return;
    }

    // Recall completion (8.0s channel)
    if (u.recall > 0 && --u.recall === 0) {
      Object.assign(u, this.spawn(u.id));
      u.wp = 1;
      if (u.bot) this.botBuild(u);
      this.effect('recall', u);
    }

    // Fountain & Base HP5/MP5/Energy/Potion/Passive Regen (evaluated cleanly every 0.5s = 10 ticks)
    if (this.tick % 10 === 0) {
      const h = heroes[u.hero];
      if (u.inFountain) {
        const prevHp = u.hp;
        u.hp = Math.min(u.max, u.hp + Math.ceil(u.max * 0.052)); // 10.4%/s
        if (u.hero === 'hogan' && u.hp !== prevHp) u.rebuild();
        if (h.resource !== 'none')
          u.mana = Math.min(u.resourceMax, u.mana + Math.ceil(u.resourceMax * 0.062)); // 12.4%/s
      } else {
        // Base HP5 regen + Garen Perseverance + Health Potion + Doran's Shield
        let hpPerHalf = u.hp5 / 10;
        if (u.hero === 'lancelot' && this.tick - u.lastHeroHit >= 8 * HZ) {
          const pct = 0.015 + ((u.level - 1) * 0.086) / 17; // 1.5%..10.1% per 5s
          hpPerHalf += (u.max * pct) / 10;
        }
        if (potion) hpPerHalf += 4; // 8 HP/s = 120 over 15s
        if (h.resource !== 'mana' && hasPassive(u.items, 'doransRing')) hpPerHalf += 0.275;
        // Crest of Cinders (Red Buff): out-of-combat HP regeneration
        if (u.redBuff > 0 && this.tick - u.lastHeroHit >= 5 * HZ) {
          hpPerHalf += u.max * (0.004 + u.level * 0.0008);
        }
        // Ocean Drake permanent team missing-HP regen
        if (u.teamOcean > 0 && u.hp < u.max) {
          hpPerHalf += (u.max - u.hp) * (0.0025 * u.teamOcean);
        }
        if (endurance) {
          const missingMult = 1 + (u.max - u.hp) / Math.max(1, u.max);
          hpPerHalf += 1.6 * missingMult;
        }
        if (u.grievous > 0) hpPerHalf *= 0.6;
        u.hpRegenFrac += Math.round(hpPerHalf * 10);
        const addHp = Math.floor(u.hpRegenFrac / 10);
        if (addHp > 0) {
          u.hpRegenFrac -= addHp * 10;
          u.hp = Math.min(u.max, u.hp + addHp);
          if (u.hero === 'hogan') u.rebuild();
        }

        // Base MP5 / Energy regen + Doran's Ring + Blue Buff + Jungle Companion
        const inJungle =
          Math.abs(Math.abs(u.x) - 6200) > 650 &&
          Math.abs(Math.abs(u.z) - 6200) > 650 &&
          Math.abs(u.x + u.z) > 900;
        const petRegen = inJungle && hasPassive(u.items, 'junglePet');
        if (h.resource === 'energy') {
          u.mana = Math.min(
            u.resourceMax,
            u.mana + 5 + (u.blueBuff > 0 ? 3 : 0) + (petRegen ? 3 : 0),
          );
        } else if (h.resource === 'mana') {
          let mpPerHalf = u.mp5 / 10;
          if (hasPassive(u.items, 'doransRing')) mpPerHalf += 0.625; // 1.25 Mana/s
          if (u.blueBuff > 0) mpPerHalf += 2.5 + u.maxMana * 0.005; // +5/s + 1% maxMana/s
          if (petRegen) mpPerHalf *= 2;
          u.manaRegenFrac += Math.round(mpPerHalf * 10);
          const addMp = Math.floor(u.manaRegenFrac / 10);
          if (addMp > 0) {
            u.manaRegenFrac -= addMp * 10;
            u.mana = Math.min(u.maxMana, u.mana + addMp);
          }
        }
      }
    }
  }

  blockingBuilding(u: Unit, dest: Point): Unit | undefined {
    for (const t of this.buildings) {
      if (!t.alive || !near(t, u, t.radius + 220)) continue;
      const r = t.radius + u.pathRadius + 20;
      if (!near(dest, t, r) && segmentHits(u, dest, t, r)) return t;
    }
  }

  private move(u: Unit, dest: Point, botOrder = false) {
    if (u.root > 0 || u.stasis > 0) return;
    let aim = dest;
    const t = this.blockingBuilding(u, dest);
    if (t) {
      const r = t.radius + u.pathRadius + 20;
      const x = dest.x - u.x,
        z = dest.z - u.z;
      const aimLen = length(x, z) || 1;
      const side = x * (u.z - t.z) - z * (u.x - t.x);
      // Near dead-center, preserve current travel side so heroes never flip left/right mid-pass.
      const chooseLeft =
        Math.abs(side) > aimLen * 24
          ? side > 0
          : u.dx || u.dz
            ? -z * u.dx + x * u.dz >= 0
            : u.id % 2 === 1;
      const perp = chooseLeft ? pt(-z, x) : pt(z, -x);
      const edge = towards(pt(0, 0), perp, r + 52, true);
      aim = pt(t.x + edge.x, t.z + edge.z);
    }
    // Smooth forward-biased local steering around blocking minions & champions (skipped when Ghosted!)
    // Combines all nearby blockers ahead into a gentle lateral curve instead of snapping 90 deg to one unit,
    // eliminating left-right-left-right spinning when walking through allied minion waves.
    if (!t && !u.ghosted && (u.kind === 'hero' || u.target >= 0)) {
      const dx = aim.x - u.x,
        dz = aim.z - u.z;
      const aimLen = Math.sqrt(dx * dx + dz * dz);
      if (aimLen > 14) {
        const ux = dx / aimLen,
          uz = dz / aimLen;
        const look = Math.min(aimLen, 175);
        let latPush = 0;
        for (const v of this.units) {
          if (!v.alive || v.structure || v.stasis > 0 || v.id === u.id || v.ghosted) continue;
          if (v.id === u.target) continue;
          if (Math.abs(u.x - v.x) > 195 || Math.abs(u.z - v.z) > 195) continue;
          if (v.team !== u.team && v.invis && !this.revealedByTurret(u.team, v)) continue;
          const rx = v.x - u.x,
            rz = v.z - u.z;
          const fwd = rx * ux + rz * uz;
          if (fwd <= -12 || fwd > look) continue;
          const r = u.pathRadius + v.pathRadius + 18;
          if (near(aim, v, r * 0.85)) continue;
          // Signed lateral offset of blocker relative to left normal (-uz, ux)
          const lat = -uz * rx + ux * rz;
          const absLat = Math.abs(lat);
          if (absLat >= r) continue;
          const weight = (1 - absLat / r) * (1 - Math.max(0, fwd) / (look + 30));
          // Steer opposite to blocker's side; for dead-ahead blockers keep current heading side!
          let sign: number;
          if (absLat > 16) sign = lat > 0 ? -1 : 1;
          else if (u.dx || u.dz) sign = -uz * u.dx + ux * u.dz >= 0 ? 1 : -1;
          else sign = u.id % 2 ? 1 : -1;
          latPush += sign * weight;
        }
        if (Math.abs(latPush) > 0.04) {
          // Cap lateral deflection to ~48 deg so units curve smoothly forward and never flip backward!
          const clampedLat = Math.max(-1.1, Math.min(1.1, latPush * 1.15));
          const sx = ux - uz * clampedLat;
          const sz = uz + ux * clampedLat;
          const stepLook = Math.min(aimLen, 160);
          aim = pt(u.x + Math.round(sx * stepLook), u.z + Math.round(sz * stepLook));
        }
      }
    }
    const p = clearTrees(towards(u, aim, u.distancePerTick), u.team);
    if (botOrder && holdBotTurn(u, p, this.tick)) return;
    const moved = length(p.x - u.x, p.z - u.z);
    if (moved > 0 && u.kind === 'hero' && hasPassive(u.items, 'deadmans')) {
      u.deadmansStacks = Math.min(100, u.deadmansStacks + 2);
    }
    if (moved >= 2) {
      u.dx = p.x - u.x;
      u.dz = p.z - u.z;
    }
    u.x = p.x;
    u.z = p.z;
  }

  private revealedByTurret(team: number, u: Unit) {
    return this.towers.some((t) => t.alive && t.team === team && near(t, u, TURRET_TRUE_SIGHT));
  }

  private targetFor(u: Unit, reach: number, enemyMinions?: Unit[]) {
    let best: Unit | undefined,
      low = Infinity;
    const check = (v: Unit) => {
      if (v.team === u.team || !v.alive || v.stasis > 0) return;
      // Lane minions and turrets never target neutral jungle monsters!
      if (v.kind === 'monster' && u.kind !== 'hero') return;
      if (!near(u, v, reach + u.radius + v.radius)) return;
      if (v.invis && !this.revealedByTurret(u.team, v)) return;
      if (u.team < 2 && !this.visible(u.team, v)) return;
      if (v.structure && this.locked(v)) return;
      const distance = dist2(u, v);
      let score = distance;
      if (v.id === u.aggro && this.tick < u.angryUntil) score -= 4500000;
      // Exact LoL Turret priority: Siege > Melee > Caster > Champion (unless champion aggro)
      if (u.kind === 'tower' && v.kind === 'minion') {
        score -=
          v.troop === 'super' || v.troop === 'siege'
            ? 2800000
            : v.troop === 'melee'
              ? 2400000
              : 2000000;
      }
      if (
        u.kind === 'hero' &&
        v.kind === 'minion' &&
        v.hp <= this.lastHitDamage(u, v) &&
        near(u, v, u.effectiveRange + u.radius + v.radius)
      )
        score -= 900000;
      if (u.kind === 'hero' && v.kind === 'hero') score -= 220000;
      if (u.siege && v.structure) score -= 1200000;
      if (
        u.kind === 'hero' &&
        v.kind === 'core' &&
        near(u, v, u.effectiveRange + u.radius + v.radius)
      )
        score -= 2200000;
      if (v.id === u.target) score -= 90000;
      if (score < low) {
        low = score;
        best = v;
      }
    };
    if (enemyMinions) {
      for (const v of enemyMinions) check(v);
      for (const v of this.heroes) check(v);
      if (u.kind !== 'tower') for (const v of this.buildings) check(v);
    } else {
      for (const v of this.units) check(v);
    }
    return best;
  }

  private player(u: Unit) {
    if (u.hold) return;
    if (u.attackMove && u.eSpinTicks === 0) {
      const enemy = this.targetFor(u, u.effectiveRange);
      if (enemy) {
        this.strike(u, enemy);
        return;
      }
    }
    if (u.walk.x || u.walk.z) {
      this.move(u, pt(u.x + 100 * u.walk.x, u.z + 100 * u.walk.z));
      return;
    }
    const next = u.path[0];
    if (next) {
      this.move(u, next);
      if (near(u, next, 12)) u.path.shift();
      return;
    }
    const foe = this.get(u.target);
    if (foe?.alive && foe.stasis === 0 && this.visible(u.team, foe)) {
      if (near(u, foe, u.effectiveRange + u.radius + foe.radius)) {
        if (u.eSpinTicks === 0) this.strike(u, foe);
      } else {
        if (!u.chase.length || !near(u.chase[u.chase.length - 1], foe, 140))
          u.chase = findPath(u, foe, u.team);
        this.move(u, u.chase[0]);
        if (near(u, u.chase[0], 14)) u.chase.shift();
      }
      return;
    }
    u.target = -1;
    if (u.eSpinTicks === 0) {
      const v = this.targetFor(u, u.effectiveRange);
      if (v) this.strike(u, v);
    }
  }

  private marchPoint(u: Unit, back = false, lane = u.lane) {
    const point = (i: number) => routePoint(u.team, lane, i);
    if (back) {
      if (u.wp > 1 && near(u, point(u.wp - 1), 240)) u.wp--;
      return point(u.wp - 1);
    }
    if (u.wp < LANE_LAST && near(u, point(u.wp), 240)) u.wp++;
    return point(u.wp);
  }

  private auto(u: Unit, cache: AiCache) {
    if (u.kind === 'core' || u.kind === 'inhibitor') return;
    if (u.kind === 'monster') {
      this.stepMonster(u);
      return;
    }
    if (u.kind === 'hero') {
      stepBot(this, cache, u);
      return;
    }
    const v = this.targetFor(u, u.kind === 'tower' ? u.range : 620, cache.teamMinions[1 - u.team]);
    u.target = v?.id ?? -1;
    if (u.kind === 'tower' && !v) u.focus = -1;
    if (!u.structure) {
      if (!v) {
        this.move(u, this.marchPoint(u));
        return;
      }
      if (!near(u, v, u.effectiveRange + u.radius + v.radius)) {
        this.move(u, v);
        return;
      }
    }
    if (v) this.strike(u, v);
  }

  private separate(dashingIds: Set<number>) {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive || u.structure || u.stasis > 0 || dashingIds.has(u.id)) continue;
      const uGhost = u.ghosted;
      const uAnchored = u.winding !== -1 || !!u.casting || u.recall > 0;
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const v = this.units[j];
        if (!v.alive || v.stasis > 0 || (!v.structure && j < i)) continue;
        // Exact LoL Ghosting: Garen E spin, Phantom Dancer, and active dashes pass through units (not structures!)
        if (!v.structure && (uGhost || v.ghosted || dashingIds.has(v.id))) continue;
        const r = u.pathRadius + v.pathRadius;
        if (Math.abs(u.x - v.x) >= r || Math.abs(u.z - v.z) >= r) continue;
        const d = dist2(u, v);
        if (d >= r * r) continue;
        const n = Math.sqrt(d) || 1;
        const overlap = Math.min(18, r - n);
        let uShare = 1;
        let vShare = 0;
        if (!v.structure) {
          const vAnchored = v.winding !== -1 || !!v.casting || v.recall > 0;
          if (uAnchored && !vAnchored) {
            uShare = 0.2;
            vShare = 0.8;
          } else if (!uAnchored && vAnchored) {
            uShare = 0.8;
            vShare = 0.2;
          } else if (u.kind === 'hero' && v.kind === 'minion') {
            uShare = 0.35;
            vShare = 0.65;
          } else if (u.kind === 'minion' && v.kind === 'hero') {
            uShare = 0.65;
            vShare = 0.35;
          } else {
            uShare = 0.5;
            vShare = 0.5;
          }
        }
        const dirX = d ? u.x - v.x : u.id < v.id ? 1 : -1;
        const dirZ = d ? u.z - v.z : 0;
        u.x += Math.round((dirX * overlap * uShare) / n);
        u.z += Math.round((dirZ * overlap * uShare) / n);
        if (!v.structure) {
          v.x -= Math.round((dirX * overlap * vShare) / n);
          v.z -= Math.round((dirZ * overlap * vShare) / n);
          clearTrees(v, v.team);
        }
      }
      clearTrees(u, u.team);
    }
  }

  step(frame: Frame) {
    if (this.winner !== -1) return;
    if (frame.tick !== this.tick) throw new Error('Out of order simulation frame');
    this.effects = [];
    if (this.tick === this.nextWaveTick) this.wave();
    this.tick++;
    this.updateCamps();

    for (const slot of frame.leavers) {
      const h = this.heroes[slot];
      h.stop();
      h.bot = true;
      let best = Infinity;
      for (let i = 1; i <= LANE_LAST; i++) {
        const d = dist2(h, routePoint(h.team, h.lane, i));
        if (d < best) {
          h.wp = i;
          best = d;
        }
      }
    }

    // Process Seraphine Echo delayed second casts
    this.echoes = this.echoes.filter((e) => {
      if (e.at > this.tick) return true;
      const u = this.get(e.unitId);
      if (u?.alive && u.stun === 0 && u.stasis === 0) this.resolve(u, e.cast, true);
      return false;
    });

    this.hasBaronBuff = this.heroes.some((h) => h.alive && h.baronBuff > 0);
    for (const u of this.units) this.update(u);
    for (const order of frame.orders) this.command(this.heroes[order.slot], order.command);

    // Snapshot positions to compute exact per-tick velocities (vx, vz) for deterministic skillshot prediction
    const nUnits = this.units.length;
    const prevX = new Int32Array(nUnits);
    const prevZ = new Int32Array(nUnits);
    for (let i = 0; i < nUnits; i++) {
      prevX[i] = this.units[i].x;
      prevZ[i] = this.units[i].z;
    }

    // Fountain Obelisk Laser: 1000 pure damage every 0.25s to enemy units diving Fountain
    if (this.tick % 5 === 0) {
      for (const team of [0, 1]) {
        const f = fountains[team];
        const source = this.cores[team];
        for (const v of this.units) {
          if (!v.alive || v.team === team || v.structure || !near(v, f, 650)) continue;
          this.dealDamage(source, v, 1000, 'true', { pure: true });
        }
      }
    }

    this.advanceDashes();
    this.advanceMissiles();
    this.advanceZonesAndThralls();

    this.shots = this.shots.filter((s) => {
      if (s.at > this.tick) return true;
      const to = this.get(s.toId);
      if (to?.alive) this.landBasicHit(s.source, to, s.damage, s.dmgType, s.crit, s.onHit);
      return false;
    });

    const aiCache = buildAiCache(this);
    planTeamMacro(this, aiCache);
    const dashingIds = new Set(this.dashes.map((d) => d.unitId));

    // Alternate initiative so both sides have identical first-strike fairness
    // A kill can spawn more units. Keep the same initiative order for this tick.
    const actingCount = this.units.length;
    for (let i = 0; i < actingCount; i++) {
      const u = this.units[this.tick % 2 ? i : actingCount - 1 - i];
      if (
        u.alive &&
        u.bot &&
        u.hero === 'hogan' &&
        (u.stun > 0 || u.charm > 0) &&
        u.stasis === 0 &&
        u.canCast(3, this.tick) &&
        aiCache.visibleEnemies[u.team].some((e) => near(u, e, 750))
      ) {
        this.cast(u, 3, u);
      }
      if (!u.alive || u.stun > 0 || u.stasis > 0 || u.recall > 0 || u.wBreathTicks > 0 || dashingIds.has(u.id)) continue;
      if (u.charm > 0) {
        const charmer = this.get(u.charmFrom);
        if (charmer?.alive) this.move(u, charmer);
        continue;
      }
      if (u.casting) {
        const movable = heroes[u.hero].skills[u.casting.index].movableCast;
        this.advanceCast(u, u.casting);
        if (!movable) continue;
      }
      if (u.winding !== -1) this.advanceAttack(u);
      if (u.winding !== -1) continue;
      if (u.bot) this.auto(u, aiCache);
      else if (u.rBarrageShots <= 0) this.player(u);
    }

    this.separate(dashingIds);
    for (let i = 0; i < nUnits; i++) {
      const u = this.units[i];
      if (!u.alive || u.structure) {
        u.vx = 0;
        u.vz = 0;
      } else {
        u.vx = u.x - prevX[i];
        u.vz = u.z - prevZ[i];
      }
    }
    let anySuper = false;
    this.units = this.units.filter((u) => {
      if ((u.kind !== 'minion' && u.kind !== 'monster') || u.alive) {
        if (u.kind === 'minion' && u.troop === 'super') anySuper = true;
        return true;
      }
      this.byId.delete(u.id);
      return false;
    });
    this.hasSuperMinion = anySuper;
  }

  // Include pending actions and timed effects so divergence is visible before
  // a delayed spell lands or a buff expires. Exclude presentation state.
  checksum() {
    let h = 2166136261;
    const add = (value: number) => {
      h = Math.imul(h ^ (value | 0), 16777619);
    };
    const text = (value: string) => {
      add(value.length);
      for (let i = 0; i < value.length; i++) add(value.charCodeAt(i));
    };
    const addCast = (c: Cast) => {
      for (const n of [c.index, c.a.x, c.a.z, c.b.x, c.b.z, c.targetId, c.castMs, c.range ?? 0])
        add(n);
      add(Number(!!c.echo));
      add(Number(!!c.recast));
    };
    add(this.tick);
    add(this.winner);
    add(this.nextId);
    add(this.nextEntityId);
    add(this.waveCount);
    add(this.nextWaveTick);
    add(Number(this.firstBlood));
    add(Number(this.firstTurret));
    add(this.drakes[0]);
    add(this.drakes[1]);
    add(this.barons[0]);
    add(this.barons[1]);
    add(this.soulTeam);
    add(this.drakeCount);
    for (const c of this.camps) {
      add(c.id);
      text(c.stage);
      text(c.element);
      add(Number(c.spawned));
      add(c.respawnAt);
      add(c.aliveIds.length);
      for (const id of c.aliveIds) add(id);
    }
    for (const team of [0, 1]) {
      for (let i = 0; i < 10; i++) {
        add(this.lastSeenTick[team][i]);
        add(this.lastSeenX[team][i]);
        add(this.lastSeenZ[team][i]);
      }
    }

    add(this.units.length);
    for (const u of this.units) {
      text(u.kind);
      text(u.hero);
      text(u.troop);
      text(u.monsterKind);
      text(u.monsterElement);
      for (const n of [
        u.id,
        u.x,
        u.z,
        u.dx,
        u.dz,
        u.vx,
        u.vz,
        u.team,
        u.range,
        u.radius,
        u.tier,
        u.troopGold,
        u.troopXp,
        u.wp,
        u.lane,
        u.aiGoal,
        u.aiLane,
        u.aiGoalX,
        u.aiGoalZ,
        u.aiPathTick,
        u.aiHawkTick,
        u.aiHysteresis,
        u.aiStance,
        u.aiStanceTick,
        u.aiFocusId,
        u.aiFocusUntil,
        u.aiCommitKind,
        u.aiCommitX,
        u.aiCommitZ,
        u.aiCommitUntil,
        u.aiTurnUntil,
        u.aiStrafeDir,
        u.aiStrafeUntil,
        u.intervalMs,
        u.windupMs,
        u.armor,
        u.ward,
        u.attackAt,
        u.releaseAt,
        Number(u.uncancellable),
        u.winding,
        u.aggro,
        u.angryUntil,
        u.focus,
        u.chain,
        u.lastHit,
        u.lastHeroHit,
        u.spree,
        u.deathStreak,
        u.earned,
        u.goldTenths,
        Number(u.hold),
        Number(u.attackMove),
        Number(!!u.casting),
        u.queued?.index ?? -1,
        u.queued?.x ?? 0,
        u.queued?.z ?? 0,
        u.bot ? 1 : 0,
        u.retreat ? 1 : 0,
        u.hp,
        u.max,
        u.power,
        u.baseAd,
        u.bonusAd,
        u.ap,
        u.speed,
        u.hpRegenFrac,
        u.manaRegenFrac,
        u.potionTicks,
        u.doransShieldTicks,
        u.tenacity,
        u.tenacityBuff,
        u.tenacityBuffPct,
        u.drUntil,
        u.apBuffUntil,
        u.ardentUntil,
        u.shield,
        u.overShield,
        u.guard,
        u.msBuff,
        u.msBuffPct,
        u.msBuffFlat,
        u.msBuffFlatUntil,
        u.asBuff,
        u.asBuffPct * 10,
        u.stun,
        u.root,
        u.silence,
        u.charm,
        u.charmFrom,
        u.stasis,
        u.grievous,
        u.slowTimers.size,
        u.slowPct,
        u.frost,
        u.armorShred,
        u.armorShredPct,
        u.mrShred,
        u.brittle,
        u.brittleFrom,
        u.unstoppable,
        u.brushRevealUntil,
        u.chronoUntil,
        u.chronoFrom,
        u.chronoRank,
        u.chronoReviveAt,
        u.chronoReviveHp,
        u.cleaverStacks,
        u.cleaverUntil,
        u.target,
        u.attackMs,
        u.respawn,
        u.respawnStructure,
        u.plates,
        u.bulwarkUntil,
        u.bulwarkStacks,
        u.mana,
        u.maxMana,
        u.level,
        u.xp,
        u.recall,
        u.walk.x,
        u.walk.z,
        u.kills,
        u.assists,
        u.deaths,
        u.cs,
        u.critPrd,
        u.critChance,
        u.krakenHits,
        u.spellbladeUntil,
        u.spellbladeCd,
        u.revvedCd,
        u.deadmansStacks,
        u.focusStacks,
        u.focusTimer,
        u.qActive,
        u.eCharges,
        u.eRecharge,
        u.qEmpower,
        u.courageStacks,
        u.eSpinTicks,
        u.eSpinCount,
        u.echoCount,
        u.notes,
        u.notesUntil,
        u.wHealTimer,
        Math.round(u.wHealPct * 1000),
        u.passiveReady,
        Number(u.invis),
        u.revealUntil,
        u.shroudUntil,
        u.markTarget,
        u.markUntil,
        u.r2ReadyAt,
        u.r2Until,
        u.clawId,
        Number(u.canForge),
        u.wBreathTicks,
        u.wBreathDx,
        u.wBreathDz,
        u.ramId,
        Number(u.ramRedirected),
        u.bottleXp,
        u.bottleCd,
        u.qThrowTick,
        u.ragTicks,
        u.ragRank,
        u.manaSurgeCd,
        u.qChargeAt,
        u.rBarrageShots,
        u.rBarrageUntil,
        u.rBarrageNext,
        u.rBarrageHits,
        u.rBarrageFired,
        u.supportCharges,
        u.supportChargeTimer,
        u.supportTier,
        u.supportGold,
        u.smiteCharges,
        u.smiteRecharge,
        u.smiteCd,
        u.jungleCamps,
        u.blueBuff,
        u.redBuff,
        u.baronBuff,
        u.elderBuff,
        u.redBurn,
        u.redBurnFrom,
        u.redBurnDmg,
        u.elderBurn,
        u.elderBurnFrom,
        u.teamInfernal,
        u.teamMountain,
        u.teamOcean,
        u.teamCloud,
        Number(u.teamSoul),
        u.campId,
        u.homeX,
        u.homeZ,
        u.leash,
        u.patience,
        Number(u.resetting),
        Number(u.heraldCharged),
        ...u.cooldowns,
        ...u.ranks,
        ...u.itemCds,
        u.items.length,
        ...u.items,
        ...u.aidLog,
        ...u.damageLog,
      ])
        add(n);
      for (const [pct, ticks] of u.slowTimers) {
        add(pct);
        add(ticks);
      }
      if (u.casting) addCast(u.casting);
      if (u.eSpinTicks > 0) {
        const hits = Object.entries(u.eSpinHits);
        add(hits.length);
        for (const [id, count] of hits) {
          add(Number(id));
          add(count);
        }
      }
      for (const path of [u.path, u.chase]) {
        add(path.length);
        for (const p of path) {
          add(p.x);
          add(p.z);
        }
      }
    }
    add(this.echoes.length);
    for (const e of this.echoes) {
      add(e.at);
      add(e.unitId);
      addCast(e.cast);
    }
    add(this.volleyHits.size);
    for (const [group, hits] of this.volleyHits) {
      add(group);
      add(hits.size);
      hits.forEach(add);
    }
    add(this.missiles.length);
    for (const m of this.missiles) {
      text(m.kind);
      add(m.id);
      add(m.fromId);
      add(m.team);
      add(m.rank);
      add(m.a.x);
      add(m.a.z);
      add(m.b.x);
      add(m.b.z);
      add(m.speed);
      add(m.radius);
      add(m.maxRange);
      add(m.groupId);
      add(m.head.x);
      add(m.head.z);
      add(m.traveled);
      add(m.targetId ?? -1);
      add(m.extra ?? 0);
      add(m.hit.size);
      m.hit.forEach(add);
    }
    add(this.zones.length);
    for (const z of this.zones) {
      text(z.kind);
      for (const n of [
        z.id,
        z.fromId,
        z.team,
        z.x,
        z.z,
        z.radius,
        z.until,
        z.nextTick,
        z.damage,
        z.slowPct,
        z.targetId,
        z.rank ?? 0,
        z.stacks ?? 0,
        z.readyAt ?? 0,
        z.centerDamage ?? 0,
        z.centerSlow ?? 0,
      ])
        add(n);
    }
    add(this.thralls.length);
    for (const th of this.thralls) {
      for (const n of [th.id, th.fromId, th.team, th.x, th.z, th.until, th.damage]) add(n);
    }
    add(this.dashes.length);
    for (const d of this.dashes) {
      text(d.kind);
      for (const n of [
        d.unitId,
        d.rank,
        d.targetId,
        d.speed,
        d.a.x,
        d.a.z,
        d.b.x,
        d.b.z,
        d.hit.size,
      ])
        add(n);
      d.hit.forEach(add);
    }
    add(this.shots.length);
    for (const s of this.shots) {
      text(s.dmgType);
      for (const n of [s.at, s.source.id, s.toId, s.damage, Number(s.crit), Number(s.onHit)])
        add(n);
    }
    return h >>> 0;
  }
}
