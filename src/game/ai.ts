import { HZ } from './commands';
import { heroes, skillDamage, type DamageType, type HeroId } from './heroes';
import {
  builds,
  gear,
  hasPassive,
  ITEM,
  openingItems,
  purchase,
  recommended,
  refund,
  SLOTS,
} from './items';
import {
  bases,
  clamp,
  dist2,
  findPath,
  fountains,
  groves,
  LANE_LAST,
  length,
  LIMIT,
  near,
  pt,
  routePoint,
  segmentHits,
  towards,
  type Point,
} from './map';
import { MASAMUNE_R2_RANGE, PLATING_END_TICK, Unit } from './units';
import {
  BARON_PIT,
  DRAGON_PIT,
  monsters,
  SMITE_RANGE,
  smiteDamage,
  type CampState,
} from './jungle';
import type { Missile, Shot, Thrall, Zone } from './game';

export const AI_GOAL = {
  LANE: 0,
  DEFEND: 1,
  GROUP: 2,
  ROAM: 3,
  SUPPORT: 4,
  JUNGLE: 5,
  OBJECTIVE: 6,
} as const;

export interface BotHost {
  tick: number;
  waveCount: number;
  units: Unit[];
  heroes: Unit[];
  towers: Unit[];
  inhibitors: Unit[];
  cores: Unit[];
  camps: CampState[];
  drakes: [number, number];
  barons: [number, number];
  missiles: Missile[];
  zones: Zone[];
  thralls: Thrall[];
  shots: Shot[];
  lastSeenTick: number[][];
  lastSeenX: number[][];
  lastSeenZ: number[][];
  get(id: number): Unit | undefined;
  visible(team: number, u: Unit): boolean;
  lastHitDamage(u: Unit, minion: Unit): number;
  locked(u: Unit): boolean;
  botMove(u: Unit, dest: Point): void;
  botMarch(u: Unit, back?: boolean, lane?: number): void;
  botStrike(u: Unit, v: Unit): void;
  botCast(u: Unit, index: number, point: Point): void;
  botUseItem(u: Unit, slot: number): boolean;
  botRecall(u: Unit): void;
  botSmite(u: Unit, targetId: number): boolean;
  botLearn(u: Unit, index: number): boolean;
  trade(u: Unit, index: number, type: 'buy' | 'sell'): boolean;
}

export interface AiCache {
  teamMinions: [Unit[], Unit[]];
  monsters: Unit[];
  visibleEnemies: [Unit[], Unit[]];
  enemyMissiles: [Missile[], Missile[]];
  enemyZones: [Zone[], Zone[]];
  enemyThralls: [Thrall[], Thrall[]];
  assassinRings: Map<number, Zone>;
  shrouds: Map<number, Zone>;
  claws: Map<number, Missile>;
  incomingDmg: Map<number, number>;
  shotsByTarget: Map<number, Shot[]>;
  windingByTarget: Map<number, { at: number; dmg: number }[]>;
  minionTargeters: Map<number, number>;
  towerMinions: Map<number, number>;
}

interface DodgeInfo {
  point: Point;
  urgency: number;
  missile?: Missile;
}

interface FightAssessment {
  stance: 'allin' | 'trade' | 'defensive' | 'retreat';
  allyPower: number;
  enemyPower: number;
  alliesNear: number;
  enemiesNear: number;
  enemyMinionsNear: number;
}

const ROLE_PRIORITY: Record<HeroId, number> = {
  fee: 1.38,
  efrigid: 1.3,
  masamune: 1.24,
  azura: 1.12,
  lancelot: 0.78,
};

const isRanged = (u: Unit) => heroes[u.hero].projectile > 0;

function enemyTowerAt(host: BotHost, team: number, p: Point, pad = 0): Unit | undefined {
  for (const t of host.towers) {
    if (!t.alive || t.team === team) continue;
    if (near(t, p, t.range + t.radius + pad)) return t;
  }
  return undefined;
}

function insideGroveOrEdge(p: Point, pad = 45): boolean {
  if (Math.abs(p.x) > LIMIT - pad || Math.abs(p.z) > LIMIT - pad) return true;
  for (const g of groves) if (near(p, g, g.r + pad)) return true;
  return false;
}

function mitigated(
  raw: number,
  type: DamageType,
  u: Unit,
  v: Unit,
  tick: number,
  bonusResists = 0,
): number {
  if (raw <= 0 || type === 'none') return 0;
  let amt = raw;
  if (
    u.kind === 'hero' &&
    (type === 'magic' || type === 'true') &&
    v.hp * 100 < v.max * 40 &&
    hasPassive(u.items, 'cinderbloom')
  ) {
    amt *= 1.2;
  }
  if (type === 'true') return Math.max(1, Math.round(amt));
  if (type === 'physical') {
    let eff = v.armor + bonusResists;
    if (v.kind === 'tower' && v.tier === 1 && tick < PLATING_END_TICK) eff += (5 - v.plates) * 40;
    if (v.armorShred > 0) eff *= 0.75;
    if (v.cleaverStacks > 0) eff *= 1 - v.cleaverStacks * 0.06;
    if (eff > 0 && u.stats.armorPen > 0) eff *= 1 - u.stats.armorPen / 100;
    amt *= eff >= 0 ? 100 / (100 + eff) : 2 - 100 / (100 - eff);
  } else {
    let eff = v.ward + bonusResists;
    if (v.mrShred > 0) eff -= 10;
    if (eff > 0 && u.stats.magicPenPct > 0) eff *= 1 - u.stats.magicPenPct / 100;
    if (eff > 0 && u.stats.magicPen > 0) eff = Math.max(0, eff - u.stats.magicPen);
    amt *= eff >= 0 ? 100 / (100 + eff) : 2 - 100 / (100 - eff);
  }
  if (v.kind === 'hero' && v.drUntil > tick) amt *= 0.7;
  return Math.max(1, Math.round(amt));
}

export function estimateBasicDamage(
  u: Unit,
  v: Unit,
  tick: number,
  bonusResists = 0,
  multiplier = 1,
): number {
  let phys = u.basicDamage(v);
  let magic = 0;
  let dmgType: DamageType = 'physical';
  if (v.structure) {
    if (u.ap * 0.6 > u.bonusAd) dmgType = 'magic';
    return mitigated(phys, dmgType, u, v, tick);
  }
  if (u.hero === 'lancelot' && u.qEmpower > 0) {
    const r = Math.max(0, u.ranks[0] - 1);
    phys += Math.round([30, 60, 90, 120, 150][r] + u.power * 0.5);
  }
  if (u.deadmansStacks > 0 && hasPassive(u.items, 'deadmans')) {
    phys += Math.round(((40 + u.baseAd) * u.deadmansStacks) / 100);
  }
  if (u.hero === 'masamune' && u.passiveReady > 0) {
    magic += Math.round(35 + ((u.level - 1) * 147) / 17 + u.bonusAd * 0.6 + u.ap * 0.55);
  }
  if (u.hero === 'azura' && u.notes > 0 && u.notesUntil > tick) {
    const noteDmg = Math.round(4 + ((u.level - 1) * 21) / 17 + u.ap * 0.04);
    magic += Math.round(noteDmg * (1 + (u.notes - 1) * 0.25));
  }
  if (u.spellbladeUntil > tick && u.spellbladeCd === 0 && hasPassive(u.items, 'spellblade')) {
    magic += Math.round(u.baseAd * 0.75 + u.ap * 0.4);
  }
  if (hasPassive(u.items, 'recurve')) magic += 15;
  if (u.ardentUntil > 0) magic += 20;
  if (hasPassive(u.items, 'kraken') && u.krakenHits === 2) {
    const base = 150 + ((u.level - 1) * 50) / 17;
    phys += Math.round(base * (1 + (0.5 * (v.max - v.hp)) / Math.max(1, v.max)));
  }
  let total = mitigated(phys * multiplier, 'physical', u, v, tick, bonusResists);
  if (v.kind === 'hero' && hasPassive(v.items, 'steelcaps')) total = Math.round(total * 0.9);
  if (magic > 0) total += mitigated(magic * multiplier, 'magic', u, v, tick, bonusResists);
  return total;
}

function estimateSpellKillBurst(u: Unit, v: Unit, tick: number): number {
  let total = estimateBasicDamage(u, v, tick) * (isRanged(u) ? 2 : 1.5);
  if (u.hero === 'lancelot') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated([30, 60, 90, 120, 150][r] + u.power * 0.5, 'physical', u, v, tick);
    }
    if (u.canCast(2, tick) || u.eSpinTicks > 0) {
      const perSpin = skillDamage(heroes.lancelot.skills[2], u.ranks[2], u.level, u.power);
      total += mitigated(perSpin * 6, 'physical', u, v, tick);
    }
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      const missing = Math.max(0, v.max - v.hp);
      total += [150, 300, 450][r] + missing * [0.25, 0.3, 0.35][r];
    }
  } else if (u.hero === 'masamune') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated(
        [45, 70, 95, 120, 145][r] + u.power * 0.65 + u.ap * 0.6,
        'magic',
        u,
        v,
        tick,
      );
    }
    if (u.isRecastReady(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      total += mitigated(
        [70, 131, 192, 253, 315][r] + u.power * 0.595 + u.ap * 0.84,
        'magic',
        u,
        v,
        tick,
      );
    }
    if (u.isRecastReady(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      const missingRatio = Math.min(1, (v.max - v.hp) / Math.max(1, v.max * 0.7));
      total += mitigated(
        ([70, 140, 210][r] + u.ap * 0.3) * (1 + 2 * missingRatio),
        'magic',
        u,
        v,
        tick,
      );
    } else if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      total += mitigated([110, 220, 330][r] + u.bonusAd * 0.5 + u.ap * 0.3, 'magic', u, v, tick);
    }
  } else if (u.hero === 'efrigid') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated([80, 115, 150, 185, 220][r] + u.ap * 0.85, 'magic', u, v, tick);
    }
    if (u.canCast(1, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[1]) - 1);
      total += mitigated([70, 105, 140, 175, 210][r] + u.ap * 0.7, 'magic', u, v, tick);
    }
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      total += mitigated([150, 250, 350][r] + u.ap * 0.75, 'magic', u, v, tick);
    }
  } else if (u.hero === 'fee') {
    if (u.canCast(1, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[1]) - 1);
      total += mitigated([20, 35, 50, 65, 80][r] + u.power, 'physical', u, v, tick);
    }
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      total += mitigated([200, 400, 600][r] + u.ap * 1.2, 'magic', u, v, tick);
    }
  } else if (u.hero === 'azura') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      const amp = 1 + 0.6 * Math.min(1, (v.max - v.hp) / Math.max(1, v.max * 0.75));
      total += mitigated(([60, 85, 110, 135, 160][r] + u.ap * 0.5) * amp, 'magic', u, v, tick);
    }
    if (u.canCast(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      total += mitigated([70, 100, 130, 160, 190][r] + u.ap * 0.5, 'magic', u, v, tick);
    }
  }
  return Math.round(total);
}

// Deterministic velocity-led skillshot intercept point
export function leadTarget(
  shooter: Point,
  target: Unit,
  castMs: number,
  projectileSpeed: number,
  maxLeadSec = 1.6,
): Point {
  if (
    target.stun > 0 ||
    target.root > 0 ||
    target.charm > 0 ||
    target.stasis > 0 ||
    target.recall > 0
  ) {
    return pt(target.x, target.z);
  }
  const vxSec = target.vx * HZ;
  const vzSec = target.vz * HZ;
  if (vxSec === 0 && vzSec === 0) return pt(target.x, target.z);
  const castSec = castMs / 1000;
  let dist = Math.sqrt(dist2(shooter, target));
  let t = castSec + (projectileSpeed > 0 ? dist / projectileSpeed : 0);
  for (let i = 0; i < 2; i++) {
    const lt = Math.min(maxLeadSec, t);
    const px = clamp(Math.round(target.x + vxSec * lt), LIMIT);
    const pz = clamp(Math.round(target.z + vzSec * lt), LIMIT);
    dist = Math.sqrt(dist2(shooter, { x: px, z: pz }));
    t = castSec + (projectileSpeed > 0 ? dist / projectileSpeed : 0);
  }
  const lt = Math.min(maxLeadSec, t);
  const damp = lt > 0.85 ? 0.82 : 0.94;
  return pt(
    clamp(Math.round(target.x + vxSec * lt * damp), LIMIT),
    clamp(Math.round(target.z + vzSec * lt * damp), LIMIT),
  );
}

// Build fast per-tick tactical cache once per simulation step (O(U))
export function buildAiCache(host: BotHost): AiCache {
  const teamMinions: [Unit[], Unit[]] = [[], []];
  const aliveMonsters: Unit[] = [];
  const visibleEnemies: [Unit[], Unit[]] = [[], []];
  const enemyMissiles: [Missile[], Missile[]] = [[], []];
  const enemyZones: [Zone[], Zone[]] = [[], []];
  const enemyThralls: [Thrall[], Thrall[]] = [[], []];
  const assassinRings = new Map<number, Zone>();
  const shrouds = new Map<number, Zone>();
  const claws = new Map<number, Missile>();
  const incomingDmg = new Map<number, number>();
  const shotsByTarget = new Map<number, Shot[]>();
  const windingByTarget = new Map<number, { at: number; dmg: number }[]>();
  const minionTargeters = new Map<number, number>();
  const towerMinions = new Map<number, number>();

  for (const u of host.units) {
    if (!u.alive) continue;
    if (u.kind === 'monster') {
      aliveMonsters.push(u);
      continue;
    }
    if (u.kind === 'minion') {
      teamMinions[u.team].push(u);
      const tgt = u.winding !== -1 ? u.winding : u.target;
      if (tgt >= 0) minionTargeters.set(tgt, (minionTargeters.get(tgt) ?? 0) + 1);
      // Track exact in-progress minion attack windups so bots predict exact damage landing before their AA!
      if (u.winding !== -1) {
        const tv = host.get(u.winding);
        if (tv?.alive) {
          const travel =
            u.projectile > 0
              ? Math.max(1, Math.round((Math.sqrt(dist2(u, tv)) * HZ) / u.projectile))
              : 0;
          const at = u.releaseAt + travel;
          let list = windingByTarget.get(u.winding);
          if (!list) {
            list = [];
            windingByTarget.set(u.winding, list);
          }
          list.push({ at, dmg: u.basicDamage(tv) });
        }
      }
    }
  }

  for (const t of host.towers) {
    if (!t.alive) continue;
    const foes = teamMinions[1 - t.team];
    let count = 0;
    const r = t.range + t.radius;
    for (const m of foes) if (near(t, m, r)) count++;
    towerMinions.set(t.id, count);
  }

  for (const team of [0, 1] as const) {
    for (const h of host.heroes) {
      if (!h.alive || h.team === team) continue;
      if (host.visible(team, h)) {
        visibleEnemies[team].push(h);
        host.lastSeenTick[team][h.id] = host.tick;
        host.lastSeenX[team][h.id] = h.x;
        host.lastSeenZ[team][h.id] = h.z;
      }
    }
  }

  for (const m of host.missiles) {
    if (m.kind === 'glacialClaw') claws.set(m.fromId, m);
    if (m.kind === 'hawk') continue;
    enemyMissiles[1 - m.team].push(m);
  }

  for (const z of host.zones) {
    if (z.kind === 'assassinRing') assassinRings.set(z.fromId, z);
    else if (z.kind === 'shroud') shrouds.set(z.fromId, z);
    else if (z.kind === 'tombBlizzard' || z.kind === 'hatefog') enemyZones[1 - z.team].push(z);
  }

  for (const th of host.thralls) enemyThralls[1 - th.team].push(th);

  for (const s of host.shots) {
    incomingDmg.set(s.toId, (incomingDmg.get(s.toId) ?? 0) + s.damage);
    let list = shotsByTarget.get(s.toId);
    if (!list) {
      list = [];
      shotsByTarget.set(s.toId, list);
    }
    list.push(s);
  }

  return {
    teamMinions,
    monsters: aliveMonsters,
    visibleEnemies,
    enemyMissiles,
    enemyZones,
    enemyThralls,
    assassinRings,
    shrouds,
    claws,
    incomingDmg,
    shotsByTarget,
    windingByTarget,
    minionTargeters,
    towerMinions,
  };
}

// Compute best evasive movement point against incoming skillshots, AoE zones, thralls & spinning Garen
function findDodge(host: BotHost, cache: AiCache, u: Unit): DodgeInfo | undefined {
  let bestUrgency = 0;
  let bestPoint: Point | undefined;
  let bestMissile: Missile | undefined;
  const home = bases[u.team];

  // 1. Incoming enemy missiles
  for (const m of cache.enemyMissiles[u.team]) {
    if (m.hit.has(u.id)) continue;
    if (m.kind === 'highNote') {
      const safeR = m.radius + u.radius + 55;
      if (!near(u, m.b, safeR)) continue;
      const urg = 66;
      if (urg > bestUrgency) {
        const away =
          dist2(m.b, u) < 16 ? towards(u, home, 280, true) : towards(m.b, u, safeR + 120, true);
        bestUrgency = urg;
        bestPoint = away;
        bestMissile = m;
      }
      continue;
    }

    const dx = m.b.x - m.head.x;
    const dz = m.b.z - m.head.z;
    const remLen = length(dx, dz);
    if (remLen < 12) continue;
    // Skip if missile has already passed behind us
    const ux = u.x - m.head.x;
    const uz = u.z - m.head.z;
    if (ux * dx + uz * dz < -90 * remLen) continue;

    const horizon = Math.min(remLen, Math.round(m.speed * 1.45));
    const projEnd = towards(m.head, m.b, horizon);
    const corridor = m.radius + u.radius + 55;
    if (!segmentHits(m.head, projEnd, u, corridor)) continue;

    const urg =
      m.kind === 'crystalArrow'
        ? 100
        : m.kind === 'encore'
          ? 100
          : m.kind === 'beatDrop'
            ? 80
            : m.kind === 'shuriken'
              ? 74
              : m.kind === 'iceShard' || m.kind === 'iceShardShatter'
                ? 58
                : m.kind === 'glacialClaw'
                  ? 44
                  : 38;

    if (urg <= bestUrgency) continue;

    // Evaluate both perpendicular sidestep directions
    const candA = towards(u, pt(u.x - dz, u.z + dx), 260, true);
    const candB = towards(u, pt(u.x + dz, u.z - dx), 260, true);
    const scoreCand = (c: Point) => {
      let s = 0;
      // Prefer moving strictly away from missile centerline
      const crossC = Math.abs((c.x - m.head.x) * dz - (c.z - m.head.z) * dx) / remLen;
      s += crossC * 2.5;
      if (insideGroveOrEdge(c, 50)) s -= 900;
      const t = enemyTowerAt(host, u.team, c, 40);
      if (t && (cache.towerMinions.get(t.id) ?? 0) === 0) s -= 700;
      // Slight preference toward allied base for safety
      s -= Math.sqrt(dist2(c, home)) * 0.04;
      return s;
    };
    bestUrgency = urg;
    bestPoint = scoreCand(candA) >= scoreCand(candB) ? candA : candB;
    bestMissile = m;
  }

  // 2. Ground hazards: Malignance hatefog, Lissandra blizzard, exploding Frozen Thralls
  for (const z of cache.enemyZones[u.team]) {
    if (!near(u, z, z.radius + u.radius + 30)) continue;
    const urg = z.kind === 'hatefog' ? 54 : 42;
    if (urg > bestUrgency) {
      bestUrgency = urg;
      bestPoint =
        dist2(z, u) < 16
          ? towards(u, home, 260, true)
          : towards(z, u, z.radius + u.radius + 110, true);
      bestMissile = undefined;
    }
  }

  for (const th of cache.enemyThralls[u.team]) {
    if (th.until - host.tick > 32) continue;
    if (!near(u, th, 375 + u.radius)) continue;
    const urg = 64;
    if (urg > bestUrgency) {
      bestUrgency = urg;
      bestPoint = dist2(th, u) < 16 ? towards(u, home, 280, true) : towards(th, u, 460, true);
      bestMissile = undefined;
    }
  }

  // 3. Spinning enemy Garen (ranged & squishy bots step cleanly out of the 325-unit blender!)
  if (u.hero !== 'lancelot') {
    for (const e of cache.visibleEnemies[u.team]) {
      if (e.hero !== 'lancelot' || e.eSpinTicks <= 0) continue;
      if (!near(u, e, 360 + u.radius)) continue;
      const urg = isRanged(u) ? 62 : 46;
      if (urg > bestUrgency) {
        bestUrgency = urg;
        bestPoint = towards(e, u, 480, true);
        bestMissile = undefined;
      }
    }
  }

  return bestPoint ? { point: bestPoint, urgency: bestUrgency, missile: bestMissile } : undefined;
}

// Local power / numerical advantage / minion wave / turret combat evaluation
function assessFight(host: BotHost, cache: AiCache, u: Unit): FightAssessment {
  const heroPower = (h: Unit) => {
    const hpFrac = Math.max(0.15, (h.hp + h.totalShield * 0.8) / Math.max(1, h.max));
    const itemsPower = 1 + h.items.length * 0.14;
    const ultBonus = h.ranks[3] > 0 && h.cooldowns[3] === 0 ? 1.12 : 1;
    const ccPenalty = h.stun > 0 || h.charm > 0 ? 0.65 : 1;
    return hpFrac * (0.85 + h.level * 0.08) * itemsPower * ultBonus * ccPenalty;
  };

  let allyPower = heroPower(u);
  let enemyPower = 0;
  let alliesNear = 1;
  let enemiesNear = 0;

  for (const a of host.heroes) {
    if (!a.alive || a.team !== u.team || a.id === u.id || a.retreat) continue;
    if (near(u, a, 1280)) {
      alliesNear++;
      allyPower += heroPower(a) * (near(u, a, 850) ? 1 : 0.72);
    }
  }

  for (const e of cache.visibleEnemies[u.team]) {
    if (near(u, e, 1320)) {
      enemiesNear++;
      enemyPower += heroPower(e) * (near(u, e, 900) ? 1 : 0.75);
    }
  }

  // Early-game minion wave advantage matters hugely in LoL (6 casters shred level 1-4 heroes!)
  const minionWeight = Math.max(0.02, 0.11 - u.level * 0.008);
  let allyMinionsNear = 0;
  let enemyMinionsNear = 0;
  for (const m of cache.teamMinions[u.team]) if (near(u, m, 760)) allyMinionsNear++;
  for (const m of cache.teamMinions[1 - u.team]) if (near(u, m, 760)) enemyMinionsNear++;
  allyPower += allyMinionsNear * minionWeight;
  enemyPower += enemyMinionsNear * minionWeight;

  // Turret safety / threat weighting
  for (const t of host.towers) {
    if (!t.alive || !near(u, t, t.range + t.radius + 160)) continue;
    const tPower = u.level < 8 ? 2.1 : 1.15;
    if (t.team === u.team) allyPower += tPower;
    else if ((cache.towerMinions.get(t.id) ?? 0) === 0) enemyPower += tPower;
    else enemyPower += 0.35;
  }

  const hpPct = u.hp / Math.max(1, u.max);
  const lowMana =
    heroes[u.hero].resource === 'mana' &&
    u.maxMana > 0 &&
    u.mana / u.maxMana < 0.11 &&
    hpPct < 0.45;
  const garenHoldHp = u.hero === 'lancelot' && hpPct >= 0.24 && enemiesNear === 0 && u.gold < 1300;

  // Hysteresis prevents flip-flopping between retreat and engage on borderline HP
  const lowThreshold = enemiesNear > alliesNear ? 0.26 : 0.19;
  if (!garenHoldHp && (hpPct < lowThreshold || lowMana)) {
    return { stance: 'retreat', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  if (enemiesNear === 0) {
    return { stance: 'trade', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  // Early laning (levels 1-5) requires a REAL advantage before committing to an all-in over minion waves!
  const allInRatio = u.level < 6 ? 1.38 : 1.16;
  const minAllInHp = u.level < 6 ? 0.48 : 0.35;
  if (
    (allyPower >= enemyPower * allInRatio && hpPct >= minAllInHp) ||
    (alliesNear > enemiesNear && hpPct > 0.38)
  ) {
    return { stance: 'allin', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  if (allyPower >= enemyPower * 0.78 && hpPct > 0.3) {
    return { stance: 'trade', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  return { stance: 'defensive', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
}

// Coordinated focus-fire priority target picker (carries, wounded, CC'd, ally-focused!)
function pickPriorityHero(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  maxRange: number,
): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = -Infinity;
  const enemies = cache.visibleEnemies[u.team];
  for (const e of enemies) {
    if (e.stasis > 0) continue;
    const d = Math.sqrt(dist2(u, e));
    if (d > maxRange + u.radius + e.radius) continue;

    const effHp = e.hp + e.totalShield;
    const missingPct = 1 - Math.min(1, effHp / Math.max(1, e.max));
    let score = ROLE_PRIORITY[e.hero] * 100 + missingPct * 160;

    // Killable target = top focus!
    const burst = estimateSpellKillBurst(u, e, host.tick);
    if (effHp <= burst * 1.08) score += 260;

    // Team focus-fire coordination: bonus if recently hit by an allied hero or currently CC'd
    for (const a of host.heroes) {
      if (a.team === u.team && a.id !== u.id && host.tick - e.damageLog[a.id] < 2 * HZ) {
        score += 95;
        break;
      }
    }
    if (e.stun > 0 || e.root > 0 || e.charm > 0) score += 85;

    // Peel priority: Support & Control Mage prioritize divers threatening allied ranged carries!
    if ((u.hero === 'azura' || u.hero === 'efrigid') && heroes[e.hero].projectile === 0) {
      for (const a of host.heroes) {
        if (
          a.alive &&
          a.team === u.team &&
          a.id !== u.id &&
          isRanged(a) &&
          a.hp < a.max * 0.78 &&
          near(a, e, 400)
        ) {
          score += 145;
          break;
        }
      }
    }

    // Prefer closer reachable targets
    score -= d * 0.14;

    // Penalize targets standing safely under an un-tanked enemy turret (unless 1-hit lethal)
    const t = enemyTowerAt(host, u.team, e, 20);
    if (
      t &&
      (cache.towerMinions.get(t.id) ?? 0) === 0 &&
      effHp > estimateBasicDamage(u, e, host.tick) * 1.6
    ) {
      score -= 220;
    }

    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

// Check if enemy minions block a stop-on-first-hit skillshot (Akali E1, Ashe W center)
function countMinionsBlocking(
  cache: AiCache,
  team: number,
  from: Point,
  to: Point,
  width: number,
): number {
  let count = 0;
  for (const m of cache.teamMinions[1 - team]) {
    if (!near(from, m, 1300)) continue;
    if (segmentHits(from, to, m, width + m.radius)) count++;
  }
  return count;
}

// Helper: move smoothly via findPath across jungle/groves for long distances, or directly locally
function moveSmart(host: BotHost, u: Unit, dest: Point) {
  if (near(u, dest, 18)) return;
  if (near(u, dest, 540)) {
    u.chase = [];
    host.botMove(u, dest);
    return;
  }
  const end = u.chase[u.chase.length - 1];
  if (!u.chase.length || !end || !near(end, dest, 260) || host.tick >= u.aiPathTick) {
    u.chase = findPath(u, dest);
    u.aiPathTick = host.tick + 16;
  }
  while (u.chase.length > 1 && near(u, u.chase[0], 55)) u.chase.shift();
  const next = u.chase[0] ?? dest;
  host.botMove(u, next);
  if (u.chase.length && near(u, next, 40)) u.chase.shift();
}

// March smoothly along targetLane without ever mutating u.lane (the champion's assigned role!)
function moveAlongLane(host: BotHost, u: Unit, lane: number, back = false) {
  const marchLane = lane >= 0 && lane < 3 ? lane : 1;
  const targetIdx = back ? Math.max(0, u.wp - 1) : u.wp;
  let wpPt = routePoint(u.team, marchLane, targetIdx);
  const prevPt = routePoint(u.team, marchLane, Math.max(0, targetIdx - 1));
  // Only resnap u.wp if u is off the current lane segment (e.g., rotated from another lane or jungle).
  // Side-lane T2->T1 spans 3,740u, so segmentHits avoids snapping u back to T2 mid-march!
  if (!segmentHits(prevPt, wpPt, u, 1600) && !near(u, wpPt, 1600)) {
    let bestWp = 1;
    let bestD = Infinity;
    for (let i = 1; i <= LANE_LAST; i++) {
      const d = dist2(u, routePoint(u.team, marchLane, i));
      if (d < bestD) {
        bestD = d;
        bestWp = i;
      }
    }
    u.wp =
      !back && bestWp < LANE_LAST && near(u, routePoint(u.team, marchLane, bestWp), 300)
        ? bestWp + 1
        : bestWp;
    wpPt = routePoint(u.team, marchLane, back ? Math.max(0, u.wp - 1) : u.wp);
  }
  if (!near(u, wpPt, 1200) && !segmentHits(prevPt, wpPt, u, 900)) {
    moveSmart(host, u, wpPt);
    if (near(u, wpPt, 240)) {
      if (back && u.wp > 1) u.wp--;
      else if (!back && u.wp < LANE_LAST) u.wp++;
    }
    return;
  }
  host.botMarch(u, back, marchLane);
}

// ==================== TEAM MACRO PLANNER (runs every 1.0s) ====================
export function planTeamMacro(host: BotHost, cache: AiCache) {
  if (host.tick % HZ !== 0) return;

  for (const team of [0, 1] as const) {
    const allies = host.heroes.filter((h) => h.team === team && h.alive && h.bot);
    if (!allies.length) continue;

    const assigned = new Set<number>();
    const home = bases[team];
    const enemyTeam = 1 - team;
    const visEnemies = cache.visibleEnemies[team];

    // 1. BASE EMERGENCY DEFENSE (Nexus, Nexus Turrets, Inhibitors)
    let emergencyPt: Point | undefined;
    let emergencyEnemies = 0;
    for (const e of visEnemies) {
      if (near(e, home, 2500)) {
        emergencyEnemies++;
        emergencyPt ??= pt(e.x, e.z);
      }
    }
    const core = host.cores[team];
    if (host.tick - core.lastHit < 5 * HZ) {
      emergencyPt = pt(core.x, core.z);
      emergencyEnemies = Math.max(emergencyEnemies, 2);
    }
    for (const t of host.towers) {
      if (
        t.team === team &&
        (t.tier === 4 || t.tier === 3) &&
        t.alive &&
        host.tick - t.lastHit < 5 * HZ
      ) {
        const threatAtT3 =
          t.tier === 4 ||
          visEnemies.some((e) => near(e, t, 1200)) ||
          (cache.towerMinions.get(t.id) ?? 0) >= 5;
        if (threatAtT3) {
          emergencyPt = pt(t.x, t.z);
          emergencyEnemies = Math.max(emergencyEnemies, t.tier === 4 ? 2 : 1);
        }
      }
    }
    for (const inh of host.inhibitors) {
      if (inh.team === team && inh.alive && host.tick - inh.lastHit < 5 * HZ) {
        emergencyPt = pt(inh.x, inh.z);
        emergencyEnemies = Math.max(emergencyEnemies, 2);
      }
    }
    // Check enemy Super Minions or large wave crashing base
    if (!emergencyPt) {
      let baseMinions = 0;
      let sampleM: Unit | undefined;
      for (const m of cache.teamMinions[enemyTeam]) {
        if (!near(m, home, 2000)) continue;
        baseMinions += m.troop === 'super' ? 3 : 1;
        sampleM ??= m;
      }
      if (baseMinions >= 5 && sampleM) {
        emergencyPt = pt(sampleM.x, sampleM.z);
        emergencyEnemies = 1;
      }
    }

    if (emergencyPt) {
      const need = Math.min(allies.length, Math.max(2, emergencyEnemies + 1));
      const byDist = allies.slice().sort((a, b) => dist2(a, emergencyPt!) - dist2(b, emergencyPt!));
      for (let i = 0; i < need; i++) {
        const a = byDist[i];
        a.aiGoal = AI_GOAL.DEFEND;
        a.aiGoalX = emergencyPt.x;
        a.aiGoalZ = emergencyPt.z;
        a.aiLane = 1;
        assigned.add(a.id);
      }
    }

    // 1B. EPIC OBJECTIVE CALLS (Dragon / Elder Dragon / Rift Herald / Baron Nashor)
    const breachedInhib = host.inhibitors.find((i) => i.team === enemyTeam && !i.alive);
    const enemyDeadCount = host.heroes.filter((h) => h.team === enemyTeam && !h.alive).length;
    const freeAllies = () => allies.filter((a) => !assigned.has(a.id) && a.hp > a.max * 0.55);

    if (!emergencyPt && !breachedInhib) {
      const baronCamp = host.camps.find((c) => c.type === 'baron' && c.aliveIds.length > 0);
      const dragonCamp = host.camps.find((c) => c.type === 'dragon' && c.aliveIds.length > 0);

      // Baron Nashor (20:00+): call 4 heroes when 2+ enemies dead or strong healthy squad!
      if (baronCamp && baronCamp.stage === 'baron') {
        const squad = freeAllies().filter((a) => a.level >= 10);
        if (squad.length >= 4 && (enemyDeadCount >= 2 || host.tick % (60 * HZ) < 25 * HZ)) {
          const teamAtBaron = squad
            .sort((a, b) => dist2(a, BARON_PIT) - dist2(b, BARON_PIT))
            .slice(0, 4);
          for (const a of teamAtBaron) {
            a.aiGoal = AI_GOAL.OBJECTIVE;
            a.aiGoalX = BARON_PIT.x;
            a.aiGoalZ = BARON_PIT.z;
            assigned.add(a.id);
          }
        }
      } else if (baronCamp && baronCamp.stage === 'herald') {
        // Rift Herald (14:00-19:45): Jungler + 1 nearby healthy laner!
        const squad = freeAllies()
          .filter((a) => near(a, BARON_PIT, 4400) && a.level >= 7)
          .sort((a, b) => {
            const jA = a.lane === 3 || hasPassive(a.items, 'junglePet') ? -2400 : 0;
            const jB = b.lane === 3 || hasPassive(b.items, 'junglePet') ? -2400 : 0;
            return Math.sqrt(dist2(a, BARON_PIT)) + jA - (Math.sqrt(dist2(b, BARON_PIT)) + jB);
          })
          .slice(0, 2);
        if (squad.length >= 2) {
          for (const a of squad) {
            a.aiGoal = AI_GOAL.OBJECTIVE;
            a.aiGoalX = BARON_PIT.x;
            a.aiGoalZ = BARON_PIT.z;
            assigned.add(a.id);
          }
        }
      }

      // Elemental Drake / Elder Dragon (5:00+): Jungler + Bot/Mid rotate when safe!
      if (dragonCamp) {
        const isElder = dragonCamp.stage === 'elder';
        const need = isElder ? 4 : 2;
        const candidates = freeAllies()
          .filter(
            (a) => a.level >= (isElder ? 11 : 4) && near(a, DRAGON_PIT, isElder ? 9000 : 5400),
          )
          .sort((a, b) => {
            const jA = a.lane === 3 || hasPassive(a.items, 'junglePet') ? -2400 : 0;
            const jB = b.lane === 3 || hasPassive(b.items, 'junglePet') ? -2400 : 0;
            return Math.sqrt(dist2(a, DRAGON_PIT)) + jA - (Math.sqrt(dist2(b, DRAGON_PIT)) + jB);
          });
        const wantDragon =
          isElder ||
          host.drakes[team] === 3 ||
          enemyDeadCount >= 1 ||
          candidates.some(
            (a) => (a.lane === 3 || hasPassive(a.items, 'junglePet')) && near(a, DRAGON_PIT, 4500),
          );
        if (wantDragon && candidates.length >= need) {
          for (const a of candidates.slice(0, isElder ? 4 : 3)) {
            a.aiGoal = AI_GOAL.OBJECTIVE;
            a.aiGoalX = DRAGON_PIT.x;
            a.aiGoalZ = DRAGON_PIT.z;
            assigned.add(a.id);
          }
        }
      }
    }

    // 2. MID/LATE GAME GROUPING & OBJECTIVE SIEGING (after 14:00 plate fall, 2+ T1 down, or inhib breached)
    const deadEnemyT1 = host.towers.filter(
      (t) => t.team === enemyTeam && t.tier === 1 && !t.alive,
    ).length;
    const isMidLate = !!breachedInhib || host.tick >= PLATING_END_TICK || deadEnemyT1 >= 2;

    if (isMidLate) {
      // Choose highest-value objective lane deterministically
      let focusLane = breachedInhib ? breachedInhib.lane : 1;
      if (!breachedInhib) {
        let bestLaneScore = -Infinity;
        for (const lane of [0, 1, 2]) {
          // Both Nexus turrets use the mid lane index, but defend every lane.
          const standing = host.towers.filter(
            (t) => t.team === enemyTeam && t.tier < 4 && t.lane === lane && t.alive,
          );
          let score = (3 - standing.length) * 110 + (lane === 1 ? 45 : 0);
          const front = standing.sort((a, b) => a.tier - b.tier)[0];
          if (front && front.hp < front.max * 0.5) score += 55;
          // Reward lanes with pushed allied minions
          let pushWp = 0;
          for (const m of cache.teamMinions[team]) {
            if (m.lane === lane && m.wp > pushWp) pushWp = m.wp;
          }
          score += pushWp * 10;
          if (score > bestLaneScore) {
            bestLaneScore = score;
            focusLane = lane;
          }
        }
      }

      // Check if an allied side turret has a big wave crashing (assign 1 wave-catcher if not ending)
      if (!breachedInhib) {
        for (const t of host.towers) {
          if (!t.alive || t.team !== team || t.tier === 4 || t.lane === focusLane) continue;
          const mCount = cache.towerMinions.get(t.id) ?? 0;
          const eThreat = visEnemies.some((e) => near(e, t, 1100));
          if (mCount >= 6 || (eThreat && mCount >= 3)) {
            const catcher = allies
              .filter((a) => !assigned.has(a.id) && a.hero !== 'azura')
              .sort((a, b) => dist2(a, t) - dist2(b, t))[0];
            if (catcher && near(catcher, t, 5400)) {
              catcher.aiGoal = AI_GOAL.DEFEND;
              catcher.aiLane = t.lane;
              catcher.aiGoalX = t.x;
              catcher.aiGoalZ = t.z;
              assigned.add(catcher.id);
              break;
            }
          }
        }
      }

      // Allow unassigned healthy Jungler to grab a convenient nearby own-side Buff / Scuttle between sieges!
      if (!breachedInhib && !emergencyPt) {
        for (const jg of allies) {
          if (assigned.has(jg.id) || (jg.lane !== 3 && !hasPassive(jg.items, 'junglePet')))
            continue;
          if (jg.hp < jg.max * 0.6 || visEnemies.some((e) => near(e, jg, 1400))) continue;
          if (host.tick < jg.aiHysteresis && jg.aiGoal === AI_GOAL.JUNGLE) {
            const stillUp = host.camps.some(
              (c) => near(c, pt(jg.aiGoalX, jg.aiGoalZ), 120) && c.aliveIds.length > 0,
            );
            if (stillUp) {
              assigned.add(jg.id);
              continue;
            }
          }
          let nearBuff: CampState | undefined;
          let bestD2 = 2600 * 2600;
          for (const c of host.camps) {
            if (c.epic || c.aliveIds.length === 0) continue;
            if (!((c.side === team && c.buff) || c.type === 'scuttle')) continue;
            const d2 = dist2(jg, c);
            if (d2 < bestD2) {
              bestD2 = d2;
              nearBuff = c;
            }
          }
          if (nearBuff) {
            jg.aiGoal = AI_GOAL.JUNGLE;
            jg.aiGoalX = nearBuff.x;
            jg.aiGoalZ = nearBuff.z;
            jg.aiHysteresis = host.tick + 5 * HZ;
            assigned.add(jg.id);
          }
        }
      }

      for (const a of allies) {
        if (assigned.has(a.id)) continue;
        a.aiGoal = AI_GOAL.GROUP;
        a.aiLane = focusLane;
        assigned.add(a.id);
      }
    } else {
      // 3. EARLY/MID LANING: Turret defense, high-value skirmish roams, and support pairing
      // Defend under-attack lane turrets ONLY if enemy champions are actively sieging it
      for (const t of host.towers) {
        if (!t.alive || t.team !== team || t.tier === 4) continue;
        const underDirectFire = host.tick - t.lastHit < 4 * HZ || t.hp < t.max * 0.55;
        if (!underDirectFire) continue;
        let eCount = 0;
        for (const e of visEnemies) if (near(e, t, 1150)) eCount++;
        if (eCount === 0) continue;
        let aCount = 0;
        for (const a of host.heroes) {
          if (a.alive && a.team === team && near(a, t, 1400)) aCount++;
        }
        if (eCount > aCount) {
          const helper = allies
            .filter((a) => !assigned.has(a.id) && a.hp > a.max * 0.55 && near(a, t, 3400))
            .sort((a, b) => dist2(a, t) - dist2(b, t))[0];
          if (helper) {
            helper.aiGoal = AI_GOAL.DEFEND;
            helper.aiLane = t.lane;
            helper.aiGoalX = t.x;
            helper.aiGoalZ = t.z;
            assigned.add(helper.id);
          }
        }
      }

      // Roam ONLY for genuine nearby skirmishes (real HP committed) without abandoning active lane waves!
      for (const ally of host.heroes) {
        if (!ally.alive || ally.team !== team) continue;
        if (host.tick - ally.lastHeroHit > 3 * HZ) continue;
        const foe = visEnemies.find((e) => near(e, ally, 1000));
        if (!foe) continue;
        const realFight = ally.hp < ally.max * 0.72 || foe.hp < foe.max * 0.65;
        if (!realFight) continue;
        for (const helper of allies) {
          if (assigned.has(helper.id) || helper.id === ally.id) continue;
          if (helper.level < 4 || helper.hp < helper.max * 0.62 || !near(helper, foe, 2400))
            continue;
          // Finish catching local wave first instead of sacrificing 6 minions of gold & XP!
          let localMinions = 0;
          for (const m of cache.teamMinions[enemyTeam]) {
            if (near(helper, m, 950)) localMinions++;
          }
          if (localMinions >= 3) continue;
          helper.aiGoal = AI_GOAL.ROAM;
          helper.aiGoalX = foe.x;
          helper.aiGoalZ = foe.z;
          helper.aiLane = ally.lane;
          assigned.add(helper.id);
        }
      }

      // 3B. JUNGLER CLEAR & GANK PLANNER (with hysteresis so jungler commits cleanly to camps & ganks!)
      for (const jg of allies) {
        if (assigned.has(jg.id) || (jg.lane !== 3 && !hasPassive(jg.items, 'junglePet'))) continue;
        // Keep current gank or camp commitment for a few seconds to prevent flip-flopping!
        if (
          host.tick < jg.aiHysteresis &&
          (jg.aiGoal === AI_GOAL.ROAM || jg.aiGoal === AI_GOAL.JUNGLE)
        ) {
          if (jg.aiGoal === AI_GOAL.JUNGLE) {
            const stillUp = host.camps.some(
              (c) => near(c, pt(jg.aiGoalX, jg.aiGoalZ), 120) && c.aliveIds.length > 0,
            );
            if (stillUp) {
              assigned.add(jg.id);
              continue;
            }
          } else if (jg.aiGoal === AI_GOAL.ROAM) {
            const targetStillNear = visEnemies.some((e) =>
              near(e, pt(jg.aiGoalX, jg.aiGoalZ), 1200),
            );
            if (targetStillNear) {
              assigned.add(jg.id);
              continue;
            }
          }
        }
        let gankTarget: Unit | undefined;
        let bestGank = 0;
        if (jg.level >= 3 && jg.hp > jg.max * 0.65) {
          for (const e of visEnemies) {
            if (!near(jg, e, 2600)) continue;
            const pushedIn = dist2(e, home) < dist2(e, bases[enemyTeam]);
            const allyNear = host.heroes.some(
              (a) => a.alive && a.team === team && a.id !== jg.id && near(a, e, 1200),
            );
            if (!allyNear || (!pushedIn && e.hp > e.max * 0.65)) continue;
            const score =
              (pushedIn ? 120 : 0) + (1 - e.hp / e.max) * 140 - Math.sqrt(dist2(jg, e)) * 0.03;
            if (score > bestGank) {
              bestGank = score;
              gankTarget = e;
            }
          }
        }
        if (gankTarget && bestGank >= 110) {
          jg.aiGoal = AI_GOAL.ROAM;
          jg.aiGoalX = gankTarget.x;
          jg.aiGoalZ = gankTarget.z;
          jg.aiLane = gankTarget.lane < 3 ? gankTarget.lane : 1;
          jg.aiHysteresis = host.tick + 6 * HZ;
          assigned.add(jg.id);
          continue;
        }
        // Pick best alive jungle camp (prioritize own Buffs -> Scuttles -> own quadrant camps!)
        let bestCamp: CampState | undefined;
        let bestCampScore = -Infinity;
        for (const c of host.camps) {
          if (c.epic) continue;
          const alive = c.aliveIds.length > 0;
          const spawningSoon =
            !alive &&
            c.respawnAt > 0 &&
            c.respawnAt - host.tick <= 22 * HZ &&
            c.side === team &&
            c.buff;
          if (!alive && !spawningSoon) continue;
          if (c.side === enemyTeam && jg.level < 6) continue;
          let sc =
            (c.side === team ? 160 : c.side === 2 ? 140 : 40) +
            (c.buff ? 150 : c.type === 'scuttle' ? 110 : 60) -
            Math.sqrt(dist2(jg, c)) * 0.045;
          if (spawningSoon) sc -= 80;
          if (sc > bestCampScore) {
            bestCampScore = sc;
            bestCamp = c;
          }
        }
        if (bestCamp) {
          jg.aiGoal = AI_GOAL.JUNGLE;
          jg.aiGoalX = bestCamp.x;
          jg.aiGoalZ = bestCamp.z;
          jg.aiHysteresis = host.tick + 5 * HZ;
          assigned.add(jg.id);
          continue;
        }
        // Before 1:30 first spawn: hold at own Blue Buff waiting for spawn!
        const homeBlue = host.camps.find((c) => c.side === team && c.type === 'blue');
        if (homeBlue && host.tick < 110 * HZ) {
          jg.aiGoal = AI_GOAL.JUNGLE;
          jg.aiGoalX = homeBlue.x;
          jg.aiGoalZ = homeBlue.z;
          assigned.add(jg.id);
          continue;
        }
        // If all camps are cleared and no gank is up: NEVER march down Mid soaking laner XP!
        // Instead: catch an unattended turret wave, OR rotate toward soonest-respawning own camp / river!
        const unattendedTower = host.towers
          .filter(
            (t) =>
              t.alive &&
              t.team === team &&
              t.tier <= 3 &&
              (cache.towerMinions.get(t.id) ?? 0) >= 3 &&
              !host.heroes.some(
                (a) => a.alive && a.team === team && a.id !== jg.id && near(a, t, 1500),
              ),
          )
          .sort((a, b) => dist2(jg, a) - dist2(jg, b))[0];
        if (unattendedTower && near(jg, unattendedTower, 3400)) {
          jg.aiGoal = AI_GOAL.DEFEND;
          jg.aiLane = unattendedTower.lane;
          jg.aiGoalX = unattendedTower.x;
          jg.aiGoalZ = unattendedTower.z;
          assigned.add(jg.id);
          continue;
        }
        const nextOwnCamp = host.camps
          .filter((c) => !c.epic && c.side === team && c.respawnAt > host.tick)
          .sort((a, b) => a.respawnAt - b.respawnAt)[0];
        if (nextOwnCamp) {
          jg.aiGoal = AI_GOAL.JUNGLE;
          jg.aiGoalX = nextOwnCamp.x;
          jg.aiGoalZ = nextOwnCamp.z;
          assigned.add(jg.id);
          continue;
        }
        // Fallback: patrol river near Dragon / Mid without stealing lane waves!
        jg.aiGoal = AI_GOAL.JUNGLE;
        jg.aiGoalX = DRAGON_PIT.x;
        jg.aiGoalZ = DRAGON_PIT.z;
        assigned.add(jg.id);
      }

      // Remaining unassigned bots stay in their natural lane
      for (const a of allies) {
        if (assigned.has(a.id)) continue;
        a.aiGoal = AI_GOAL.LANE;
        a.aiLane = a.lane < 3 ? a.lane : 1;
      }
    }

    // 4. SUPPORT LANING & TEAM PLAY (Azura plays Bot lane independently — NEVER stalks Jungler/Mid!)
    //    - Early laning: only pairs loosely with her Bot-lane partner when BOTH are actually contesting Bot lane.
    //      If Bot partner recalls, dies, retreats, walks from base, or roams elsewhere, Azura stays in Bot lane!
    //    - Parallel anchor blends the Bot allied wave frontline + partner, offset inward toward (0,0) river flank.
    //    - Mid/Late game: Azura plays naturally with GROUP / OBJECTIVE / DEFEND without tailgating solo allies!
    if (!isMidLate) {
      const botMid = routePoint(team, 2, 5);
      const botT1 = routePoint(team, 2, 4);
      const botT1HomeD2 = dist2(botT1, home);
      for (const sup of allies) {
        if (
          sup.hero !== 'azura' ||
          sup.aiGoal === AI_GOAL.DEFEND ||
          sup.aiGoal === AI_GOAL.OBJECTIVE ||
          sup.aiGoal === AI_GOAL.ROAM
        )
          continue;
        // Partner must be alive, not in fountain, not retreating, AND actually contesting Bot lane (at/past Bot T1)!
        const partner = host.heroes.find(
          (a) =>
            a.alive &&
            a.team === team &&
            a.id !== sup.id &&
            !a.inFountain &&
            !a.retreat &&
            a.lane === 2 &&
            near(a, botMid, 3600) &&
            dist2(a, home) >= botT1HomeD2 - 500 * 500,
        );
        if (partner && near(sup, partner, 1900)) {
          // Anchor to Bot-lane frontline (midpoint of frontmost allied Bot minion near partner & partner)
          let frontBotMinion: Unit | undefined;
          let maxD2 = -1;
          for (const m of cache.teamMinions[team]) {
            if (m.lane !== 2 || !near(m, partner, 1350)) continue;
            const d2 = dist2(m, home);
            if (d2 > maxD2) {
              maxD2 = d2;
              frontBotMinion = m;
            }
          }
          const baseAnchor = frontBotMinion
            ? pt(
                Math.round(partner.x * 0.55 + frontBotMinion.x * 0.45),
                Math.round(partner.z * 0.55 + frontBotMinion.z * 0.45),
              )
            : pt(partner.x, partner.z);
          // Offset cleanly inward toward (0,0) (river/lane-center flank for BOTH teams around the Bot corner!)
          const backSlight = towards(baseAnchor, home, 75);
          const parallelPt = towards(backSlight, pt(0, 0), 230);
          parallelPt.x = clamp(parallelPt.x, LIMIT - 120);
          parallelPt.z = clamp(parallelPt.z, LIMIT - 120);
          sup.aiGoal = AI_GOAL.SUPPORT;
          sup.aiLane = 2;
          sup.aiGoalX = insideGroveOrEdge(parallelPt, 70) ? backSlight.x : parallelPt.x;
          sup.aiGoalZ = insideGroveOrEdge(parallelPt, 70) ? backSlight.z : parallelPt.z;
        } else {
          // Partner is dead/recalled/retreating/walking from base/elsewhere: hold Bot lane independently!
          sup.aiGoal = AI_GOAL.LANE;
          sup.aiLane = 2;
        }
      }
    }
  }
}

// ==================== ADAPTIVE ITEMIZATION & SKILL LEVELING ====================
export function smartBotBuild(host: BotHost, u: Unit) {
  // Skill leveling: unlock optimal Level 1-3 kit, max R at 6/11/16, follow champion priority
  const levelOrder = u.hero === 'azura' ? [2, 1, 0] : heroes[u.hero].priority;
  while (u.points > 0) {
    let pick: number | undefined;
    if (u.canLearn(3)) pick = 3;
    else {
      // Unlock all 3 basic skills by level 3 in optimal early order
      pick = levelOrder.find((k) => !u.ranks[k] && u.canLearn(k));
      if (pick === undefined) {
        pick = heroes[u.hero].priority.find((k) => u.canLearn(k));
      }
    }
    if (pick === undefined || !host.botLearn(u, pick)) break;
  }

  if (!u.canShop) return;

  // Build adaptive target list for frontline juggernaut (Garen) based on enemy damage/fed threats
  let targetBuild = builds[u.hero];
  if (u.hero === 'lancelot') {
    const enemyAdc = host.heroes.find((h) => h.team !== u.team && h.hero === 'fee');
    const enemyMages = host.heroes.filter(
      (h) =>
        h.team !== u.team && (h.hero === 'efrigid' || h.hero === 'masamune' || h.hero === 'azura'),
    );
    const apKills = enemyMages.reduce((s, h) => s + h.kills, 0);
    const adFed = (enemyAdc?.kills ?? 0) >= 3 || hasPassive(enemyAdc?.items ?? [], 'bloodthirster');
    if (adFed) {
      targetBuild = [
        ITEM.BERSERKERS_GREAVES,
        ITEM.STRIDEBREAKER,
        ITEM.DEAD_MANS_PLATE,
        ITEM.PHANTOM_DANCER,
        ITEM.BLACK_CLEAVER,
        ITEM.THORNMAIL,
      ];
    } else if (apKills >= 5) {
      targetBuild = [
        ITEM.BERSERKERS_GREAVES,
        ITEM.STRIDEBREAKER,
        ITEM.SPIRIT_VISAGE,
        ITEM.PHANTOM_DANCER,
        ITEM.BLACK_CLEAVER,
        ITEM.DEAD_MANS_PLATE,
      ];
    }
  }

  // Sell starter/potion late game if inventory is full and selling lets us complete a core item
  if (u.items.length === SLOTS) {
    const potion = u.items.findIndex((id) => gear[id].tier === 'consumable');
    const sellIdx = potion >= 0 ? potion : u.items.findIndex((id) => gear[id].tier === 'starter');
    if (sellIdx >= 0) {
      const gold = u.gold + refund(u.items[sellIdx]);
      const remaining = u.items.filter((_, slot) => slot !== sellIdx);
      const upgrade = targetBuild.find((id) => {
        const choice = purchase(remaining, id);
        return (
          !choice.blocked &&
          choice.cost <= gold &&
          purchase(u.items, id).blocked === 'Inventory full'
        );
      });
      if (upgrade !== undefined) {
        host.trade(u, sellIdx, 'sell');
        host.trade(u, upgrade, 'buy');
      }
    }
  }

  for (let guard = 0; guard < 8; guard++) {
    const next = pickFromBuild(u.hero, targetBuild, u.items, u.gold, host.tick, u.lane === 3);
    if (next < 0 || !host.trade(u, next, 'buy')) break;
  }

  // Buy 1 Health Potion early if we have leftover gold (50-299g) and room
  if (
    host.tick < 10 * 60 * HZ &&
    u.items.length < 6 &&
    u.gold >= 50 &&
    u.gold < 300 &&
    !u.items.includes(ITEM.HEALTH_POTION) &&
    !u.items.some((id) => gear[id].tier === 'legendary')
  ) {
    host.trade(u, ITEM.HEALTH_POTION, 'buy');
  }
}

function pickFromBuild(
  hero: HeroId,
  build: number[],
  items: number[],
  gold: number,
  tick: number,
  isJungler = false,
): number {
  const hasCore = items.some((id) => gear[id].tier === 'legendary' || gear[id].tier === 'epic');
  const opening = openingItems(hero, isJungler);
  const starter = opening[0];
  if (!hasCore && tick < 20 * 60 && !items.some((id) => gear[id].tier === 'starter')) {
    const c = purchase(items, starter);
    if (!c.blocked && c.cost <= gold) return starter;
  }
  if (!hasCore && tick < 20 * 60 && items.length < 3 && gold >= 50 && gold < 250) {
    const pots = items.filter((id) => id === ITEM.HEALTH_POTION).length;
    const wantPots = opening.length - 1;
    if (pots < wantPots && !purchase(items, ITEM.HEALTH_POTION).blocked) {
      return ITEM.HEALTH_POTION;
    }
  }
  for (const target of build) {
    if (items.includes(target)) continue;
    const choice = purchase(items, target);
    if (choice.blocked === 'Already equipped' || choice.blocked === 'One pair of boots') continue;
    if (!choice.blocked && choice.cost <= gold) return target;
    // Try buying affordable recipe subcomponents
    const sub = findAffordablePart(target, items, gold);
    if (sub >= 0) return sub;
  }
  return -1;
}

function findAffordablePart(target: number, items: number[], gold: number): number {
  const item = gear[target];
  if (!item.parts) return -1;
  const remaining = items.slice();
  const missing: number[] = [];
  for (const part of item.parts) {
    const idx = remaining.indexOf(part);
    if (idx >= 0) remaining.splice(idx, 1);
    else missing.push(part);
  }
  for (const part of missing) {
    const sub = purchase(items, part);
    if (!sub.blocked && sub.cost <= gold) return part;
  }
  for (const part of missing) {
    const deeper = findAffordablePart(part, items, gold);
    if (deeper >= 0) return deeper;
  }
  return -1;
}

// ==================== CHAMPION-SPECIFIC COMBO & ABILITY AI ====================
function castChampionSpells(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  focusHero: Unit | undefined,
  focusAny: Unit | undefined,
  fight: FightAssessment,
  dodge: DodgeInfo | undefined,
): boolean {
  const tick = host.tick;
  const hpPct = u.hp / Math.max(1, u.max);
  const inFlight = cache.incomingDmg.get(u.id) ?? 0;
  const retreating = u.retreat || fight.stance === 'retreat';

  // ---- SMITE (F): INSTANT EPIC SECURE / STEAL & LARGE CAMP FINISH (EVERY TICK!) ----
  if (u.smiteCharges > 0 && u.smiteCd === 0 && cache.monsters.length > 0) {
    const sDmg = smiteDamage(u, tick);
    for (const m of cache.monsters) {
      if (!m.monsterKind || !near(u, m, SMITE_RANGE + u.radius + m.radius)) continue;
      const spec = monsters[m.monsterKind];
      if (spec.epic && m.hp <= sDmg) {
        if (host.botSmite(u, m.id)) return true;
      }
      if (spec.large && !spec.epic) {
        const epicUp = host.camps.some((c) => c.epic && c.aliveIds.length > 0 && near(u, c, 4000));
        const canSpend = u.smiteCharges >= 2 || !epicUp || hpPct < 0.45;
        if (canSpend && (m.hp <= sDmg || (hpPct < 0.45 && m.hp >= 400))) {
          if (host.botSmite(u, m.id)) return true;
        }
      }
    }
  }

  // ---- CONSUMABLES & DEFENSIVE ACTIVE ITEMS (EVERY TICK) ----
  if (hpPct < 0.76 && u.potionTicks === 0 && (tick - u.lastHit < 4 * HZ || hpPct < 0.62)) {
    const pot = u.items.indexOf(ITEM.HEALTH_POTION);
    if (pot >= 0) host.botUseItem(u, pot);
  }

  // Zhonya's Hourglass: dodge lethal shots, lethal CC ults, or critical HP under focus!
  const zSlot = u.items.indexOf(ITEM.ZHONYAS_HOURGLASS);
  if (zSlot >= 0 && u.itemCds[zSlot] === 0 && u.stasis === 0) {
    const lethalIncoming = inFlight >= u.hp * 0.8;
    const dodgeUrgentUlt = dodge && dodge.urgency >= 95 && (hpPct < 0.55 || fight.enemiesNear >= 2);
    const critFocus = hpPct < 0.34 && tick - u.lastHeroHit < 2 * HZ && fight.enemiesNear >= 1;
    if (lethalIncoming || dodgeUrgentUlt || critFocus) {
      if (host.botUseItem(u, zSlot)) return true;
    }
  }

  const offensiveTick = (tick + u.id) % 3 === 0;

  // ================= 1. FEE (ASHE — MARKSMAN) =================
  if (u.hero === 'fee') {
    // Q: Ranger's Focus — true auto-attack reset right after AA release against hero/tower/siege!
    if (
      u.canCast(0, tick) &&
      focusAny &&
      near(u, focusAny, u.effectiveRange + focusAny.radius + 80)
    ) {
      const worthQ =
        focusAny.kind === 'hero' ||
        focusAny.kind === 'monster' ||
        focusAny.structure ||
        focusAny.siege ||
        fight.enemiesNear > 0;
      const aaResetWindow = u.attackMs > u.intervalMs * 0.42 || u.attackMs === 0;
      if (worthQ && aaResetWindow) {
        host.botCast(u, 0, u);
        return true;
      }
    }

    // R: Enchanted Crystal Arrow — self-peel, lane/teamfight pick, OR cross-map global snipe!
    if (u.canCast(3, tick)) {
      // A) Emergency close-range peel against melee diver
      const diver = cache.visibleEnemies[u.team].find(
        (e) =>
          e.stasis === 0 &&
          (e.hero === 'lancelot' || e.hero === 'masamune' || hpPct < 0.55) &&
          near(u, e, 480) &&
          e.stun === 0,
      );
      if (diver && (hpPct < 0.68 || diver.eSpinTicks > 0 || retreating)) {
        host.botCast(u, 3, leadTarget(u, diver, 250, 1600, 0.5));
        return true;
      }

      // B) Mid-range / Cross-map Global Snipe onto high-value fighting/CC'd/low-HP enemies!
      if (offensiveTick && !retreating) {
        let bestSnipe: Unit | undefined;
        let bestScore = 0;
        for (const e of cache.visibleEnemies[u.team]) {
          if (e.stasis > 0 || e.hp < 90) continue;
          const d = Math.sqrt(dist2(u, e));
          if (d < 500 || d > 8500) continue;
          // Need either nearby allied follow-up OR 1v1 killable in medium range
          const alliesOnTarget = host.heroes.filter(
            (a) => a.alive && a.team === u.team && a.id !== u.id && near(a, e, 1050),
          ).length;
          const inLocalRange = d <= 1800 && (fight.stance === 'allin' || e.hp < e.max * 0.68);
          if (alliesOnTarget === 0 && !inLocalRange) continue;
          const targetFighting =
            tick - e.lastHeroHit < 3 * HZ || e.stun > 0 || e.root > 0 || e.slow > 0;
          if (d > 2200 && !targetFighting) continue;

          // Make sure an enemy tank isn't directly body-blocking the shot to a backline carry
          const aim = leadTarget(u, e, 250, 1600, d > 3000 ? 2.1 : 1.3);
          const blockedByTank = cache.visibleEnemies[u.team].some(
            (other) =>
              other.id !== e.id &&
              other.hero === 'lancelot' &&
              dist2(u, other) < dist2(u, e) &&
              segmentHits(u, aim, other, 130 + other.radius),
          );
          if (blockedByTank && e.hero !== 'lancelot') continue;

          const score =
            ROLE_PRIORITY[e.hero] * 100 +
            alliesOnTarget * 85 +
            Math.min(120, d * 0.03) +
            (targetFighting ? 70 : 0) +
            (1 - e.hp / e.max) * 80;
          if (score > bestScore) {
            bestScore = score;
            bestSnipe = e;
          }
        }
        if (bestSnipe && bestScore >= 210) {
          const d = Math.sqrt(dist2(u, bestSnipe));
          host.botCast(u, 3, leadTarget(u, bestSnipe, 250, 1600, d > 3000 ? 2.1 : 1.3));
          return true;
        }
      }
    }

    // W: Volley — unobstructed poke, retreat slow-peel, or multi-minion waveclear
    if (offensiveTick && u.canCast(1, tick)) {
      const reserveMana = u.ranks[3] > 0 && u.cooldowns[3] < 10 * HZ ? 100 : 0;
      // Retreat peel: slow chasing enemy!
      if (retreating && focusHero && near(u, focusHero, 1100)) {
        host.botCast(u, 1, leadTarget(u, focusHero, 250, 2000, 0.7));
        return true;
      }
      // Poke priority enemy hero if angle isn't heavily minion-blocked
      if (focusHero && near(u, focusHero, 1150) && u.mana >= u.skillCost(1) + reserveMana) {
        const aim = leadTarget(u, focusHero, 250, 2000, 0.8);
        const blockers = countMinionsBlocking(cache, u.team, u, aim, 35);
        if (blockers <= 2 || near(u, focusHero, 650) || fight.stance === 'allin') {
          host.botCast(u, 1, aim);
          return true;
        }
      }
      // Waveclear / multi-last-hit when safe and mana > 55%
      if (
        !focusHero &&
        u.mana > u.maxMana * 0.55 + reserveMana &&
        focusAny?.kind === 'minion' &&
        near(u, focusAny, 1050)
      ) {
        let cluster = 0;
        for (const m of cache.teamMinions[1 - u.team]) {
          if (near(focusAny, m, 320)) cluster++;
        }
        if (cluster >= 3) {
          host.botCast(u, 1, focusAny);
          return true;
        }
      }
    }

    // E: Hawkshot — track enemies who vanish into fog or scout dark river/side lanes!
    if (
      offensiveTick &&
      u.canCast(2, tick) &&
      u.eCharges >= 1 &&
      tick >= u.aiHawkTick &&
      !u.inBase
    ) {
      let scoutPt: Point | undefined;
      // Prioritize recently vanished enemies (1.5s..15s ago) or dark fog chokes
      for (const e of host.heroes) {
        if (!e.alive || e.team === u.team) continue;
        if (cache.visibleEnemies[u.team].includes(e)) continue;
        const lastT = host.lastSeenTick[u.team][e.id];
        if (lastT > 0 && tick - lastT >= Math.round(1.5 * HZ) && tick - lastT <= 25 * HZ) {
          scoutPt = pt(host.lastSeenX[u.team][e.id], host.lastSeenZ[u.team][e.id]);
          break;
        }
      }
      if (!scoutPt && fight.enemiesNear === 0 && tick > 90 * HZ) {
        const spots = [
          DRAGON_PIT,
          BARON_PIT,
          pt(0, 0),
          routePoint(u.team, 0, 5),
          routePoint(u.team, 2, 5),
        ];
        scoutPt = spots[(Math.floor(tick / (30 * HZ)) + u.id) % spots.length];
      }
      if (scoutPt && !near(u, scoutPt, 1250)) {
        u.aiHawkTick = tick + 25 * HZ;
        host.botCast(u, 2, scoutPt);
        return true;
      }
    }
    return false;
  }

  // ================= 2. LANCELOT (GAREN — JUGGERNAUT) =================
  if (u.hero === 'lancelot') {
    // W: Courage — reactive Tenacity (60% for 0.75s) + Shield + 4s 30% DR against incoming CC or burst!
    if (u.canCast(1, tick)) {
      const incomingCC = dodge && dodge.urgency >= 75;
      const takingBurst =
        (tick - u.lastHeroHit < HZ && (hpPct < 0.84 || fight.enemiesNear >= 2)) ||
        inFlight >= u.max * 0.14;
      const towerAggro = host.towers.some(
        (t) => t.alive && t.team !== u.team && t.aggro === u.id && tick < t.angryUntil,
      );
      if (incomingCC || takingBurst || towerAggro) {
        host.botCast(u, 1, u);
        return true;
      }
    }

    // R: Demacian Justice — exact True Damage lethal execute!
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      for (const e of cache.visibleEnemies[u.team]) {
        if (e.stasis > 0 || !near(u, e, 400 + u.radius + e.radius)) continue;
        const missing = Math.max(0, e.max - e.hp);
        const trueDmg = [150, 300, 450][r] + missing * [0.25, 0.3, 0.35][r];
        const effHp = e.hp + e.totalShield;
        // Execute if guaranteed lethal (don't overkill a 40 HP target already in 1-AA reach if safe)
        const trivialAA =
          near(u, e, u.effectiveRange + u.radius + e.radius) &&
          u.attackMs === 0 &&
          effHp < estimateBasicDamage(u, e, tick) * 0.7 &&
          hpPct > 0.5 &&
          fight.enemiesNear === 1;
        if (effHp <= trueDmg * 1.03 && !trivialAA) {
          // Cancel E spin if needed so R casts cleanly
          if (u.eSpinTicks > 0 && u.isRecastReady(2, tick)) host.botCast(u, 2, u);
          host.botCast(u, 3, e);
          return true;
        }
      }
    }

    // Q: Decisive Strike — slow cleanse, true AA reset (AA -> Q -> E), gap-close silence, or tower reset!
    if (u.canCast(0, tick) && u.eSpinTicks === 0) {
      // 1) Instant slow cleanse while retreating or chasing!
      if (u.slow > 0 && u.slowPct >= 20 && (retreating || focusHero)) {
        host.botCast(u, 0, u);
        return true;
      }
      // 2) Retreat speed burst
      if (retreating && fight.enemiesNear > 0) {
        host.botCast(u, 0, u);
        return true;
      }
      // 3) True AA reset right after melee auto-attack release on champion, tower, siege, OR monster!
      if (
        focusAny &&
        (focusAny.kind === 'hero' ||
          focusAny.kind === 'monster' ||
          focusAny.structure ||
          focusAny.siege) &&
        near(u, focusAny, u.effectiveRange + focusAny.radius + 70) &&
        u.attackMs > u.intervalMs * 0.42
      ) {
        host.botCast(u, 0, u);
        return true;
      }
      // 4) Gap-close to silence priority enemy champion
      if (
        focusHero &&
        fight.stance !== 'defensive' &&
        near(u, focusHero, 680) &&
        !near(u, focusHero, 240)
      ) {
        host.botCast(u, 0, u);
        return true;
      }
    }

    // Stridebreaker Active: 450-radius AoE + 35% slow to stick onto fleeing targets before/during spin!
    const stride = u.items.indexOf(ITEM.STRIDEBREAKER);
    if (stride >= 0 && u.itemCds[stride] === 0 && focusHero && near(u, focusHero, 430)) {
      host.botUseItem(u, stride);
    }

    // E: Judgment — spin after landing Q silence (or waveclear), AND early recast cancel if target escapes!
    if (u.eSpinTicks > 0) {
      if (u.isRecastReady(2, tick)) {
        const heroInSpin = cache.visibleEnemies[u.team].some(
          (e) => e.stasis === 0 && near(u, e, 360),
        );
        const canChaseWithQ = !heroInSpin && focusHero && u.canCast(0, tick);
        if (canChaseWithQ || (retreating && !heroInSpin)) {
          host.botCast(u, 2, u);
          return true;
        }
      }
      return false;
    }

    if (u.canCast(2, tick) && u.qEmpower === 0) {
      // Spin on enemy champion(s) once in range (after Q empower is consumed)
      if (focusHero && near(u, focusHero, 315) && !retreating) {
        host.botCast(u, 2, u);
        return true;
      }
      // Fast-shove minion wave OR clear jungle camp cleanly with E spin!
      if (
        offensiveTick &&
        fight.enemiesNear === 0 &&
        focusAny?.kind === 'monster' &&
        near(u, focusAny, 330)
      ) {
        host.botCast(u, 2, u);
        return true;
      }
      if (offensiveTick && fight.enemiesNear === 0 && focusAny?.kind === 'minion') {
        let minionsNear = 0;
        for (const m of cache.teamMinions[1 - u.team]) if (near(u, m, 330)) minionsNear++;
        if (minionsNear >= 4) {
          host.botCast(u, 2, u);
          return true;
        }
      }
    }
    return false;
  }

  // ================= 3. AZURA (SERAPHINE — SUPPORT / ENCHANTER) =================
  if (u.hero === 'azura') {
    const alliesInW = host.heroes.filter((a) => a.alive && a.team === u.team && near(u, a, 790));
    const hurtAllies = alliesInW.filter((a) => a.hp < a.max * 0.72);
    const criticalAlly = alliesInW.find(
      (a) => a.hp < a.max * 0.45 && (tick - a.lastHit < 2 * HZ || fight.enemiesNear > 0),
    );
    const echoReady = u.echoCount === 2;

    // W: Surround Sound — prioritize Echo W (Shield + AoE Missing-HP Heal!) when allies are hurt!
    if (u.canCast(1, tick)) {
      if (
        echoReady &&
        (hurtAllies.length >= 1 || (alliesInW.length >= 2 && fight.enemiesNear >= 1))
      ) {
        host.botCast(u, 1, u);
        return true;
      }
      if (criticalAlly || (retreating && fight.enemiesNear > 0)) {
        host.botCast(u, 1, u);
        return true;
      }
      // Also use W when already shielded (e.g., teamfight heal trigger) or multiple allies fighting
      if (u.totalShield > 0 && hurtAllies.length >= 1) {
        host.botCast(u, 1, u);
        return true;
      }
    }

    // R: Encore — find optimal line extending through ALLIED and ENEMY champions for multi-charm!
    if (u.canCast(3, tick) && fight.enemiesNear >= 1) {
      let bestDir: Point | undefined;
      let bestScore = 0;
      // Candidate rays: aim through each visible enemy hero OR through an allied frontline hero!
      const anchors: Point[] = [];
      for (const e of cache.visibleEnemies[u.team]) {
        if (e.stasis === 0 && near(u, e, 1180)) anchors.push(leadTarget(u, e, 500, 1600, 0.8));
      }
      for (const a of host.heroes) {
        if (a.alive && a.team === u.team && a.id !== u.id && near(u, a, 1150)) {
          anchors.push(pt(a.x, a.z));
        }
      }

      for (const anchor of anchors) {
        if (near(u, anchor, 10)) continue;
        // Simulate Encore ray range extensions through touched champions (ally or enemy)
        let maxLen = 1200;
        const dirEnd = towards(u, anchor, 3600, true);
        // Check allies/enemies touched along initial 1200 -> extend up to 2400/3200
        let extended = true;
        const touched = new Set<number>();
        while (extended && maxLen < 3200) {
          extended = false;
          const segEnd = towards(u, dirEnd, maxLen);
          for (const h of host.heroes) {
            if (!h.alive || h.id === u.id || touched.has(h.id)) continue;
            if (h.team !== u.team && !cache.visibleEnemies[u.team].includes(h)) continue;
            if (segmentHits(u, segEnd, h, 160 + h.radius)) {
              touched.add(h.id);
              maxLen = Math.min(3200, maxLen + 1200);
              extended = true;
            }
          }
        }
        const finalEnd = towards(u, dirEnd, maxLen);
        let hits = 0;
        let lineScore = 0;
        for (const e of cache.visibleEnemies[u.team]) {
          if (e.stasis > 0) continue;
          const pred = leadTarget(u, e, 500, 1600, 0.75);
          if (segmentHits(u, finalEnd, pred, 155 + e.radius)) {
            hits++;
            lineScore += ROLE_PRIORITY[e.hero] * 100 + (1 - e.hp / e.max) * 40;
          }
        }
        if (hits >= 2) lineScore += hits * 110;
        // Single-target Encore is worthwhile if allies can follow up or peeling a diver off carry
        const goodSingle = hits === 1 && (fight.alliesNear >= 2 || (retreating && hpPct < 0.45));
        if ((hits >= 2 || goodSingle) && lineScore > bestScore) {
          bestScore = lineScore;
          bestDir = anchor;
        }
      }
      if (bestDir && bestScore >= 135) {
        host.botCast(u, 3, bestDir);
        return true;
      }
    }

    if (!offensiveTick) return false;

    // E: Beat Drop — Echo E (Slow->Root!), CC-escalation follow-up on slowed/rooted foes, or peel!
    if (u.canCast(2, tick) && focusHero && near(u, focusHero, 1250)) {
      // If we're holding Echo for an urgent W heal (W off CD soon & hurt allies), don't waste Echo on poke
      const holdEchoForW = echoReady && u.cooldowns[1] <= 2 * HZ && hurtAllies.length >= 1;
      if (!holdEchoForW) {
        const bestE =
          cache.visibleEnemies[u.team].find(
            (e) =>
              e.stasis === 0 &&
              near(u, e, 1220) &&
              (e.slow > 0 || e.root > 0 || e.charm > 0 || e.stun > 0),
          ) ?? focusHero;
        const aim = leadTarget(u, bestE, 250, 1200, 0.9);
        host.botCast(u, 2, aim);
        return true;
      }
    }

    // Q: High Note — missing-HP burst onto champions, epic objectives, OR solo waveclear when holding lane alone!
    if (u.canCast(0, tick)) {
      const holdEchoForW = echoReady && u.cooldowns[1] <= 2 * HZ && hurtAllies.length >= 1;
      if (focusHero && near(u, focusHero, 890)) {
        const holdEchoForE = echoReady && u.canCast(2, tick) && focusHero.hp > focusHero.max * 0.48;
        if (!holdEchoForW && !holdEchoForE) {
          host.botCast(u, 0, leadTarget(u, focusHero, 250, 1300, 0.85));
          return true;
        }
      } else if (
        !holdEchoForW &&
        u.mana > u.maxMana * 0.35 &&
        focusAny?.kind === 'monster' &&
        near(u, focusAny, 880)
      ) {
        host.botCast(u, 0, focusAny);
        return true;
      } else if (
        !holdEchoForW &&
        fight.enemiesNear === 0 &&
        u.mana > u.maxMana * 0.45 &&
        focusAny?.kind === 'minion' &&
        near(u, focusAny, 880)
      ) {
        const carryNearby = host.heroes.some(
          (a) =>
            a.alive && a.team === u.team && a.id !== u.id && a.hero !== 'azura' && near(u, a, 920),
        );
        if (!carryNearby) {
          let cluster = 0;
          for (const m of cache.teamMinions[1 - u.team]) {
            if (near(focusAny, m, 340)) cluster++;
          }
          if (cluster >= 3) {
            host.botCast(u, 0, focusAny);
            return true;
          }
        }
      }
    }
    return false;
  }

  // ================= 4. MASAMUNE (AKALI — ASSASSIN) =================
  if (u.hero === 'masamune') {
    // R2: Perfect Execution Recast (1x..3x missing-HP execute OR emergency escape!)
    if (u.isRecastReady(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      const expiringSoon = u.r2Until - tick <= 14;
      let bestAim: Point | undefined;
      let bestScore = 0;

      for (const e of cache.visibleEnemies[u.team]) {
        if (e.stasis > 0 || !near(u, e, 740)) continue;
        const end = towards(u, e, MASAMUNE_R2_RANGE, true);
        let score = 0;
        let kills = 0;
        for (const other of cache.visibleEnemies[u.team]) {
          if (other.stasis > 0 || !segmentHits(u, end, other, 110 + other.radius)) continue;
          const missingRatio = Math.min(1, (other.max - other.hp) / Math.max(1, other.max * 0.7));
          const raw = ([70, 140, 210][r] + u.ap * 0.3) * (1 + 2 * missingRatio);
          const dmg = mitigated(raw, 'magic', u, other, tick);
          const effHp = other.hp + other.totalShield;
          if (effHp <= dmg * 1.05) {
            kills++;
            score += 320;
          } else if (other.hp < other.max * 0.38) {
            score += 180;
          } else if (expiringSoon) {
            score += 90;
          }
        }
        // Avoid dashing straight into enemy fountain or un-tanked turret unless securing a kill!
        const endTower = enemyTowerAt(host, u.team, end, 0);
        if (endTower && (cache.towerMinions.get(endTower.id) ?? 0) === 0 && kills === 0)
          score -= 240;
        if (near(end, fountains[1 - u.team], 750)) score -= 9999;

        if (score > bestScore) {
          bestScore = score;
          bestAim = end;
        }
      }

      if (bestAim && bestScore >= 160) {
        host.botCast(u, 3, bestAim);
        return true;
      }
      // Emergency escape dash with R2 when critically low!
      if ((retreating && hpPct < 0.28 && fight.enemiesNear > 0) || (expiringSoon && bestAim)) {
        const escapePt =
          retreating && hpPct < 0.28 ? towards(u, bases[u.team], 750, true) : bestAim!;
        host.botCast(u, 3, escapePt);
        return true;
      }
    }

    // E2: Shuriken Flip Dash — check turret/outnumbered safety before taking the dash!
    if (u.isRecastReady(2, tick)) {
      const marked = host.get(u.markTarget);
      if (marked?.alive && marked.kind === 'hero' && marked.stasis === 0) {
        const underTower = enemyTowerAt(host, u.team, marked, 10);
        const towerUntanked = underTower && (cache.towerMinions.get(underTower.id) ?? 0) === 0;
        const nearFountain = near(marked, fountains[1 - u.team], 760);
        const enemiesAtMark = cache.visibleEnemies[u.team].filter((e) =>
          near(e, marked, 800),
        ).length;
        const alliesAtMark = host.heroes.filter(
          (a) => a.alive && a.team === u.team && a.id !== u.id && near(a, marked, 900),
        ).length;
        const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
        const e2Dmg = mitigated(
          [70, 131, 192, 253, 315][r] + u.power * 0.595 + u.ap * 0.84,
          'magic',
          u,
          marked,
          tick,
        );
        const lethal = marked.hp + marked.totalShield <= e2Dmg * 1.25;
        const safeDash =
          !nearFountain &&
          (!towerUntanked || (lethal && hpPct > 0.42)) &&
          (lethal || (hpPct > 0.36 && alliesAtMark + 1 >= enemiesAtMark));
        if (safeDash) {
          host.botCast(u, 2, marked);
          return true;
        }
      }
    }

    // W: Twilight Shroud — drop in active champ combat for +100 Energy, invisibility & dodge focus!
    if (u.canCast(1, tick) && fight.enemiesNear > 0 && focusHero && near(u, focusHero, 680)) {
      const needEnergy = u.mana < 80;
      const underFire = hpPct < 0.68 || fight.enemiesNear >= 2 || tick - u.lastHeroHit < HZ;
      if (needEnergy || underFire) {
        host.botCast(u, 1, u);
        return true;
      }
    }

    // R1: Perfect Execution engage onto priority squishy / wounded enemy in winnable fight
    if (
      u.canCast(3, tick) &&
      focusHero &&
      near(u, focusHero, 675) &&
      (fight.stance === 'allin' ||
        (fight.stance === 'trade' && focusHero.hp < focusHero.max * 0.72))
    ) {
      const underUntanked = enemyTowerAt(host, u.team, focusHero, 0);
      const safeTower =
        !underUntanked ||
        (cache.towerMinions.get(underUntanked.id) ?? 0) > 0 ||
        focusHero.hp < focusHero.max * 0.35;
      if (safeTower) {
        host.botCast(u, 3, focusHero);
        return true;
      }
    }

    // E1: Shuriken Flip — check minion line-of-sight! Also use E1 backflip to escape lethal danger!
    if (u.canCast(2, tick) && !u.isRecastReady(2, tick)) {
      if (retreating && focusHero && near(u, focusHero, 550) && hpPct < 0.34) {
        // Flip backward away from pursuer!
        host.botCast(u, 2, focusHero);
        return true;
      }
      if (offensiveTick && focusHero && near(u, focusHero, 780) && !retreating) {
        const aim = leadTarget(u, focusHero, 250, 1800, 0.75);
        if (countMinionsBlocking(cache, u.team, u, aim, 55) === 0) {
          host.botCast(u, 2, aim);
          return true;
        }
      }
    }

    // Q: Five Point Strike — 500-unit cone (outer edge slows 50% + creates Assassin's Mark ring!)
    if (u.canCast(0, tick)) {
      // If we're < 170 units from crossing our active Assassin's Mark ring edge, step out FIRST so Q doesn't overwrite it!
      const activeRing = cache.assassinRings.get(u.id);
      const aboutToCrossRing =
        u.passiveReady === 0 &&
        !!activeRing &&
        near(u, activeRing, activeRing.radius) &&
        dist2(u, activeRing) >= 330 * 330;
      // If passive Swinging Kama is already ready AND we're in empowered AA range, weave the AA first unless Q kills!
      const saveForPassiveAA =
        u.passiveReady > 0 &&
        u.attackMs === 0 &&
        focusHero &&
        near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius) &&
        focusHero.hp > u.max * 0.2;
      if (
        !aboutToCrossRing &&
        !saveForPassiveAA &&
        focusHero &&
        near(u, focusHero, 490 + focusHero.radius)
      ) {
        host.botCast(u, 0, leadTarget(u, focusHero, 250, 4000, 0.3));
        return true;
      }
      // Jungle clear with Q (Akali Jungler rapid clear!)
      if (focusAny?.kind === 'monster' && near(u, focusAny, 480) && u.mana >= u.skillCost(0)) {
        host.botCast(u, 0, focusAny);
        return true;
      }
      // Q-farm low-HP minions (classic LoL Akali wave CS when energy >= 120!)
      if (u.mana >= 120 && focusAny?.kind === 'minion' && near(u, focusAny, 480)) {
        const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
        const qDmg = mitigated(
          [45, 70, 95, 120, 145][r] + u.power * 0.65 + u.ap * 0.6,
          'magic',
          u,
          focusAny,
          tick,
        );
        let lowCount = 0;
        let cluster = 0;
        for (const m of cache.teamMinions[1 - u.team]) {
          if (!near(focusAny, m, 240)) continue;
          cluster++;
          if (m.hp <= qDmg) lowCount++;
        }
        if (
          lowCount >= 2 ||
          (focusAny.siege && focusAny.hp <= qDmg) ||
          (focusAny.hp <= qDmg && !near(u, focusAny, 220)) ||
          (fight.enemiesNear === 0 && u.mana >= 150 && cluster >= 3)
        ) {
          host.botCast(u, 0, focusAny);
          return true;
        }
      }
    }
    return false;
  }

  // ================= 5. EFRIGID (LISSANDRA — CONTROL BATTLE MAGE) =================
  if (u.hero === 'efrigid') {
    // E2: Glacial Path Blink Recast (check EVERY tick while claw is flying!)
    if (u.isRecastReady(2, tick)) {
      const claw = cache.claws.get(u.id);
      if (claw) {
        const home = bases[u.team];
        const clawIsEscape = dist2(claw.b, home) < dist2(u, home);
        if (clawIsEscape) {
          // Blink as soon as claw reaches deep safety (>= 650 traveled or nearly done or enemy right on us!)
          const urgentEscape =
            claw.traveled >= 720 ||
            near(claw.head, claw.b, 90) ||
            cache.visibleEnemies[u.team].some((e) => near(u, e, 280));
          if (urgentEscape && claw.traveled >= 280) {
            host.botCast(u, 2, claw.head);
            return true;
          }
        } else {
          // Engage blink: blink right when claw enters W root range (<= 360) of target hero & safe!
          const targetNearClaw = cache.visibleEnemies[u.team].find(
            (e) => e.stasis === 0 && near(claw.head, e, 360),
          );
          const towerAtClaw = enemyTowerAt(host, u.team, claw.head, 0);
          const safeClaw = !towerAtClaw || (cache.towerMinions.get(towerAtClaw.id) ?? 0) > 0;
          if (
            targetNearClaw &&
            safeClaw &&
            hpPct > 0.45 &&
            (u.canCast(1, tick) || u.canCast(3, tick))
          ) {
            host.botCast(u, 2, claw.head);
            return true;
          }
        }
      }
    }

    // R: Frozen Tomb — Self-Stasis + Heal + AoE Blizzard vs Enemy Lockdown Stun!
    if (u.canCast(3, tick)) {
      const enemiesInBlizz = cache.visibleEnemies[u.team].filter(
        (e) => e.stasis === 0 && near(u, e, 530),
      );
      const urgentDodgeSelfR = dodge && dodge.urgency >= 95 && hpPct < 0.56;
      const shouldSelfR =
        (hpPct < 0.42 && (enemiesInBlizz.length > 0 || inFlight >= u.hp * 0.65)) ||
        (enemiesInBlizz.length >= 2 && hpPct < 0.66) ||
        urgentDodgeSelfR;
      if (shouldSelfR) {
        host.botCast(u, 3, u); // Self-cast Frozen Tomb!
        return true;
      }

      // Enemy-cast R: lock down highest-priority carry/diver within 550 range!
      const lockTarget = pickPriorityHero(host, cache, u, 540);
      if (
        lockTarget &&
        (fight.alliesNear >= 2 || fight.stance === 'allin' || lockTarget.hp < lockTarget.max * 0.68)
      ) {
        host.botCast(u, 3, lockTarget);
        return true;
      }
    }

    // W: Ring of Frost — instant AoE Root with clean CC chaining (don't overlap R stun!)
    if (u.canCast(1, tick)) {
      const inW = cache.visibleEnemies[u.team].filter(
        (e) => e.stasis === 0 && near(u, e, 440 + e.radius),
      );
      if (inW.length > 0) {
        // Chain cleanly: cast immediately if any enemy in W is NOT stunned > 6 ticks (or >= 2 enemies!)
        const readyToChain = inW.some((e) => e.stun <= 6 && e.charm <= 6);
        if (readyToChain || inW.length >= 2 || retreating) {
          host.botCast(u, 1, u);
          return true;
        }
      }
    }

    // E1: Glacial Path — launch Escape claw when retreating, OR Engage claw when all-inning with W/R!
    if (u.canCast(2, tick) && u.clawId < 0) {
      if (retreating && fight.enemiesNear > 0 && hpPct < 0.4) {
        host.botCast(u, 2, towards(u, bases[u.team], 1000, true));
        return true;
      }
      if (
        offensiveTick &&
        fight.stance === 'allin' &&
        hpPct > 0.58 &&
        focusHero &&
        !near(u, focusHero, 460) &&
        near(u, focusHero, 980) &&
        (u.canCast(1, tick) || u.canCast(3, tick))
      ) {
        const towerNearTarget = enemyTowerAt(host, u.team, focusHero, 0);
        if (!towerNearTarget || (cache.towerMinions.get(towerNearTarget.id) ?? 0) > 0) {
          host.botCast(u, 2, leadTarget(u, focusHero, 250, 850, 0.9));
          return true;
        }
      }
    }

    // Q: Ice Shard — direct velocity-led shot OR pro minion-shatter extension (725 -> 925 range)!
    if (offensiveTick && u.canCast(0, tick)) {
      // A) Direct shot at priority hero within 710 range
      if (focusHero && near(u, focusHero, 710)) {
        host.botCast(u, 0, leadTarget(u, focusHero, 250, 2200, 0.55));
        return true;
      }
      // B) Shatter geometry trick: enemy champion standing 710..910 away behind a frontline minion!
      if (focusHero && near(u, focusHero, 910) && !near(u, focusHero, 700)) {
        for (const m of cache.teamMinions[1 - u.team]) {
          if (!near(u, m, 710)) continue;
          const shatterEnd = towards(u, m, Math.sqrt(dist2(u, m)) + 200, true);
          if (segmentHits(m, shatterEnd, focusHero, 135 + focusHero.radius)) {
            host.botCast(u, 0, m);
            return true;
          }
        }
      }
      // Jungle / Epic clear with Lissandra Q
      if (u.mana > u.maxMana * 0.35 && focusAny?.kind === 'monster' && near(u, focusAny, 700)) {
        host.botCast(u, 0, focusAny);
        return true;
      }
      // C) Waveclear or multi-CS with Q Ice Shard when healthy mana
      if (u.mana > u.maxMana * 0.45 && focusAny?.kind === 'minion' && near(u, focusAny, 700)) {
        const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
        const qDmg = mitigated(
          [80, 115, 150, 185, 220][r] + u.ap * 0.85,
          'magic',
          u,
          focusAny,
          tick,
        );
        let lowCount = 0;
        let cluster = 0;
        for (const m of cache.teamMinions[1 - u.team]) {
          if (!near(focusAny, m, 240)) continue;
          cluster++;
          if (m.hp <= qDmg) lowCount++;
        }
        if (
          lowCount >= 2 ||
          (focusAny.siege && focusAny.hp <= qDmg) ||
          (!focusHero && cluster >= 3)
        ) {
          host.botCast(u, 0, focusAny);
          return true;
        }
      }
    }
  }

  return false;
}

// ==================== PRECISION LAST-HITTING & WAVE TARGETING ====================
interface MinionPlan {
  target?: Unit;
  prepMinion?: Unit;
  isLethal: boolean;
}

function pickMinionPlan(host: BotHost, cache: AiCache, u: Unit, enemiesNear: number): MinionPlan {
  const foes = cache.teamMinions[1 - u.team];
  const reach = u.effectiveRange + u.radius;
  const searchR = reach + 420;
  const isSupport = u.hero === 'azura' && hasPassive(u.items, 'worldAtlas');
  const allyCarryNear =
    isSupport &&
    host.heroes.some(
      (a) => a.alive && a.team === u.team && a.id !== u.id && a.hero !== 'azura' && near(u, a, 920),
    );

  let bestKill: Unit | undefined;
  let bestKillScore = -Infinity;
  let prepMinion: Unit | undefined;
  let prepLowHp = Infinity;
  let bestPush: Unit | undefined;
  let bestPushScore = -Infinity;

  const tick = host.tick;

  for (const m of foes) {
    const d = Math.sqrt(dist2(u, m));
    if (d > searchR + m.radius) continue;
    // Don't walk deep into an un-tanked enemy tower just for 1 minion!
    const t = enemyTowerAt(host, u.team, m, 20);
    if (t && (cache.towerMinions.get(t.id) ?? 0) === 0 && d > reach + m.radius) continue;

    const myDmg = host.lastHitDamage(u, m);
    const walkTicks =
      d > reach + m.radius
        ? Math.ceil((d - reach - m.radius) / Math.max(10, u.distancePerTick))
        : 0;
    const travelTicks =
      u.projectile > 0 ? Math.max(1, Math.round((Math.min(d, reach) * HZ) / u.projectile)) : 0;
    const myHitTick = tick + walkTicks + u.windup + travelTicks;

    // Exact arrival math: sum ALL in-flight shots AND mid-windup attacks landing strictly BEFORE our hit!
    let dmgBeforeMe = 0;
    let dmgAfterMe = 0;
    const shots = cache.shotsByTarget.get(m.id);
    if (shots) {
      for (const s of shots) {
        if (s.at < myHitTick) dmgBeforeMe += s.damage;
        else dmgAfterMe += s.damage;
      }
    }
    const winds = cache.windingByTarget.get(m.id);
    if (winds) {
      for (const w of winds) {
        if (w.at < myHitTick) dmgBeforeMe += w.dmg;
        else dmgAfterMe += w.dmg;
      }
    }
    const attackers = cache.minionTargeters.get(m.id) ?? 0;
    const hpAtMyHit = m.hp - dmgBeforeMe;

    // 1. Exact lethal last-hit window: ONLY swing when hpAtMyHit <= myDmg so we NEVER leave a minion at 5 HP!
    if (hpAtMyHit > 0 && hpAtMyHit <= myDmg) {
      // Support World Atlas etiquette: let allied carry take CS unless minion is dying to shots/minions unattended
      if (allyCarryNear && hpAtMyHit > dmgAfterMe + 18) continue;
      const troopBonus =
        m.troop === 'super' ? 320 : m.troop === 'siege' ? 260 : m.troop === 'melee' ? 95 : 55;
      const urgencyBonus = dmgAfterMe >= hpAtMyHit ? 160 : 0;
      const score = troopBonus + urgencyBonus - d * 0.22 + (myDmg - hpAtMyHit) * 0.6;
      if (score > bestKillScore) {
        bestKillScore = score;
        bestKill = m;
      }
      continue;
    }

    // 2. Minion dropping soon into last-hit threshold: stay positioned right next to it and wait!
    if (
      !allyCarryNear &&
      (attackers >= 1 || dmgAfterMe > 0) &&
      hpAtMyHit > myDmg &&
      hpAtMyHit <= myDmg * 2.2 &&
      d <= reach + m.radius + 280
    ) {
      if (hpAtMyHit < prepLowHp) {
        prepLowHp = hpAtMyHit;
        prepMinion = m;
      }
      continue; // Don't prematurely chip THIS minion and leave it at 10 HP for casters to steal!
    }

    // 3. Healthy push / trim target (prefer untouched healthy minions so we never sabotage our own last-hits!)
    if (!allyCarryNear) {
      const pushScore =
        (m.troop === 'super' ? 220 : m.troop === 'siege' ? 110 : 0) + m.hp * 0.22 - d * 0.35;
      if (pushScore > bestPushScore) {
        bestPushScore = pushScore;
        bestPush = m;
      }
    }
  }

  if (bestKill) return { target: bestKill, isLethal: true };

  // If a minion is about to enter last-hit HP under allied minion fire, hold AA so we NEVER miss the CS!
  if (prepMinion) {
    const prepDmg = host.lastHitDamage(u, prepMinion);
    const prepAttackers = cache.minionTargeters.get(prepMinion.id) ?? 0;
    const earlyLane = tick < 12 * 60 * HZ && enemiesNear > 0;
    if (prepLowHp <= prepDmg * 1.75 || prepAttackers >= 2 || earlyLane || !bestPush) {
      return { target: undefined, prepMinion, isLethal: false };
    }
  }

  return { target: bestPush, prepMinion, isLethal: false };
}

// Pick best unlocked structure in reach (Nexus > Inhibitor > Turret when covered by minions!)
function pickStructureTarget(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  maxRange: number,
): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = -Infinity;
  const candidates: Unit[] = [host.cores[1 - u.team], ...host.inhibitors, ...host.towers];
  for (const s of candidates) {
    if (!s.alive || s.team === u.team || host.locked(s)) continue;
    const d = Math.sqrt(dist2(u, s));
    if (d > maxRange + u.radius + s.radius) continue;
    if (s.kind === 'tower') {
      const covered = (cache.towerMinions.get(s.id) ?? 0) > 0;
      // Never hit an un-tanked turret unless it's almost dead (< 280 HP) and we're healthy
      if (!covered && !(s.hp < 280 && u.hp > u.max * 0.6)) continue;
    }
    const score =
      (s.kind === 'core' ? 1000 : s.kind === 'inhibitor' ? 700 : 400) - d * 0.2 - s.hp * 0.02;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

// ==================== MAIN BOT TICK CONTROLLER ====================
export function stepBot(host: BotHost, cache: AiCache, u: Unit) {
  const tick = host.tick;
  const home = bases[u.team];
  const hpPct = u.hp / Math.max(1, u.max);
  const manaPct = heroes[u.hero].resource === 'mana' && u.maxMana > 0 ? u.mana / u.maxMana : 1;

  // 1. FOUNTAIN RECOVERY: stay until fully topped off before running back out!
  if (u.inFountain) {
    if (hpPct < 0.94 || manaPct < 0.88) {
      u.retreat = false;
      return;
    }
    u.retreat = false;
  }

  // 2. SITUATIONAL AWARENESS
  const fight = assessFight(host, cache, u);
  const dodge = findDodge(host, cache, u);
  const focusHero = pickPriorityHero(host, cache, u, 1180);

  // Hysteresis for retreat mode (Garen heals in lane with Perseverance when safe!)
  if (fight.stance === 'retreat') u.retreat = true;
  else if (hpPct > 0.65 && manaPct > 0.35) u.retreat = false;
  else if (u.hero === 'lancelot' && hpPct > 0.32 && fight.enemiesNear === 0 && u.gold < 1300) {
    u.retreat = false;
  }

  // 3. EMERGENCY RETREAT & SAFE RECALL
  if (u.retreat) {
    // Allow defensive/escape spells (Garen Q/W, Lissandra E/W/R, Akali W/E1/R2, Azura W, Ashe W/R)
    if (castChampionSpells(host, cache, u, focusHero, focusHero, fight, dodge)) {
      if (u.casting || u.stasis > 0) return;
    }
    // Active dodge while retreating!
    if (dodge && dodge.urgency >= 55) {
      host.botMove(u, dodge.point);
      return;
    }
    // Recall cleanly behind nearest allied turret or safely out of vision/minion path!
    const enemyClose = cache.visibleEnemies[u.team].some((e) => near(u, e, 1250));
    const minionClose = cache.teamMinions[1 - u.team].some((m) => near(u, m, 900));
    const nearestAlliedTower = host.towers
      .filter((t) => t.alive && t.team === u.team && dist2(t, home) < dist2(u, home) + 500 * 500)
      .sort((a, b) => dist2(u, a) - dist2(u, b))[0];
    const behindTower =
      nearestAlliedTower &&
      near(u, nearestAlliedTower, 700) &&
      dist2(u, home) <= dist2(nearestAlliedTower, home) + 120 * 120;

    if (
      !enemyClose &&
      !minionClose &&
      tick - u.lastHit > 3 * HZ &&
      (behindTower || !near(u, home, 3600))
    ) {
      // If we're close to our allied tower, step right behind it first so incoming minions won't cancel Recall!
      if (nearestAlliedTower && near(u, nearestAlliedTower, 1300) && !behindTower) {
        const safeSpot = towards(nearestAlliedTower, home, 360);
        moveSmart(host, u, safeSpot);
        return;
      }
      host.botRecall(u);
      return;
    }
    moveSmart(host, u, fountains[u.team]);
    return;
  }

  // 4. HIGH-PRIORITY SKILLSHOT DODGE (Ashe R, Seraphine R/E, Akali E)
  if (dodge && dodge.urgency >= 72) {
    // Let reactive defensive abilities (Garen W, Zhonya's, Lissandra Self-R) trigger too
    if (castChampionSpells(host, cache, u, focusHero, focusHero, fight, dodge)) {
      if (u.casting || u.stasis > 0) return;
    }
    host.botMove(u, dodge.point);
    return;
  }

  // 5. TURRET FOCUS LOCK, AGGRO & PREEMPTIVE LAST-MINION SAFETY!
  const enemyTower = enemyTowerAt(host, u.team, u, 165);
  if (enemyTower) {
    const takingAggro =
      enemyTower.focus === u.id ||
      enemyTower.winding === u.id ||
      (enemyTower.aggro === u.id && tick < enemyTower.angryUntil);
    const mCount = cache.towerMinions.get(enemyTower.id) ?? 0;
    let lastMinionDying = false;
    if (mCount === 1) {
      const r = enemyTower.range + enemyTower.radius;
      const sole = cache.teamMinions[u.team].find((m) => near(enemyTower, m, r));
      // Exact LoL turret shot damage: 70% caster, 45% melee — exit BEFORE the killing shot lands!
      const thresh = sole?.troop === 'caster' ? 0.75 : sole?.troop === 'melee' ? 0.52 : 0.22;
      if (sole && sole.hp <= sole.max * thresh) lastMinionDying = true;
    }
    const untanked = mCount === 0 || lastMinionDying;
    const lethalDive =
      focusHero &&
      near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius + 80) &&
      focusHero.hp + focusHero.totalShield <= estimateBasicDamage(u, focusHero, tick) * 1.4 &&
      hpPct > 0.6;
    const towerAlmostDead = enemyTower.hp < 240 && hpPct > 0.6;
    if ((takingAggro || untanked) && !lethalDive && !towerAlmostDead) {
      // Step cleanly out of turret range so turret focus resets onto minions!
      if (near(u, enemyTower, enemyTower.range + enemyTower.radius + 140)) {
        const out = towards(enemyTower, u, enemyTower.range + enemyTower.radius + 230, true);
        host.botMove(u, insideGroveOrEdge(out) ? home : out);
        return;
      }
    }
  }

  // 6. SMART GOLD-SPIKE RECALL (clear the wave FIRST, then recall with >= 1350g or Legendary spike!)
  if (
    !u.inBase &&
    u.aiGoal !== AI_GOAL.DEFEND &&
    fight.enemiesNear === 0 &&
    tick - u.lastHit > 4 * HZ &&
    u.gold >= 1350 &&
    recommended(u.hero, u.items, u.gold, tick, u.lane === 3) >= 0
  ) {
    const myTowerUnderSiege = host.towers.some(
      (t) =>
        t.alive &&
        t.team === u.team &&
        near(u, t, 1500) &&
        (cache.towerMinions.get(t.id) ?? 0) >= 2,
    );
    const enemyMinionNear = cache.teamMinions[1 - u.team].some((m) => near(u, m, 1350));
    const enemyStructNear = !!pickStructureTarget(host, cache, u, 1100);
    if (!myTowerUnderSiege && !enemyMinionNear && !enemyStructNear) {
      host.botRecall(u);
      return;
    }
  }

  // 7. PICK COMBAT TARGET (Structure vs Priority Champion vs Neutral Objective/Camp vs Precision Last-Hit Minion)
  const structureTarget = pickStructureTarget(host, cache, u, 920);
  const minionPlan = pickMinionPlan(host, cache, u, fight.enemiesNear);
  let monsterTarget: Unit | undefined;
  if (
    u.aiGoal === AI_GOAL.JUNGLE ||
    u.aiGoal === AI_GOAL.OBJECTIVE ||
    cache.monsters.some((m) => m.aggro === u.id && near(u, m, 650))
  ) {
    let bestMScore = -Infinity;
    const goalPt = pt(u.aiGoalX, u.aiGoalZ);
    for (const m of cache.monsters) {
      if (!m.monsterKind) continue;
      const spec = monsters[m.monsterKind];
      const mHome = pt(m.homeX, m.homeZ);
      // Match strictly the assigned objective (epic boss at pit) or assigned camp (by camp home, never stray Scuttle!)
      const inFocusCamp =
        u.aiGoal === AI_GOAL.OBJECTIVE
          ? !!spec.epic && near(mHome, goalPt, 450)
          : u.aiGoal === AI_GOAL.JUNGLE && near(mHome, goalPt, 350);
      if (!inFocusCamp && m.aggro !== u.id) continue;
      if (!near(u, m, 1100)) continue;
      const sc = (spec.epic ? 400 : spec.large ? 200 : 80) - Math.sqrt(dist2(u, m)) * 0.25;
      if (sc > bestMScore) {
        bestMScore = sc;
        monsterTarget = m;
      }
    }
  }

  // Target selection priority:
  // - Nexus / Inhibitor in reach when safe > Killable Hero > Last-Hit Minion (early lane!) > Priority Hero > Turret > Push Minion
  let primaryTarget: Unit | undefined;
  const heroInAttackRange =
    focusHero && near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius + 70);
  const lethalMinion = minionPlan.isLethal && !!minionPlan.target;
  const earlyLaning = tick < 12 * 60 * HZ;
  const heroKillable =
    !!focusHero &&
    focusHero.hp + focusHero.totalShield <= estimateSpellKillBurst(u, focusHero, tick) * 1.05;
  const tradingBack =
    !!focusHero &&
    tick - u.lastHeroHit < Math.round(1.5 * HZ) &&
    heroInAttackRange &&
    fight.stance !== 'defensive';

  if (
    structureTarget &&
    (structureTarget.kind === 'core' || structureTarget.kind === 'inhibitor') &&
    fight.stance !== 'defensive'
  ) {
    primaryTarget = structureTarget;
  } else if (focusHero && heroKillable) {
    primaryTarget = focusHero;
  } else if (earlyLaning && lethalMinion && minionPlan.target) {
    // Challenger laning rule: NEVER miss a free last-hit just to trade 1 non-lethal poke!
    primaryTarget = minionPlan.target;
  } else if (
    focusHero &&
    (fight.stance === 'allin' ||
      tradingBack ||
      (fight.stance === 'trade' && heroInAttackRange && !minionPlan.prepMinion))
  ) {
    // Early-game minion aggro discipline: don't dive into 5+ enemy minions at level 1-4 unless killing!
    const badEarlyAggro =
      u.level <= 4 &&
      fight.enemyMinionsNear >= (isRanged(u) ? 6 : 4) &&
      focusHero.hp > focusHero.max * 0.45 &&
      !near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius);
    if (!badEarlyAggro) primaryTarget = focusHero;
  }

  if (!primaryTarget && monsterTarget) {
    primaryTarget = monsterTarget;
  }
  if (!primaryTarget && lethalMinion && minionPlan.target) {
    primaryTarget = minionPlan.target;
  }
  // Don't waste AA cooldown on a turret right when a minion is about to drop into last-hit HP!
  if (!primaryTarget && structureTarget && fight.stance !== 'defensive' && !minionPlan.prepMinion) {
    primaryTarget = structureTarget;
  }
  if (!primaryTarget && minionPlan.target) {
    primaryTarget = minionPlan.target;
  }
  if (
    !primaryTarget &&
    focusHero &&
    fight.stance === 'trade' &&
    !minionPlan.prepMinion &&
    near(u, focusHero, u.effectiveRange + (u.hero === 'azura' ? 270 : 220))
  ) {
    const safeSupPoke =
      u.hero !== 'azura' ||
      (fight.enemyMinionsNear < 6 &&
        (!enemyTowerAt(host, u.team, focusHero, 20) ||
          (cache.towerMinions.get(enemyTowerAt(host, u.team, focusHero, 20)!.id) ?? 0) > 0));
    if (safeSupPoke) primaryTarget = focusHero;
  }

  u.target = primaryTarget?.id ?? -1;

  // 8. CHAMPION COMBO & SPELL CASTING
  if (
    castChampionSpells(
      host,
      cache,
      u,
      focusHero,
      primaryTarget ?? minionPlan.prepMinion,
      fight,
      dodge,
    )
  ) {
    if (u.casting || u.stasis > 0) return;
  }

  // 9. SPECIAL CHANNEL / PASSIVE MOVEMENT STATES
  // A) Garen E Judgment Spin: glue tightly onto priority champion (+25% nearest damage & 6-hit shred!)
  if (u.hero === 'lancelot' && u.eSpinTicks > 0) {
    const spinTarget = focusHero ?? primaryTarget;
    if (spinTarget?.alive) {
      const lead = pt(spinTarget.x + spinTarget.vx * 3, spinTarget.z + spinTarget.vz * 3);
      if (!near(u, lead, 95)) host.botMove(u, lead);
    }
    return;
  }

  // B) Akali Assassin's Mark Ring: intentionally step across 500-unit ring edge to arm Swinging Kama!
  if (u.hero === 'masamune' && u.passiveReady === 0) {
    const ring = cache.assassinRings.get(u.id);
    if (ring && near(u, ring, ring.radius)) {
      const distFromCenter = Math.sqrt(dist2(u, ring));
      // Step out quickly whenever close to ring edge (or during AA cooldown if >= 200 from center)!
      if (distFromCenter >= 320 || (u.attackMs > 0 && distFromCenter >= 200)) {
        const edgeOut = towards(ring, u, ring.radius + 70, true);
        if (!insideGroveOrEdge(edgeOut) && !enemyTowerAt(host, u.team, edgeOut, 10)) {
          host.botMove(u, edgeOut);
          return;
        }
      }
    }
  }

  // C) Akali Twilight Shroud Stealth Dance: weave unpredictably inside smoke while recovering Energy/CDs!
  if (u.hero === 'masamune' && u.invis && (u.mana < 70 || u.attackMs > 0)) {
    const shroud = cache.shrouds.get(u.id);
    if (shroud && focusHero && near(u, focusHero, 650)) {
      const ang =
        Math.atan2(focusHero.z - shroud.z, focusHero.x - shroud.x) + (tick % 40 < 20 ? 1.4 : -1.4);
      const dancePt = pt(
        Math.round(shroud.x + Math.cos(ang) * 220),
        Math.round(shroud.z + Math.sin(ang) * 220),
      );
      host.botMove(u, dancePt);
      return;
    }
  }

  // 10. SECONDARY DODGING (medium-urgency skillshots/zones during attack cooldown or idle)
  if (dodge && (u.attackMs > 0 || !primaryTarget || dodge.urgency >= 54)) {
    host.botMove(u, dodge.point);
    return;
  }

  // 11. DEFENSIVE SPACING / DISENGAGE (outnumbered or losing fight — respect threat's attack range so we don't feed!)
  if (fight.stance === 'defensive' && focusHero) {
    const dToThreat = Math.sqrt(dist2(u, focusHero));
    const threatBuffer =
      fight.enemiesNear > fight.alliesNear
        ? focusHero.effectiveRange + (u.hero === 'azura' ? 170 : 90)
        : 0;
    const safeRange = Math.max(
      isRanged(u) ? Math.round(u.effectiveRange * 0.96) : 520,
      threatBuffer,
    );
    if (
      isRanged(u) &&
      fight.enemiesNear <= fight.alliesNear &&
      u.attackMs === 0 &&
      near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius)
    ) {
      host.botStrike(u, focusHero);
      return;
    }
    if (dToThreat < safeRange) {
      const back = towards(focusHero, u, safeRange + 140, true);
      const blend = pt(
        Math.round(back.x * 0.72 + home.x * 0.28),
        Math.round(back.z * 0.72 + home.z * 0.28),
      );
      const dest = towards(u, blend, 260, true);
      host.botMove(u, insideGroveOrEdge(dest) ? home : dest);
      return;
    }
  }

  // 12. ACTIVE COMBAT EXECUTION & ORB-WALKING / KITING
  if (primaryTarget) {
    // Ranged bots must step inside a neutral monster's leash ring BEFORE firing so they NEVER trigger patience drain!
    if (isRanged(u) && primaryTarget.kind === 'monster') {
      const mHome = pt(primaryTarget.homeX, primaryTarget.homeZ);
      const safeLeash = Math.max(240, primaryTarget.leash - 65);
      if (!near(u, mHome, safeLeash)) {
        moveSmart(host, u, towards(mHome, u, Math.max(200, primaryTarget.leash - 140)));
        return;
      }
    }
    const reach = u.effectiveRange + u.radius + primaryTarget.radius;
    const inRange = near(u, primaryTarget, reach);

    // Fire auto-attack immediately when ready and in range!
    if (inRange && u.attackMs <= 0) {
      host.botStrike(u, primaryTarget);
      return;
    }

    // ORB-WALKING / KITING DURING ATTACK COOLDOWN (smooth deadzone band prevents back-and-forth jitter!)
    if (inRange && u.attackMs > 0) {
      if (isRanged(u)) {
        // When fighting a neutral camp / Dragon / Baron, stay cleanly INSIDE its leash radius so we NEVER reset it!
        if (primaryTarget.kind === 'monster') {
          const mHome = pt(primaryTarget.homeX, primaryTarget.homeZ);
          if (!near(u, mHome, Math.max(260, primaryTarget.leash - 130))) {
            host.botMove(u, towards(mHome, u, Math.max(220, primaryTarget.leash - 180)));
          }
          return;
        }
        // Find closest dangerous enemy hero to space away from!
        let closestThreat: Unit | undefined;
        let lowD2 = Infinity;
        for (const e of cache.visibleEnemies[u.team]) {
          const d2 = dist2(u, e);
          if (d2 < lowD2) {
            lowD2 = d2;
            closestThreat = e;
          }
        }
        if (closestThreat) {
          const d = Math.sqrt(lowD2);
          const ideal = Math.round(
            u.effectiveRange * (heroes[closestThreat.hero].projectile === 0 ? 0.92 : 0.88),
          );
          if (d < ideal - 60) {
            // Kite cleanly away from closing enemy (biased slightly toward allied base/allies)!
            const away = towards(closestThreat, u, ideal + 120, true);
            const safeStep = towards(
              u,
              pt(
                Math.round(away.x * 0.75 + home.x * 0.25),
                Math.round(away.z * 0.75 + home.z * 0.25),
              ),
              220,
              true,
            );
            if (!insideGroveOrEdge(safeStep) && !enemyTowerAt(host, u.team, safeStep, 20)) {
              host.botMove(u, safeStep);
              return;
            }
          } else if (primaryTarget.kind === 'hero' && fight.stance === 'allin' && d > ideal + 50) {
            // Chase-kite forward along fleeing target's trajectory!
            const chasePt = pt(
              primaryTarget.x + primaryTarget.vx * 6,
              primaryTarget.z + primaryTarget.vz * 6,
            );
            const tAhead = enemyTowerAt(host, u.team, chasePt, 0);
            if (!tAhead || (cache.towerMinions.get(tAhead.id) ?? 0) > 0) {
              host.botMove(u, chasePt);
              return;
            }
          }
        }
      } else if (primaryTarget.kind === 'hero' && !near(u, primaryTarget, 120)) {
        // Melee orb-walk: keep stepping ahead of fleeing target between auto-attacks!
        const ahead = pt(
          primaryTarget.x + primaryTarget.vx * 5,
          primaryTarget.z + primaryTarget.vz * 5,
        );
        host.botMove(u, ahead);
        return;
      }
      return;
    }

    // Move into attack range (ranged bots stop cleanly at max home-side range; never pull monsters out of leash!)
    if (!inRange) {
      const targetTower = enemyTowerAt(host, u.team, primaryTarget, 0);
      const untankedTargetTower =
        targetTower && (cache.towerMinions.get(targetTower.id) ?? 0) === 0;
      if (untankedTargetTower && primaryTarget.kind !== 'tower') {
        const hold = towards(targetTower, u, targetTower.range + targetTower.radius + 160, true);
        host.botMove(u, hold);
        return;
      }
      if (
        primaryTarget.kind === 'hero' &&
        earlyLaning &&
        fight.stance === 'trade' &&
        !heroKillable &&
        !near(u, primaryTarget, u.effectiveRange + 280)
      ) {
        // Don't over-chase a non-killable lane opponent deep across the lane during early laning!
      } else if (isRanged(u) && primaryTarget.kind === 'minion') {
        const safeStand = towards(primaryTarget, home, Math.round(u.effectiveRange * 0.88));
        moveSmart(host, u, safeStand);
      } else if (isRanged(u) && primaryTarget.kind === 'monster') {
        // Stand inside the monster's leash radius so ranged attacks never trigger patience drain!
        const mHome = pt(primaryTarget.homeX, primaryTarget.homeZ);
        const standR = Math.min(
          Math.round(u.effectiveRange * 0.85),
          Math.max(220, primaryTarget.leash - 150),
        );
        moveSmart(host, u, towards(mHome, u, standR));
      } else {
        moveSmart(host, u, primaryTarget);
      }
      return;
    }
  }

  // 13. WAITING FOR LAST-HIT (pre-position cleanly with smooth deadzone — zero twitching!)
  if (minionPlan.prepMinion) {
    const pm = minionPlan.prepMinion;
    const idealDist = isRanged(u) ? Math.round(u.effectiveRange * 0.85) : 145;
    const dPm = Math.sqrt(dist2(u, pm));
    if (dPm > idealDist + pm.radius + 75 || (isRanged(u) && dPm < idealDist - 130)) {
      const stand = towards(pm, home, idealDist);
      if (!enemyTowerAt(host, u.team, stand, 10)) host.botMove(u, stand);
    }
    return;
  }

  // 14. MACRO OBJECTIVE NAVIGATION (Defend, Roam, Support Buddy, Group/Siege, or Lane March)
  // Opening wave escort: wait at Outer Turret until our first wave passes, then walk BEHIND the wave (never face-tank!)
  if (tick < 72 * HZ && u.wp >= 4 && u.aiGoal === AI_GOAL.LANE) {
    const post = routePoint(u.team, u.lane, 4);
    let frontMinion: Unit | undefined;
    let maxDistHome = -1;
    for (const m of cache.teamMinions[u.team]) {
      if (m.lane !== u.lane) continue;
      const dh = dist2(m, home);
      if (dh > maxDistHome) {
        maxDistHome = dh;
        frontMinion = m;
      }
    }
    if (!frontMinion || dist2(frontMinion, home) < dist2(post, home) - 600 * 600) {
      if (!near(u, post, 220)) moveSmart(host, u, post);
      return;
    }
    // Escort safely 260 units behind our frontmost allied minion until waves meet (parallel duo spread in Bot)!
    const baseEscort = towards(frontMinion, home, 280);
    const escortPt =
      u.hero === 'azura' && u.lane === 2 ? towards(baseEscort, pt(0, 0), 190) : baseEscort;
    if (!near(u, escortPt, 140)) moveSmart(host, u, escortPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.DEFEND) {
    const defPt = pt(u.aiGoalX, u.aiGoalZ);
    // If defending our own base and far across the map while safe, Recall to arrive in 8s!
    if (
      near(defPt, home, 2600) &&
      !near(u, home, 5600) &&
      fight.enemiesNear === 0 &&
      tick - u.lastHit > 3 * HZ
    ) {
      host.botRecall(u);
      return;
    }
    if (!near(u, defPt, 240)) moveSmart(host, u, defPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.OBJECTIVE) {
    const pitPt = pt(u.aiGoalX, u.aiGoalZ);
    // Don't face-tank Baron or Elder 1v1! Wait right outside the pit until at least 1 teammate arrives!
    const isHeavyBoss = host.camps.some(
      (c) =>
        near(c, pitPt, 200) &&
        (c.stage === 'baron' || c.stage === 'elder') &&
        c.aliveIds.length > 0,
    );
    const alliesAtPit = host.heroes.filter(
      (a) => a.alive && a.team === u.team && a.id !== u.id && near(a, pitPt, 1100),
    ).length;
    if (isHeavyBoss && alliesAtPit === 0 && near(u, pitPt, 1100)) {
      const waitSpot = towards(pitPt, home, 620, true);
      if (!near(u, waitSpot, 180)) moveSmart(host, u, waitSpot);
      return;
    }
    if (!near(u, pitPt, 220)) moveSmart(host, u, pitPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.JUNGLE) {
    const campPt = pt(u.aiGoalX, u.aiGoalZ);
    if (!near(u, campPt, 200)) moveSmart(host, u, campPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.ROAM) {
    const roamPt = pt(u.aiGoalX, u.aiGoalZ);
    if (!near(u, roamPt, 320)) moveSmart(host, u, roamPt);
    else moveAlongLane(host, u, u.aiLane >= 0 ? u.aiLane : u.lane);
    return;
  }

  if (u.aiGoal === AI_GOAL.SUPPORT) {
    // Support holds a comfortable parallel Bot-lane zone (wide 520u deadzone) + active poke posture!
    const zonePt = pt(u.aiGoalX, u.aiGoalZ);
    if (!near(u, zonePt, 520)) {
      moveSmart(host, u, zonePt);
      return;
    }
    // Inside the zone: if an enemy laner is visible in poke reach and we aren't outnumbered,
    // step smoothly into Q/E/Harmony-Notes range instead of standing motionless!
    if (focusHero && fight.stance !== 'defensive' && near(u, focusHero, 1050)) {
      const d = Math.sqrt(dist2(u, focusHero));
      if (d > 760) {
        const stepUp = towards(u, focusHero, 180);
        const t = enemyTowerAt(host, u.team, stepUp, 40);
        if (
          !insideGroveOrEdge(stepUp) &&
          (!t || (cache.towerMinions.get(t.id) ?? 0) > 0) &&
          near(stepUp, zonePt, 580)
        ) {
          host.botMove(u, stepUp);
        }
      } else if (d < 520) {
        const stepBack = towards(focusHero, u, 640, true);
        if (!insideGroveOrEdge(stepBack) && near(stepBack, zonePt, 560)) {
          host.botMove(u, stepBack);
        }
      }
    }
    return;
  }

  const targetLane = u.aiLane >= 0 ? u.aiLane : u.lane;

  // Before walking past the front enemy turret with no allied wave nearby, wait in a role-spread crescent!
  const nextEnemyTower = host.towers
    .filter((t) => t.alive && t.team !== u.team && t.lane === targetLane && !host.locked(t))
    .sort((a, b) => a.tier - b.tier)[0];
  if (
    nextEnemyTower &&
    near(u, nextEnemyTower, nextEnemyTower.range + nextEnemyTower.radius + 360) &&
    (cache.towerMinions.get(nextEnemyTower.id) ?? 0) === 0
  ) {
    const waveApproaching = cache.teamMinions[u.team].some(
      (m) => m.lane === targetLane && near(m, nextEnemyTower, 1900),
    );
    if (waveApproaching) {
      // Role-specific siege formation: melee frontliners forward, ranged carries/enchanters fanned behind!
      const depth =
        u.hero === 'lancelot' ? 175 : u.hero === 'masamune' ? 190 : u.hero === 'azura' ? 255 : 275;
      const latSign =
        u.hero === 'lancelot' || u.hero === 'efrigid'
          ? -1
          : u.hero === 'masamune' || u.hero === 'fee'
            ? 1
            : 0;
      const baseWait = towards(
        nextEnemyTower,
        home,
        nextEnemyTower.range + nextEnemyTower.radius + depth,
        true,
      );
      let waitPt = baseWait;
      if (latSign !== 0) {
        const dx = baseWait.x - nextEnemyTower.x;
        const dz = baseWait.z - nextEnemyTower.z;
        const side = towards(
          baseWait,
          pt(baseWait.x - dz * latSign, baseWait.z + dx * latSign),
          170,
          true,
        );
        if (!insideGroveOrEdge(side, 60)) waitPt = side;
      }
      if (!near(u, waitPt, 140)) host.botMove(u, waitPt);
      return;
    }
  }

  moveAlongLane(host, u, targetLane, false);
}
