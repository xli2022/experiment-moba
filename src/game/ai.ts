import { HZ, STEP } from './commands';
import { heroes, skillDamage, type DamageType, type HeroId } from './heroes';
import {
  builds,
  gear,
  hasPassive,
  ITEM,
  openingItems,
  purchase,
  refund,
  SLOTS,
} from './items';
import {
  bases,
  clamp,
  dist2,
  findPath,
  fountains,
  inWall,
  LANE_LAST,
  length,
  LIMIT,
  near,
  nearestWallPoint,
  pt,
  routePoint,
  segmentHits,
  towards,
  wallBlocks,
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
  blockingBuilding(u: Unit, dest: Point): Unit | undefined;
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
  windingByTarget: Map<number, { release: number; at: number; dmg: number }[]>;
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
  connie: 1.4,
  bolton: 1.34,
  efrigid: 1.3,
  masamune: 1.24,
  hogan: 1.18,
  yan: 1.14,
  azura: 1.12,
  lancelot: 0.78,
  leif: 0.74,
};

const isRanged = (u: Unit) => heroes[u.hero].projectile > 0;
const isSupportRole = (h: HeroId) => heroes[h].kit === 'support';
const isTankRole = (h: HeroId) => heroes[h].kit === 'knight';

function enemyTowerAt(host: BotHost, team: number, p: Point, pad = 0): Unit | undefined {
  for (const t of host.towers) {
    if (!t.alive || t.team === team) continue;
    if (near(t, p, t.range + t.radius + pad)) return t;
  }
  return undefined;
}

function insideGroveOrEdge(p: Point, pad = 45, team = -1): boolean {
  if (Math.abs(p.x) > LIMIT - pad || Math.abs(p.z) > LIMIT - pad) return true;
  return inWall(p, pad, team);
}

// Search outwards from the radial exit in 45-degree increments.
const exitDirections = [
  [1, 0], [1, 1], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, -1], [-1, 0],
] as const;

function turretExit(host: BotHost, u: Unit, tower: Unit, range: number): Point {
  const dx = u.x - tower.x;
  const dz = u.z - tower.z;
  // Try straight out, then the two flanks. Between a wall and overlapping
  // turrets we may need to cross the lane to find an open exit.
  for (const [ax, az] of exitDirections) {
    const ray = pt(tower.x + ax * dx - az * dz, tower.z + ax * dz + az * dx);
    const p = towards(tower, ray, range, true);
    if (insideGroveOrEdge(p, 50, u.team) || wallBlocks(u, p, u.team)) continue;
    if (enemyTowerAt(host, u.team, p, 115) || crossesHazard(host, u, p)) continue;
    return p;
  }
  return bases[u.team];
}

function isUnderUntankedTower(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  target: Unit,
  pad = 60,
): boolean {
  if (target.kind === 'tower') return false;
  const t = enemyTowerAt(host, u.team, target, pad);
  return !!t && (cache.towerMinions.get(t.id) ?? 0) === 0;
}

const STANCE_TO_CODE = { retreat: 0, defensive: 1, trade: 2, allin: 3 } as const;
const CODE_TO_STANCE: readonly FightAssessment['stance'][] = [
  'retreat',
  'defensive',
  'trade',
  'allin',
];

function commitMove(u: Unit, kind: number, dest: Point, until: number) {
  u.aiCommitKind = kind;
  u.aiCommitX = dest.x;
  u.aiCommitZ = dest.z;
  u.aiCommitUntil = until;
}

function nextStrafeDir(u: Unit, tick: number, flip = false): number {
  if (u.aiStrafeDir !== 1 && u.aiStrafeDir !== -1) u.aiStrafeDir = u.id % 2 ? 1 : -1;
  if (flip || tick >= u.aiStrafeUntil) {
    u.aiStrafeDir = flip ? -u.aiStrafeDir : ((tick + u.id * 7) % 2 === 0 ? 1 : -1);
    u.aiStrafeUntil = tick + 34 + ((u.id * 7 + tick) % 22);
  }
  return u.aiStrafeDir;
}

// Pick a smooth lateral weave/tether step around an anchor (enemy threat or lane spot)
// so bots feel alive and human between auto-attacks instead of standing frozen or flipping 180 deg.
function weaveStep(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  anchor: Point,
  keepWithin?: { center: Point; radius: number },
): Point | undefined {
  const dx = u.x - anchor.x;
  const dz = u.z - anchor.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 12) return undefined;
  const dir = nextStrafeDir(u, host.tick);
  const home = bases[u.team];
  const stepLen = keepWithin ? 130 : 185;
  for (let attempt = 0; attempt < 2; attempt++) {
    const sign = attempt === 0 ? dir : -dir;
    const tx = (-dz / len) * sign;
    const tz = (dx / len) * sign;
    let vx: number;
    let vz: number;
    if (keepWithin) {
      // Curve gently along the arc inside keepWithin.radius so max-range orb-walking NEVER gets rejected!
      const cx = keepWithin.center.x - u.x;
      const cz = keepWithin.center.z - u.z;
      const cLen = Math.sqrt(cx * cx + cz * cz) || 1;
      const nearEdge = cLen > keepWithin.radius - 75;
      const inward = nearEdge ? 0.34 : 0.14;
      vx = tx * 0.94 + (cx / cLen) * inward;
      vz = tz * 0.94 + (cz / cLen) * inward;
    } else {
      const hx = home.x - u.x;
      const hz = home.z - u.z;
      const hLen = Math.sqrt(hx * hx + hz * hz) || 1;
      vx = tx * 0.9 + (hx / hLen) * 0.16;
      vz = tz * 0.9 + (hz / hLen) * 0.16;
    }
    const vLen = Math.sqrt(vx * vx + vz * vz) || 1;
    let cand = pt(
      clamp(Math.round(u.x + (vx / vLen) * stepLen), LIMIT - 60),
      clamp(Math.round(u.z + (vz / vLen) * stepLen), LIMIT - 60),
    );
    if (keepWithin && !near(cand, keepWithin.center, keepWithin.radius)) {
      cand = towards(keepWithin.center, cand, Math.max(80, keepWithin.radius - 12));
    }
    if (near(u, cand, 24)) continue;
    if (insideGroveOrEdge(cand, 55, u.team)) continue;
    const t = enemyTowerAt(host, u.team, cand, 35);
    if (t && (cache.towerMinions.get(t.id) ?? 0) === 0) continue;
    if (attempt === 1) nextStrafeDir(u, host.tick, true);
    return cand;
  }
  return undefined;
}

function monsterStandPoint(u: Unit, monster: Unit): Point {
  const mHome = pt(monster.homeX, monster.homeZ);
  // If a pit or jungle wall stands between us and the camp center, path cleanly around the mouth!
  if (wallBlocks(u, mHome, u.team)) return mHome;
  const standR = Math.min(
    Math.round(u.effectiveRange * 0.8),
    Math.max(200, monster.leash - 170),
  );
  const cand = towards(mHome, u, standR);
  if (wallBlocks(mHome, cand, u.team) || insideGroveOrEdge(cand, 60, u.team)) return mHome;
  return cand;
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
    if (v.armorShred > 0) eff *= 1 - (v.armorShredPct || 25) / 100;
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
  } else if (u.hero === 'connie') {
    if (u.canCast(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      const base =
        [60, 70, 80, 90, 100][r] + u.bonusAd * [1.0, 1.1, 1.2, 1.3, 1.4][r] + u.ap * 0.5;
      total += mitigated(base * 1.9, 'physical', u, v, tick);
    }
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      total += mitigated([275, 325, 375][r] + u.bonusAd * 0.7 + u.ap, 'magic', u, v, tick);
    }
  } else if (u.hero === 'leif') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated([20, 45, 70, 95, 120][r] + u.power * 1.1, 'physical', u, v, tick);
    }
    if (u.canCast(1, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[1]) - 1);
      total += mitigated(v.max * [0.12, 0.13, 0.14, 0.15, 0.16][r], 'magic', u, v, tick);
    }
    if (u.canCast(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      total += mitigated(
        [80, 125, 170, 215, 260][r] + (u.bonusArmor + u.bonusMr) * 0.4,
        'physical',
        u,
        v,
        tick,
      );
    }
  } else if (u.hero === 'yan') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      const q = mitigated([75, 115, 165, 230, 300][r] + u.ap * 0.9, 'magic', u, v, tick);
      total += u.canCast(1, tick) ? q * 2 : q;
    }
  } else if (u.hero === 'hogan') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated([60, 110, 160, 210, 260][r] + u.bonusAd, 'physical', u, v, tick);
    }
    if (u.canCast(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      total += [70, 115, 160, 205, 250][r] + u.power * 0.5;
    }
  } else if (u.hero === 'bolton') {
    if (u.canCast(0, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[0]) - 1);
      total += mitigated([70, 110, 150, 190, 230][r] + u.ap * 0.85, 'magic', u, v, tick);
    }
    if (u.canCast(1, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[1]) - 1);
      total += mitigated(([60, 95, 130, 165, 200][r] + u.ap * 0.6) * 1.4, 'magic', u, v, tick);
    }
    if (u.canCast(2, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[2]) - 1);
      total += mitigated([70, 100, 130, 160, 190][r] + u.ap * 0.45, 'magic', u, v, tick);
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

function isGroundHazard(z: Zone) {
  return (
    z.kind === 'tombBlizzard' ||
    z.kind === 'hatefog' ||
    z.kind === 'eyeOfDestruction' ||
    z.kind === 'arcaneBarrage' ||
    (z.kind === 'timeBomb' && z.targetId < 0)
  );
}

// Check the entire escape path when choosing a turret exit. For normal
// travel, steer only as we approach the edge of a hazard.
function crossesHazard(host: BotHost, u: Unit, dest: Point, margin = Infinity) {
  for (const z of host.zones) {
    if (z.team === u.team || !isGroundHazard(z)) continue;
    const radius = z.radius + u.radius + 35;
    if (!near(u, z, radius + margin) || near(u, z, radius)) continue;
    if (segmentHits(u, dest, z, radius)) return z;
  }
}

// Once clear of a blast, follow its edge instead of chasing straight back into it.
// Leave the actual escape from inside the circle to findDodge.
export function steerAroundHazards(host: BotHost, u: Unit, dest: Point): Point {
  const z = crossesHazard(host, u, dest, 75);
  if (z) {
    const radius = z.radius + u.radius + 35;
    if (near(dest, z, radius)) return u;
    const dx = u.x - z.x;
    const dz = u.z - z.z;
    const side = dx * (dest.z - u.z) - dz * (dest.x - u.x);
    const sign = side === 0 ? nextStrafeDir(u, host.tick) : Math.sign(side);
    const edge = towards(z, u, radius + 30, true);
    const tangent = towards(edge, pt(edge.x - sign * dz, edge.z + sign * dx), 180, true);
    if (insideGroveOrEdge(tangent, 45, u.team) || enemyTowerAt(host, u.team, tangent, 35))
      return u;
    return tangent;
  }
  return dest;
}

// Check the actual step after steering around buildings and other units.
// Allow the first reversal immediately, then briefly hold the boundary
// when two competing orders keep undoing each other's movement.
export function holdBotTurn(u: Unit, next: Point, tick: number): boolean {
  if (u.retreat || (tick < u.aiCommitUntil && (u.aiCommitKind === 1 || u.aiCommitKind === 3)))
    return false;
  const x = next.x - u.x;
  const z = next.z - u.z;
  const dot = x * u.dx + z * u.dz;
  if (dot >= 0 || 2 * dot * dot <= (x * x + z * z) * (u.dx * u.dx + u.dz * u.dz)) return false;
  if (tick < u.aiTurnUntil) return true;
  if (u.vx * u.dx + u.vz * u.dz > 0) u.aiTurnUntil = tick + 7;
  return false;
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
  const windingByTarget: AiCache['windingByTarget'] = new Map();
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
    }
    // Include turret shots during windup, before the projectile exists.
    if ((u.kind === 'minion' || u.kind === 'tower') && u.winding !== -1) {
      const target = host.get(u.winding);
      if (!target?.alive || target.kind !== 'minion') continue;
      const travel = u.projectile
        ? Math.max(1, Math.round((Math.sqrt(dist2(u, target)) * HZ) / u.projectile))
        : 0;
      let list = windingByTarget.get(target.id);
      if (!list) {
        list = [];
        windingByTarget.set(target.id, list);
      }
      list.push({ release: u.releaseAt, at: u.releaseAt + travel, dmg: u.basicDamage(target) });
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
    if (m.kind === 'hawk' || m.kind === 'explosiveCharge' || m.kind === 'busterShot') continue;
    enemyMissiles[1 - m.team].push(m);
  }

  for (const z of host.zones) {
    if (z.kind === 'assassinRing') assassinRings.set(z.fromId, z);
    else if (z.kind === 'shroud') shrouds.set(z.fromId, z);
    else if (isGroundHazard(z)) enemyZones[1 - z.team].push(z);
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
    if (m.kind === 'highNote' || m.kind === 'timeBomb') {
      const safeR = (m.kind === 'timeBomb' ? 160 : m.radius) + u.radius + 55;
      if (!near(u, m.b, safeR)) continue;
      const urg = m.kind === 'timeBomb' ? 76 : 66;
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
      m.kind === 'crystalArrow' || m.kind === 'encore'
        ? 100
        : m.kind === 'forgeRamOut'
          ? 94
          : m.kind === 'shockingOrb'
            ? 84
            : m.kind === 'beatDrop'
              ? 80
              : m.kind === 'shuriken'
                ? 74
                : m.kind === 'undertowAxe'
                  ? 62
                  : m.kind === 'iceShard' ||
                      m.kind === 'iceShardShatter' ||
                      m.kind === 'volcanicFissure' ||
                      m.kind === 'forgeRamIn'
                    ? 58
                    : m.kind === 'glacialClaw'
                      ? 44
                      : 38;

    if (urg <= bestUrgency) continue;

    // Leave room to resume the chase after the sidestep without immediately
    // re-entering the corridor. A full stride can overshoot into a wall.
    const lateral = (dx * uz - dz * ux) / remLen;
    const sidestep = (sign: number) => {
      // Compare fixed exits on either side of the corridor. Clamping
      // before scoring made a wall alternate between safe and blocked.
      const distance = Math.round(corridor + 100 - sign * lateral);
      return towards(u, pt(u.x - sign * dz, u.z + sign * dx), distance, true);
    };
    const candA = sidestep(1);
    const candB = sidestep(-1);
    const hasHeading = u.dx !== 0 || u.dz !== 0;
    const hLen = hasHeading ? Math.sqrt(u.dx * u.dx + u.dz * u.dz) : 1;
    const scoreCand = (c: Point) => {
      let s = 0;
      // Prefer the nearer exit while penalizing walls and turret aggro.
      s -= Math.sqrt(dist2(u, c)) * 1.25;
      if (insideGroveOrEdge(c, 50, u.team)) s -= 900;
      const t = enemyTowerAt(host, u.team, c, 40);
      if (t && (cache.towerMinions.get(t.id) ?? 0) === 0) s -= 700;
      // Keep dodging with current momentum/committed side instead of flipping 180 deg
      if (hasHeading) {
        const cx = c.x - u.x;
        const cz = c.z - u.z;
        const cLen = Math.sqrt(cx * cx + cz * cz) || 1;
        s += ((cx * u.dx + cz * u.dz) / (cLen * hLen)) * 95;
      }
      // Slight preference toward allied base for safety
      s -= Math.sqrt(dist2(c, home)) * 0.04;
      return s;
    };
    bestUrgency = urg;
    bestPoint = towards(u, scoreCand(candA) >= scoreCand(candB) ? candA : candB, 260);
    bestMissile = m;
  }

  // 2. Ground hazards: Malignance hatefog, Lissandra blizzard, Xerath W/R strikes, Time Bombs, Thralls
  for (const z of cache.enemyZones[u.team]) {
    if (!near(u, z, z.radius + u.radius + 35)) continue;
    const urg =
      z.kind === 'arcaneBarrage'
        ? 86
        : z.kind === 'eyeOfDestruction'
          ? 76
          : z.kind === 'timeBomb'
            ? 70
            : z.kind === 'hatefog'
              ? 54
              : 42;
    if (urg > bestUrgency) {
      bestUrgency = urg;
      const exitR = z.radius + u.radius + 150;
      const away = dist2(z, u) < 16 ? towards(u, home, 280, true) : towards(z, u, exitR, true);
      // Blend toward home only on the home-facing half of the zone, then re-project onto exitR so we never walk through the center!
      const homeExit = towards(z, home, exitR, true);
      const sameHalf =
        (away.x - z.x) * (homeExit.x - z.x) + (away.z - z.z) * (homeExit.z - z.z) > 0;
      const cand = sameHalf
        ? towards(
            z,
            pt(
              Math.round(away.x * 0.65 + homeExit.x * 0.35),
              Math.round(away.z * 0.65 + homeExit.z * 0.35),
            ),
            exitR,
            true,
          )
        : away;
      bestPoint = insideGroveOrEdge(cand, 50, u.team) ? away : cand;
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
      if (!e.alive || e.hero !== 'lancelot' || e.eSpinTicks <= 0) continue;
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
function assessFight(host: BotHost, cache: AiCache, u: Unit, focus?: Unit): FightAssessment {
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
    if (!a.alive || a.team !== u.team || a.id === u.id || a.retreat || a.recall || a.stasis) continue;
    const d2 = dist2(u, a);
    if (d2 <= 1320 * 1320) {
      alliesNear++;
      // Smooth linear distance ramp (zero step discontinuity at 850/900u that caused 20Hz stance flip-flops!)
      const d = Math.sqrt(d2);
      const w = Math.max(0.55, Math.min(1, 1 - Math.max(0, d - 820) / 1100));
      allyPower += heroPower(a) * w;
    }
  }

  for (const e of cache.visibleEnemies[u.team]) {
    if (!e.alive) continue;
    const d2 = dist2(u, e);
    // A visible target can stay in focus slightly beyond the initial scan
    // range. Don't switch back to marching mid-detour while pursuing it.
    if (e === focus || d2 <= 1360 * 1360) {
      enemiesNear++;
      const d = Math.sqrt(d2);
      const w = Math.max(0.55, Math.min(1, 1 - Math.max(0, d - 850) / 1100));
      enemyPower += heroPower(e) * w;
    }
  }

  // Early-game minion wave advantage matters hugely in LoL (6 casters shred level 1-4 heroes!)
  const minionWeight = Math.max(0.02, 0.11 - u.level * 0.008);
  let allyMinionsNear = 0;
  let enemyMinionsNear = 0;
  for (const m of cache.teamMinions[u.team]) if (m.alive && near(u, m, 760)) allyMinionsNear++;
  for (const m of cache.teamMinions[1 - u.team]) if (m.alive && near(u, m, 760)) enemyMinionsNear++;
  allyPower += allyMinionsNear * minionWeight;
  enemyPower += enemyMinionsNear * minionWeight;

  // Smooth turret safety / threat weighting (linear fade over 360u avoids cliff jumps at turret ring!)
  for (const t of host.towers) {
    if (!t.alive) continue;
    const inner = t.range + t.radius;
    const outer = inner + 360;
    const d2 = dist2(u, t);
    if (d2 >= outer * outer) continue;
    const d = Math.sqrt(d2);
    const ramp = d <= inner ? 1 : (outer - d) / 360;
    const tPower = (u.level < 8 ? 2.1 : 1.15) * ramp;
    if (t.team === u.team) allyPower += tPower;
    else if ((cache.towerMinions.get(t.id) ?? 0) === 0) enemyPower += tPower;
    else enemyPower += 0.35 * ramp;
  }

  const hpPct = u.hp / Math.max(1, u.max);
  const lowMana =
    heroes[u.hero].resource === 'mana' &&
    u.maxMana > 0 &&
    u.mana / u.maxMana < 0.11 &&
    hpPct < 0.45;
  const garenHoldHp = u.hero === 'lancelot' && hpPct >= 0.24 && enemiesNear === 0 && u.gold < 1300;

  // Hysteresis prevents flip-flopping between retreat, defensive, trade, and all-in on borderline HP/distance
  const lowThreshold = enemiesNear > alliesNear ? 0.26 : 0.19;
  if (!garenHoldHp && (hpPct < lowThreshold || lowMana)) {
    u.aiStance = STANCE_TO_CODE.retreat;
    u.aiStanceTick = host.tick + 12;
    return { stance: 'retreat', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  if (enemiesNear === 0) {
    u.aiStance = STANCE_TO_CODE.trade;
    return { stance: 'trade', allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
  }
  // Early laning (levels 1-5) requires a REAL advantage before committing to an all-in over minion waves!
  const allInRatio = u.level < 6 ? 1.38 : 1.16;
  const minAllInHp = u.level < 6 ? 0.48 : 0.35;
  const prev = CODE_TO_STANCE[u.aiStance] ?? 'trade';
  const holding = host.tick < u.aiStanceTick;

  let stance: FightAssessment['stance'];
  if (
    prev === 'defensive' &&
    holding &&
    allyPower < enemyPower * (allInRatio + 0.22)
  ) {
    stance = 'defensive';
  } else if (
    (allyPower >= enemyPower * allInRatio && hpPct >= minAllInHp) ||
    (alliesNear > enemiesNear && hpPct > 0.38)
  ) {
    stance = 'allin';
  } else if (
    prev === 'allin' &&
    // Honor the short stance hold while a trade is still safe, even if a
    // nearby ally or enemy crosses the edge of vision.
    (allyPower >= enemyPower * (allInRatio - 0.14) ||
      (holding && allyPower >= enemyPower * 0.78)) &&
    hpPct >= minAllInHp - 0.08
  ) {
    stance = 'allin';
  } else if (allyPower >= enemyPower * 0.78 && hpPct > 0.3) {
    stance =
      prev === 'defensive' && holding && (allyPower < enemyPower * 0.88 || hpPct <= 0.36)
        ? 'defensive'
        : 'trade';
  } else if (prev === 'trade' && holding && allyPower >= enemyPower * 0.68 && hpPct > 0.26) {
    stance = 'trade';
  } else {
    stance = 'defensive';
  }

  const nextCode = STANCE_TO_CODE[stance];
  if (nextCode !== u.aiStance) {
    u.aiStance = nextCode;
    u.aiStanceTick = host.tick + 12;
  }
  return { stance, allyPower, enemyPower, alliesNear, enemiesNear, enemyMinionsNear };
}

// Coordinated focus-fire priority target picker (carries, wounded, CC'd, ally-focused!)
function pickPriorityHero(
  host: BotHost,
  cache: AiCache,
  u: Unit,
  maxRange: number,
  sticky = true,
): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = -Infinity;
  const enemies = cache.visibleEnemies[u.team];
  const stickyActive = sticky && host.tick < u.aiFocusUntil;
  for (const e of enemies) {
    if (!e.alive || e.stasis > 0) continue;
    const d = Math.sqrt(dist2(u, e));
    const isSticky = stickyActive && e.id === u.aiFocusId;
    const limit = isSticky ? maxRange + 170 : maxRange;
    if (d > limit + u.radius + e.radius) continue;

    // Junglers en route to a camp shouldn't flip 180 deg for a full-HP enemy behind a jungle wall!
    if (
      u.aiGoal === AI_GOAL.JUNGLE &&
      !isSticky &&
      d > 680 &&
      host.tick - u.lastHeroHit > 3 * HZ &&
      wallBlocks(u, e, u.team) &&
      e.hp > e.max * 0.45
    ) {
      continue;
    }

    const effHp = e.hp + e.totalShield;
    const missingPct = 1 - Math.min(1, effHp / Math.max(1, e.max));
    let score = ROLE_PRIORITY[e.hero] * 100 + missingPct * 160;
    if (isSticky) score += 90;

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
    if ((isSupportRole(u.hero) || u.hero === 'efrigid') && heroes[e.hero].projectile === 0) {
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

    // Strongly penalize targets standing safely under an un-tanked enemy turret (unless lethal)
    const t = enemyTowerAt(host, u.team, e, 20);
    if (
      t &&
      (cache.towerMinions.get(t.id) ?? 0) === 0 &&
      effHp > estimateBasicDamage(u, e, host.tick) * 1.6
    ) {
      score -= 360;
    }

    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  if (sticky) {
    if (best) {
      if (best.id !== u.aiFocusId || host.tick >= u.aiFocusUntil - 6) {
        u.aiFocusId = best.id;
        u.aiFocusUntil = host.tick + 18;
      }
    } else if (!stickyActive) {
      u.aiFocusId = -1;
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

// A planned route needs some slack above the minimum clearance so rounding
// one movement step can't immediately invalidate it.
const WALL_CLEARANCE = 20;
const DETOUR_CLEARANCE = WALL_CLEARANCE + 5;

function moveSmart(host: BotHost, u: Unit, dest: Point) {
  if (near(u, dest, 18)) return;
  const end = u.chase[u.chase.length - 1];
  const sameGoal = !!end && near(end, dest, 260);
  // Keep a detour until the shortcut clears both the corner and any building
  // that would steer us back into it.
  const detouring = sameGoal && u.chase.length > 1;
  const clear = (p: Point) =>
    !wallBlocks(u, p, u.team, detouring ? DETOUR_CLEARANCE : WALL_CLEARANCE) &&
    !(detouring && host.blockingBuilding(u, p));
  if (clear(dest)) {
    u.chase = [];
    host.botMove(u, dest);
    return;
  }
  const pathBlocked = sameGoal && host.tick >= u.aiPathTick && wallBlocks(u, u.chase[0], u.team);
  if (!sameGoal || pathBlocked) {
    u.chase = findPath(u, dest, u.team, DETOUR_CLEARANCE);
    u.aiPathTick = host.tick + 20;
  }
  while (u.chase.length > 1 && (clear(u.chase[1]) || near(u, u.chase[0], 30))) {
    u.chase.shift();
  }
  const next = u.chase[0] ?? dest;
  host.botMove(u, next);
  if (u.chase.length > 1 && near(u, next, 26)) u.chase.shift();
}

// March smoothly along targetLane without ever mutating u.lane (the champion's assigned role!)
function moveAlongLane(host: BotHost, u: Unit, lane: number, back = false) {
  const marchLane = lane >= 0 && lane < 3 ? lane : 1;
  const targetIdx = back ? Math.max(0, u.wp - 1) : u.wp;
  let wpPt = routePoint(u.team, marchLane, targetIdx);
  const prevPt = routePoint(u.team, marchLane, Math.max(0, targetIdx - 1));
  // Only resnap u.wp if u is off the current lane segment (e.g., rotated from another lane or jungle).
  // Side-lane T2->T1 spans 3,740u, so segmentHits avoids snapping u back to T2 mid-march!
  const end = u.chase.at(-1);
  const followingRoute = end && near(end, wpPt, 18);
  if (!followingRoute && !segmentHits(prevPt, wpPt, u, 1600)) {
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
  if (
    followingRoute ||
    wallBlocks(u, wpPt, u.team, WALL_CLEARANCE) ||
    (!near(u, wpPt, 1200) && !segmentHits(prevPt, wpPt, u, 900))
  ) {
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

    // Start rotating before plates fall. Keep the squad together through
    // the push instead of sending the front line back to a neutral camp.
    const groupUp =
      !!breachedInhib ||
      host.tick >= 9 * 60 * HZ ||
      host.towers.filter((t) => t.team === enemyTeam && t.tier === 1 && !t.alive).length >= 2;
    const pressing =
      groupUp &&
      host.towers.some(
        (t) => t.team === enemyTeam && t.alive && allies.filter((a) => near(a, t, 2200)).length >= 2,
      );
    if (!emergencyPt && !breachedInhib && !pressing) {
      const baronCamp = host.camps.find((c) => c.type === 'baron' && c.aliveIds.length > 0);
      const dragonCamp = host.camps.find((c) => c.type === 'dragon' && c.aliveIds.length > 0);

      // Commit a healthy squad when opponents are dead or the squad is
      // already there. A change of minute shouldn't interrupt a push.
      if (baronCamp && baronCamp.stage === 'baron') {
        const squad = freeAllies().filter((a) => a.level >= 10);
        const atPit = squad.filter((a) => near(a, BARON_PIT, 2300)).length;
        if (squad.length >= 4 && (enemyDeadCount >= 2 || atPit >= 3)) {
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

    // 2. MID/LATE GAME GROUPING & OBJECTIVE SIEGING
    if (groupUp) {
      // Choose highest-value objective lane deterministically
      let focusLane = breachedInhib ? breachedInhib.lane : 1;
      if (!breachedInhib) {
        let bestLaneScore = -Infinity;
        for (const lane of [0, 1, 2]) {
          // Both Nexus turrets use the mid lane index, but defend every lane.
          const standing = host.towers.filter(
            (t) => t.team === enemyTeam && t.tier < 4 && t.lane === lane && t.alive,
          );
          // Mid is the shortest route to both bases. An exposed side
          // inhibitor or a damaged inner turret can outweigh that advantage.
          let score = (3 - standing.length) * 110 + (lane === 1 ? 120 : 0);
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
              .filter((a) => !assigned.has(a.id) && !isSupportRole(a.hero))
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
      if (!breachedInhib && !emergencyPt && !pressing) {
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
    if (!groupUp) {
      const botMid = routePoint(team, 2, 5);
      const botT1 = routePoint(team, 2, 4);
      const botT1HomeD2 = dist2(botT1, home);
      for (const sup of allies) {
        if (
          !isSupportRole(sup.hero) ||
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

  const targetBuild = botBuild(host, u);
  const upgrade = starterUpgrade(u, targetBuild);
  if (upgrade) {
    host.trade(u, upgrade.slot, 'sell');
    host.trade(u, upgrade.item, 'buy');
  }

  const allowConsumables = !u.alive || u.inBase;
  for (let guard = 0; guard < 8; guard++) {
    const next = pickFromBuild(
      u.hero,
      targetBuild,
      u.items,
      u.gold,
      host.tick,
      u.lane === 3,
      allowConsumables,
    );
    if (next < 0 || !host.trade(u, next, 'buy')) break;
  }

  // Buy 1 Health Potion early if we have leftover gold (50-299g) and room
  if (
    allowConsumables &&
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

function botBuild(host: BotHost, u: Unit): number[] {
  // Chronoshift is a revive. It doesn't trigger healing or shielding
  // passives, so buy mana, haste and power for repeat bombs and revives.
  if (u.hero === 'yan') {
    return [
      ITEM.IONIAN_BOOTS,
      ITEM.MALIGNANCE,
      ITEM.LICH_BANE,
      ITEM.RABADONS_DEATHCAP,
      ITEM.ZHONYAS_HOURGLASS,
      ITEM.VOID_STAFF,
    ];
  }
  if (u.hero === 'lancelot') {
    const enemyAdc = host.heroes.find((h) => h.team !== u.team && heroes[h.hero].kit === 'archer');
    const enemyMages = host.heroes.filter(
      (h) =>
        h.team !== u.team &&
        (heroes[h.hero].kit === 'mage' || h.hero === 'masamune' || isSupportRole(h.hero)),
    );
    const apKills = enemyMages.reduce((s, h) => s + h.kills, 0);
    const adFed = (enemyAdc?.kills ?? 0) >= 3 || hasPassive(enemyAdc?.items ?? [], 'bloodthirster');
    if (adFed) {
      return [
        ITEM.BERSERKERS_GREAVES,
        ITEM.STRIDEBREAKER,
        ITEM.DEAD_MANS_PLATE,
        ITEM.PHANTOM_DANCER,
        ITEM.BLACK_CLEAVER,
        ITEM.THORNMAIL,
      ];
    } else if (apKills >= 5) {
      return [
        ITEM.BERSERKERS_GREAVES,
        ITEM.STRIDEBREAKER,
        ITEM.SPIRIT_VISAGE,
        ITEM.PHANTOM_DANCER,
        ITEM.BLACK_CLEAVER,
        ITEM.DEAD_MANS_PLATE,
      ];
    }
  }

  return builds[u.hero];
}

// Only trade a starter or potion away for an immediate, affordable upgrade.
function starterUpgrade(u: Unit, build: number[]) {
  if (u.items.length < SLOTS) return;
  const potion = u.items.findIndex((id) => gear[id].tier === 'consumable');
  const slot = potion >= 0 ? potion : u.items.findIndex((id) => gear[id].tier === 'starter');
  if (slot < 0) return;
  const gold = u.gold + refund(u.items[slot]);
  const remaining = u.items.filter((_, i) => i !== slot);
  const item = build.find((id) => {
    const choice = purchase(remaining, id);
    return (
      !choice.blocked && choice.cost <= gold && purchase(u.items, id).blocked === 'Inventory full'
    );
  });
  if (item !== undefined) return { slot, item };
}

function canUpgrade(host: BotHost, u: Unit): boolean {
  const build = botBuild(host, u);
  return (
    !!starterUpgrade(u, build) ||
    pickFromBuild(u.hero, build, u.items, u.gold, host.tick, u.lane === 3, false) >= 0
  );
}

function pickFromBuild(
  hero: HeroId,
  build: number[],
  items: number[],
  gold: number,
  tick: number,
  isJungler = false,
  allowConsumables = true,
): number {
  const hasCore = items.some((id) => gear[id].tier === 'legendary' || gear[id].tier === 'epic');
  const opening = openingItems(hero, isJungler);
  const starter = opening[0];
  if (!hasCore && tick < 20 * 60 && !items.some((id) => gear[id].tier === 'starter')) {
    const c = purchase(items, starter);
    if (!c.blocked && c.cost <= gold) return starter;
  }
  if (
    allowConsumables &&
    !hasCore &&
    tick < 20 * 60 &&
    items.length < 3 &&
    gold >= 50 &&
    gold < 250
  ) {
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
    // Save for the combine instead of filling the bag with unrelated parts.
    if (!choice.blocked && choice.keptSlots.length < items.length) break;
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
      if (!m.alive || !m.monsterKind || !near(u, m, SMITE_RANGE + u.radius + m.radius)) continue;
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
      const lockTarget = pickPriorityHero(host, cache, u, 540, false);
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

  const enemies = cache.visibleEnemies[u.team];
  const home = bases[u.team];
  const urgentDodge = !!dodge && dodge.urgency >= 72;

  // ================= 6. CONNIE (TRISTANA — MARKSMAN) =================
  if (u.hero === 'connie') {
    const effR = u.effectiveRange;
    const activeBomb = host.zones.find(
      (z) => z.kind === 'explosiveBomb' && z.fromId === u.id && z.until > tick,
    );

    // W Rocket Jump (defensive): disengage when retreating/endangered OR leap out of lethal ultimates!
    if (u.canCast(1, tick)) {
      if (
        (retreating && enemies.some((e) => e.alive && near(u, e, 650))) ||
        (dodge && dodge.urgency >= 90 && hpPct < 0.65)
      ) {
        const escape = towards(u, home, 860, true);
        host.botCast(u, 1, escape);
        return true;
      }
    }

    // R Buster Shot: peel close divers OR execute wounded enemy champion!
    if (u.canCast(3, tick)) {
      const r = Math.max(0, Math.max(1, u.ranks[3]) - 1);
      for (const e of enemies) {
        if (!e.alive || e.stasis > 0 || !near(u, e, effR + u.radius + e.radius)) continue;
        const rDmg = mitigated([275, 325, 375][r] + u.bonusAd * 0.7 + u.ap, 'magic', u, e, tick);
        const lethal = e.hp + e.totalShield <= rDmg * 1.05;
        const diverThreat =
          heroes[e.hero].projectile === 0 &&
          near(u, e, 340) &&
          (hpPct < 0.62 || fight.stance !== 'allin');
        if (lethal || diverThreat) {
          host.botCast(u, 3, e);
          return true;
        }
      }
    }

    // E Explosive Charge: plant on priority champion in fight, enemy turret while sieging, or large monster!
    if (u.canCast(2, tick) && !activeBomb && !retreating && !urgentDodge) {
      if (focusHero && near(u, focusHero, effR + u.radius + focusHero.radius)) {
        host.botCast(u, 2, focusHero);
        return true;
      }
      if (
        focusAny &&
        (focusAny.kind === 'tower' || (focusAny.kind === 'monster' && focusAny.max >= 1200)) &&
        near(u, focusAny, effR + u.radius + focusAny.radius) &&
        u.mana > u.maxMana * 0.25
      ) {
        host.botCast(u, 2, focusAny);
        return true;
      }
    }

    // Q Rapid Fire: steroid whenever fighting champion, turret, or large monster!
    if (u.canCast(0, tick)) {
      const hitTarget = focusHero ?? focusAny;
      if (
        hitTarget &&
        near(u, hitTarget, effR + u.radius + hitTarget.radius + 60) &&
        (hitTarget.kind === 'hero' ||
          hitTarget.kind === 'tower' ||
          (hitTarget.kind === 'monster' && hitTarget.max >= 1200) ||
          !!activeBomb)
      ) {
        host.botCast(u, 0, u);
        return true;
      }
    }

    // W Rocket Jump (offensive): hop in for clean lethal reset!
    if (
      u.canCast(1, tick) &&
      !retreating &&
      !urgentDodge &&
      focusHero &&
      fight.stance === 'allin' &&
      hpPct > 0.55 &&
      near(u, focusHero, 880) &&
      !near(u, focusHero, 420)
    ) {
      const t = enemyTowerAt(host, u.team, focusHero, 60);
      const safeTower = !t || (cache.towerMinions.get(t.id) ?? 0) >= 2;
      if (safeTower && focusHero.hp < focusHero.max * 0.45) {
        host.botCast(u, 1, focusHero);
        return true;
      }
    }
  }

  // ================= 7. LEIF (ORNN — VANGUARD) =================
  if (u.hero === 'leif') {
    // R2 Call of the Forge God: headbutt the incoming ram straight through enemies!
    if (u.isRecastReady(3, tick)) {
      const ram = host.missiles.find((m) => m.id === u.ramId && m.kind === 'forgeRamIn');
      if (ram && near(u, ram.head, 270)) {
        const tgt = focusHero ?? enemies.find((e) => e.alive);
        const aim = tgt ? leadTarget(u, tgt, 150, 1650, 0.8) : pt(u.x + u.dx, u.z + u.dz);
        host.botCast(u, 3, aim);
        return true;
      }
    }

    // W Bellows Breath (CC shrug): reactive Unstoppable march beats offensive windups when urgent CC arrives!
    if (u.canCast(1, tick) && dodge && dodge.urgency >= 78 && focusHero && near(u, focusHero, 550)) {
      host.botCast(u, 1, focusHero);
      return true;
    }

    // E Searing Charge: prioritize Q Magma Pillar knockup combo, wall knockup, or low-HP escape!
    if (u.canCast(2, tick)) {
      if (retreating && hpPct < 0.3 && enemies.some((e) => e.alive && near(u, e, 520))) {
        host.botCast(u, 2, towards(u, home, 620, true));
        return true;
      }
      if (focusHero && !retreating && !urgentDodge) {
        // 1) Check our erupted Q Magma Pillar near enemy champion!
        const pillar = host.zones.find(
          (z) =>
            z.kind === 'magmaPillar' &&
            z.fromId === u.id &&
            (z.readyAt ?? 0) <= tick &&
            near(u, z, 620) &&
            enemies.some((e) => e.alive && e.stasis === 0 && near(z, e, 350 + e.radius)),
        );
        if (pillar) {
          const t = enemyTowerAt(host, u.team, pillar, 40);
          if (!t || (cache.towerMinions.get(t.id) ?? 0) > 0 || focusHero.hp < focusHero.max * 0.35) {
            host.botCast(u, 2, pillar);
            return true;
          }
        }
        // 2) Check any nearby Summoner's Rift wall (Pit, Base Rampart, Alcove, Jungle Cliff) next to enemy champion!
        if (fight.stance === 'allin' && near(u, focusHero, 600)) {
          const wallPt = nearestWallPoint(focusHero, 320, u.team);
          if (wallPt && near(u, wallPt, 620) && near(wallPt, focusHero, 340)) {
            const t = enemyTowerAt(host, u.team, wallPt, 40);
            if (!t || (cache.towerMinions.get(t.id) ?? 0) > 0) {
              host.botCast(u, 2, wallPt);
              return true;
            }
          }
        }
      }
    }

    // R1 Call of the Forge God: teamfight / engage initiation from afar!
    if (u.canCast(3, tick) && !u.isRecastReady(3, tick) && !retreating && !urgentDodge && focusHero) {
      const d = Math.sqrt(dist2(u, focusHero));
      if (
        d >= 450 &&
        d <= 2100 &&
        (fight.stance === 'allin' ||
          enemies.filter((e) => e.alive && near(focusHero, e, 600)).length >= 2)
      ) {
        host.botCast(u, 3, leadTarget(u, focusHero, 500, 1000, 0.9));
        return true;
      }
    }

    // W Bellows Breath: % max HP Brittle breath in close range!
    if (u.canCast(1, tick) && !retreating && !urgentDodge) {
      if (focusHero && near(u, focusHero, 450)) {
        host.botCast(u, 1, focusHero);
        return true;
      }
      if (
        focusAny &&
        (focusAny.kind === 'monster' || (focusAny.kind === 'minion' && u.mana > u.maxMana * 0.55)) &&
        near(u, focusAny, 430)
      ) {
        host.botCast(u, 1, focusAny);
        return true;
      }
    }

    // Q Volcanic Rupture: slow & spawn magma pillar behind priority enemy!
    if (u.canCast(0, tick) && !urgentDodge) {
      if (focusHero && near(u, focusHero, 760)) {
        host.botCast(u, 0, leadTarget(u, focusHero, 250, 1800, 0.55));
        return true;
      }
      if (focusAny?.kind === 'monster' && near(u, focusAny, 680) && u.mana > u.maxMana * 0.35) {
        host.botCast(u, 0, focusAny);
        return true;
      }
    }
  }

  // ================= 8. YAN (ZILEAN — SUPPORT) =================
  if (u.hero === 'yan') {
    // R Chronoshift: highest priority — save any allied champion (or self) near lethal HP!
    if (u.canCast(3, tick)) {
      let saveTarget: Unit | undefined;
      let lowestFrac = 1;
      for (const a of host.heroes) {
        if (
          !a.alive ||
          a.stasis > 0 ||
          a.team !== u.team ||
          a.chronoUntil > tick ||
          !near(u, a, 900 + a.radius)
        )
          continue;
        const frac = a.hp / Math.max(1, a.max);
        const underFire =
          enemies.some((e) => e.alive && near(a, e, 750)) ||
          (cache.incomingDmg.get(a.id) ?? 0) >= a.hp;
        if (underFire && frac < 0.28 && frac < lowestFrac) {
          lowestFrac = frac;
          saveTarget = a;
        }
      }
      if (saveTarget) {
        host.botCast(u, 3, saveTarget);
        return true;
      }
    }

    // W Rewind: reset Q for instant double-bomb stun combo, or reset E when retreating/chasing!
    if (u.canCast(1, tick)) {
      const bombedEnemy = enemies.find(
        (e) =>
          e.alive &&
          host.zones.some(
            (z) => z.kind === 'timeBomb' && z.fromId === u.id && z.targetId === e.id && z.until > tick,
          ),
      );
      if (
        (bombedEnemy && u.cooldowns[0] > 0 && u.mana >= u.skillCost(1) + u.skillCost(0)) ||
        (retreating && u.cooldowns[2] > 0) ||
        (fight.stance === 'allin' && u.cooldowns[0] > 3 * HZ && u.mana > u.maxMana * 0.4)
      ) {
        host.botCast(u, 1, u);
        return true;
      }
    }

    // Q Time Bomb: prioritize double-bombing an already bombed enemy for instant AoE stun!
    if (u.canCast(0, tick) && !urgentDodge) {
      const bombedEnemy = enemies.find(
        (e) =>
          e.alive &&
          e.stasis === 0 &&
          near(u, e, 890) &&
          host.zones.some(
            (z) => z.kind === 'timeBomb' && z.fromId === u.id && z.targetId === e.id && z.until > tick,
          ),
      );
      if (bombedEnemy) {
        host.botCast(u, 0, leadTarget(u, bombedEnemy, 250, 2000, 0.5));
        return true;
      }
      if (focusHero && near(u, focusHero, 880)) {
        host.botCast(u, 0, leadTarget(u, focusHero, 250, 2000, 0.55));
        return true;
      }
      const soloSup = !host.heroes.some(
        (a) => a.alive && a.team === u.team && a.id !== u.id && !isSupportRole(a.hero) && near(u, a, 920),
      );
      if (
        soloSup &&
        focusAny &&
        (focusAny.kind === 'minion' || focusAny.kind === 'monster') &&
        near(u, focusAny, 840) &&
        u.mana > u.maxMana * 0.45
      ) {
        host.botCast(u, 0, focusAny);
        return true;
      }
    }

    // E Time Warp: slow priority enemy in range (sets up easy double-bomb!) OR speed up fleeing ally/self!
    if (u.canCast(2, tick)) {
      if (retreating && enemies.some((e) => e.alive && near(u, e, 650))) {
        host.botCast(u, 2, u);
        return true;
      }
      if (focusHero && near(u, focusHero, 550 + u.radius + focusHero.radius)) {
        host.botCast(u, 2, focusHero);
        return true;
      }
      const allyNeedSpeed = host.heroes.find(
        (a) =>
          a.alive &&
          a.stasis === 0 &&
          a.team === u.team &&
          a !== u &&
          near(u, a, 550 + u.radius + a.radius) &&
          ((a.hp < a.max * 0.4 && enemies.some((e) => e.alive && near(a, e, 650))) ||
            (heroes[a.hero].projectile === 0 && enemies.some((e) => e.alive && near(a, e, 620)))),
      );
      if (allyNeedSpeed) {
        host.botCast(u, 2, allyNeedSpeed);
        return true;
      }
    }
  }

  // ================= 9. HOGAN (OLAF — FIGHTER / JUNGLE) =================
  if (u.hero === 'hogan') {
    // R Ragnarok: instant CC cleanse when disabled OR unstoppable charge into all-in!
    if (u.canCast(3, tick)) {
      const ccd = u.stun > 0 || u.root > 0 || u.charm > 0 || u.silence > 0 || u.slowPct >= 35;
      if (
        (ccd && enemies.some((e) => e.alive && near(u, e, 850))) ||
        (fight.stance === 'allin' && focusHero && near(u, focusHero, 560) && hpPct > 0.3)
      ) {
        host.botCast(u, 3, u);
        return true;
      }
    }

    // E Reckless Swing: massive True Damage cleave on priority champion or jungle monster!
    if (u.canCast(2, tick) && !retreating && !urgentDodge && hpPct > 0.22) {
      if (focusHero && near(u, focusHero, 325 + u.radius + focusHero.radius)) {
        host.botCast(u, 2, focusHero);
        return true;
      }
      if (focusAny?.kind === 'monster' && near(u, focusAny, 325 + u.radius + focusAny.radius)) {
        host.botCast(u, 2, focusAny);
        return true;
      }
    }

    // W Tough It Out: AS steroid + missing-HP shield + AA reset in melee combat!
    if (u.canCast(1, tick)) {
      const fighting =
        (focusHero && near(u, focusHero, 320)) ||
        (focusAny?.kind === 'monster' &&
          near(u, focusAny, u.effectiveRange + u.radius + focusAny.radius + 60) &&
          hpPct < 0.85);
      if (fighting && (hpPct < 0.82 || fight.stance === 'allin')) {
        host.botCast(u, 1, u);
        return true;
      }
    }

    // Q Undertow: throw axe slightly past target for easy pickup & slow/armor shred!
    if (u.canCast(0, tick) && !urgentDodge) {
      if (focusHero && near(u, focusHero, 940)) {
        const aim = leadTarget(u, focusHero, 250, 1600, 0.55);
        const past = towards(u, aim, Math.min(980, Math.sqrt(dist2(u, aim)) + 110), true);
        host.botCast(u, 0, past);
        return true;
      }
      if (focusAny?.kind === 'monster' && near(u, focusAny, 700) && u.mana > u.maxMana * 0.2) {
        host.botCast(u, 0, focusAny);
        return true;
      }
    }
  }

  // ================= 10. BOLTON (XERATH — ARTILLERY MAGE) =================
  if (u.hero === 'bolton') {
    // R2 Rite of the Arcane: fire artillery lightning shots at visible low-HP / priority champions within 5000u!
    if (u.rBarrageShots > 0 && u.rBarrageUntil > tick) {
      // Let retreat / urgent dodge cancel R2 via normal single-step movement in stepBot!
      if (retreating || urgentDodge) return false;
      const closeThreat = enemies.some((e) => e.alive && near(u, e, 560));
      let bestTgt: Unit | undefined;
      let bestScore = -Infinity;
      for (const e of enemies) {
        if (!e.alive || e.stasis > 0 || !near(u, e, 4950)) continue;
        const score = ROLE_PRIORITY[e.hero] * 100 + (1 - e.hp / Math.max(1, e.max)) * 220;
        if (score > bestScore) {
          bestScore = score;
          bestTgt = e;
        }
      }
      if (closeThreat || (!bestTgt && u.rBarrageUntil - tick < 8 * HZ)) {
        // Section 9D handles cancelling R2 and stepping safely away with exactly one move!
        return true;
      }
      if (u.isRecastReady(3, tick) && bestTgt) {
        host.botCast(u, 3, leadTarget(u, bestTgt, 627, 0, 0.7));
        return true;
      }
      return true;
    }

    // Q2 Arcanopulse: release beam once charged past target distance!
    if (u.qChargeAt >= 0) {
      const chargeR = u.boltonQRange(tick);
      const tgt = focusHero ?? focusAny;
      if (
        (tgt && near(u, tgt, chargeR - 60)) ||
        tick - u.qChargeAt >= Math.round(1.5 * HZ) ||
        (retreating && enemies.some((e) => e.alive && near(u, e, 480)))
      ) {
        const aim = tgt ? leadTarget(u, tgt, 528, 0, 0.65) : pt(u.x + u.dx, u.z + u.dz);
        host.botCast(u, 0, aim);
        return true;
      }
      return false;
    }

    // E Shocking Orb: peel closing divers OR stun exposed champions with clear line of sight!
    if (u.canCast(2, tick) && focusHero && near(u, focusHero, 1060)) {
      const aim = leadTarget(u, focusHero, 250, 1400, 0.65);
      const blocked = cache.teamMinions[1 - u.team].some(
        (m) =>
          m.alive &&
          near(u, m, Math.sqrt(dist2(u, aim))) &&
          segmentHits(u, aim, m, 60 + m.radius),
      );
      if (!blocked && (near(u, focusHero, 650) || (!retreating && !urgentDodge))) {
        host.botCast(u, 2, aim);
        return true;
      }
    }

    // W Eye of Destruction: epicenter slow + burst on enemy champion (sets up easy Q/E!)
    if (u.canCast(1, tick) && !urgentDodge) {
      if (focusHero && near(u, focusHero, 980)) {
        host.botCast(u, 1, leadTarget(u, focusHero, 778, 0, 0.65));
        return true;
      }
      if (focusAny?.kind === 'monster' && near(u, focusAny, 900) && u.mana > u.maxMana * 0.35) {
        host.botCast(u, 1, focusAny);
        return true;
      }
      if (focusAny?.kind === 'minion' && near(u, focusAny, 900) && u.mana > u.maxMana * 0.55) {
        const cluster = cache.teamMinions[1 - u.team].filter(
          (m) => m.alive && near(focusAny, m, 260),
        ).length;
        if (cluster >= 3) {
          host.botCast(u, 1, focusAny);
          return true;
        }
      }
    }

    // Q1 Arcanopulse: start charging long-range artillery poke!
    if (u.canCast(0, tick) && !retreating && !urgentDodge) {
      if (focusHero && near(u, focusHero, 1400)) {
        host.botCast(u, 0, focusHero);
        return true;
      }
      if (focusAny?.kind === 'monster' && near(u, focusAny, 950) && u.mana > u.maxMana * 0.35) {
        host.botCast(u, 0, focusAny);
        return true;
      }
    }

    // R1 Rite of the Arcane: anchor from safe distance to snipe wounded champions within 4600u!
    if (
      u.canCast(3, tick) &&
      !retreating &&
      !urgentDodge &&
      !enemies.some((e) => e.alive && near(u, e, 850))
    ) {
      const snipeTarget = enemies.find(
        (e) => e.alive && !e.stasis && near(u, e, 4600) && e.hp < e.max * 0.52,
      );
      if (snipeTarget) {
        host.botCast(u, 3, snipeTarget);
        return true;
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
  const readyIn = Math.ceil(u.attackMs / STEP);
  const isSupport = isSupportRole(u.hero) && hasPassive(u.items, 'worldAtlas');

  let bestKill: Unit | undefined;
  let bestKillScore = -Infinity;
  let prepMinion: Unit | undefined;
  let prepLowHp = Infinity;
  let bestPush: Unit | undefined;
  let bestPushScore = -Infinity;

  const tick = host.tick;

  for (const m of foes) {
    if (!m.alive) continue;
    const d = Math.sqrt(dist2(u, m));
    // Allow a short detour around terrain without dropping the current target.
    const current = u.target === m.id;
    if (d > searchR + m.radius + (current ? 160 : 0)) continue;
    // Use the same safety margin as the approach so we only select reachable minions.
    if (d > reach + m.radius && isUnderUntankedTower(host, cache, u, m)) continue;
    // The carry's ability to farm this minion doesn't change as the support moves.
    const allyCarryNear =
      isSupport &&
      host.heroes.some(
        (a) => a.alive && a.team === u.team && !isSupportRole(a.hero) && near(m, a, 920),
      );

    const myDmg = host.lastHitDamage(u, m);
    const walkTicks =
      d > reach + m.radius
        ? Math.ceil((d - reach - m.radius) / Math.max(10, u.distancePerTick))
        : 0;
    const travelTicks = u.projectile
      ? Math.max(1, Math.round((Math.min(d, reach + m.radius) * HZ) / u.projectile))
      : 0;
    const release = tick + Math.max(readyIn, walkTicks) + u.windup;
    const myHitTick = release + travelTicks;

    // Projectiles already in flight resolve before new attacks on the same tick.
    let dmgBeforeMe = 0;
    let dmgAfterMe = 0;
    const shots = cache.shotsByTarget.get(m.id);
    if (shots) {
      for (const s of shots) {
        if (s.at <= myHitTick) dmgBeforeMe += s.damage;
        else dmgAfterMe += s.damage;
      }
    }
    const winds = cache.windingByTarget.get(m.id);
    if (winds) {
      for (const w of winds) {
        // Same-tick hits resolve in launch order. On a tied launch,
        // towers and minions act before heroes on even simulation ticks.
        const first = w.release < release || (w.release === release && release % 2 === 0);
        if (w.at < myHitTick || (w.at === myHitTick && first)) dmgBeforeMe += w.dmg;
        else dmgAfterMe += w.dmg;
      }
    }
    const attackers = cache.minionTargeters.get(m.id) ?? 0;
    const hpAtMyHit = m.hp - dmgBeforeMe;
    // Don't waste an attack or a walk on a minion already claimed by a shot.
    if (hpAtMyHit <= 0) continue;

    // 1. Take the last hit when our attack will finish the minion.
    if (hpAtMyHit <= myDmg) {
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
      (dmgAfterMe > 0 || attackers >= 2 || (attackers >= 1 && hpAtMyHit <= myDmg * 1.55)) &&
      hpAtMyHit > myDmg &&
      hpAtMyHit <= myDmg * 2.0 &&
      d <= reach + m.radius + 260
    ) {
      if (hpAtMyHit < prepLowHp) {
        prepLowHp = hpAtMyHit;
        prepMinion = m;
      }
      continue; // Don't prematurely chip THIS minion and leave it at 10 HP for casters to steal!
    }

    // 3. Healthy push / trim target (prefer untouched healthy minions so we never sabotage our own last-hits!)
    if (!allyCarryNear || (hpAtMyHit > myDmg * 3 && !attackers && d <= reach + m.radius)) {
      const pushScore =
        (m.troop === 'super' ? 220 : m.troop === 'siege' ? 110 : 0) +
        m.hp * 0.22 -
        d * 0.35 +
        (current ? 50 : 0);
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

// A minion only switches aggro if it is close to both champions. Allow a
// little movement during windup beyond the 650-unit aggro check.
function wouldDrawWave(cache: AiCache, u: Unit, enemy: Unit): boolean {
  let count = 0;
  for (const m of cache.teamMinions[1 - u.team]) {
    if (!m.alive || !near(u, m, 680) || !near(enemy, m, 680)) continue;
    if (++count >= 3) return true;
  }
  return false;
}

// Prefer the core, then inhibitors, then turrets with minion cover.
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
    // The two Nexus turrets are close enough that steering around the
    // core can make a different one look closer on each step.
    const currentTurret = s.kind === 'tower' && s.tier === 4 && s.id === u.target;
    const score =
      (s.kind === 'core' ? 1000 : s.kind === 'inhibitor' ? 700 : 400) +
      (currentTurret ? 35 : 0) - d * 0.2 - s.hp * 0.02;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

// Validate an existing dodge commit so blinks, new hazards, or opposite threats don't hold stale coordinates.
function canKeepDodge(
  cache: AiCache,
  u: Unit,
  tick: number,
  dodge?: DodgeInfo,
): Point | undefined {
  if (u.aiCommitKind !== 1 || tick >= u.aiCommitUntil) return undefined;
  if (dodge && dodge.urgency >= 95) return undefined;
  const commitPt = pt(u.aiCommitX, u.aiCommitZ);
  if (!near(u, commitPt, 320) || (dodge && near(u, commitPt, 36))) return undefined;
  if (insideGroveOrEdge(commitPt, 45, u.team)) return undefined;
  for (const z of cache.enemyZones[u.team]) {
    if (near(commitPt, z, z.radius + u.radius + 35)) return undefined;
  }
  // Finish the sidestep after clearing the edge of the projectile's path.
  if (!dodge) return commitPt;
  const cx = commitPt.x - u.x,
    cz = commitPt.z - u.z;
  const dx = dodge.point.x - u.x,
    dz = dodge.point.z - u.z;
  if (cx * dx + cz * dz < 0) return undefined;
  return commitPt;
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

  // Close the game before taking another trade or starting a retreat.
  const core = host.cores[1 - u.team];
  if (
    core.alive &&
    u.attackMs === 0 &&
    near(u, core, u.effectiveRange + u.radius + core.radius) &&
    !host.locked(core) &&
    core.hp <= estimateBasicDamage(u, core, tick)
  ) {
    host.botStrike(u, core);
    if (u.winding === core.id) {
      u.target = core.id;
      return;
    }
  }

  // 2. SITUATIONAL AWARENESS
  const focusHero = pickPriorityHero(host, cache, u, 1180);
  const fight = assessFight(host, cache, u, focusHero);
  const dodge = findDodge(host, cache, u);
  const sidestep = canKeepDodge(cache, u, tick, dodge);

  // Hysteresis for retreat mode (Garen heals in lane with Perseverance when safe!)
  if (fight.stance === 'retreat') u.retreat = true;
  else if (hpPct > 0.65 && manaPct > 0.35) u.retreat = false;
  else if (u.hero === 'lancelot' && hpPct > 0.32 && fight.enemiesNear === 0 && u.gold < 1300) {
    u.retreat = false;
  }

  // Give defensive spells and urgent dodges priority over travel and combat.
  const urgent = dodge && dodge.urgency >= (u.retreat ? 55 : 72);
  if (u.retreat || urgent) {
    if (castChampionSpells(host, cache, u, focusHero, focusHero, fight, dodge)) {
      if (u.casting || u.stasis > 0) return;
    }
  }
  if (sidestep) {
    host.botMove(u, sidestep);
    return;
  }
  // Once complete or invalid, don't resume an old dodge when we walk away.
  if (u.aiCommitKind === 1) u.aiCommitKind = 0;
  if (urgent) {
    commitMove(u, 1, dodge.point, tick + 8);
    host.botMove(u, dodge.point);
    return;
  }

  // Emergency retreat and safe recall.
  if (u.retreat) {
    // Recall cleanly behind nearest allied turret or safely out of vision/minion path!
    const enemyClose = cache.visibleEnemies[u.team].some((e) => e.alive && near(u, e, 1250));
    const minionClose = cache.teamMinions[1 - u.team].some((m) => m.alive && near(u, m, 900));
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
        // Don't double back toward the pursuer to get around a wall.
        const blocked = wallBlocks(u, safeSpot, u.team, WALL_CLEARANCE);
        moveSmart(host, u, blocked ? fountains[u.team] : safeSpot);
        return;
      }
      host.botRecall(u);
      return;
    }
    moveSmart(host, u, fountains[u.team]);
    return;
  }

  // 5. TURRET FOCUS LOCK, AGGRO & PREEMPTIVE LAST-MINION SAFETY (with clean hysteresis band!)
  // Keep the wider exit radius for every reason we backed off, including
  // active aggro and a dying last minion. Fresh cover can still cancel the exit.
  const exitingTower = u.aiCommitKind === 3 && tick < u.aiCommitUntil;
  for (const enemyTower of host.towers) {
    if (!enemyTower.alive || enemyTower.team === u.team) continue;
    if (!near(u, enemyTower, enemyTower.range + enemyTower.radius + (exitingTower ? 260 : 115)))
      continue;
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
      const exitRange = enemyTower.range + enemyTower.radius + 260;
      let safeOut = pt(u.aiCommitX, u.aiCommitZ);
      // Reuse the chosen flank at a wall. Replan if it won't clear the
      // tower we're escaping (for example, a second tower in the base).
      if (!exitingTower || near(enemyTower, safeOut, exitRange - 30) || crossesHazard(host, u, safeOut)) {
        safeOut = turretExit(host, u, enemyTower, exitRange);
        const aggroUntil = enemyTower.aggro === u.id ? enemyTower.angryUntil : 0;
        commitMove(u, 3, safeOut, Math.max(tick + 10, aggroUntil));
      }
      if (!near(u, safeOut, 30)) host.botMove(u, safeOut);
      return;
    }
  }
  if (exitingTower) u.aiCommitKind = 0;

  // Recall across the map to an endangered base before considering local
  // farm. If it isn't safe to channel, start moving back immediately.
  if (u.aiGoal === AI_GOAL.DEFEND) {
    const defPt = pt(u.aiGoalX, u.aiGoalZ);
    if (near(defPt, home, 3200) && !near(u, defPt, 2400)) {
      u.target = -1;
      if (
        !near(u, home, 5600) &&
        fight.enemiesNear === 0 &&
        tick - u.lastHit > 3 * HZ &&
        !cache.teamMinions[1 - u.team].some((m) => m.alive && near(u, m, 680))
      ) {
        host.botRecall(u);
      } else {
        moveSmart(host, u, defPt);
      }
      return;
    }
  }

  // 6. SMART GOLD-SPIKE RECALL (clear the wave FIRST, then recall with >= 1350g or Legendary spike!)
  if (
    !u.inBase &&
    u.aiGoal !== AI_GOAL.DEFEND &&
    fight.enemiesNear === 0 &&
    tick - u.lastHit > 4 * HZ &&
    u.gold >= 1350 &&
    canUpgrade(host, u)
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

  // Wait for backup before pulling a fresh Baron or Elder. Checking this
  // after target selection would let a ranged attack start the encounter.
  if (u.aiGoal === AI_GOAL.OBJECTIVE && fight.enemiesNear === 0) {
    const pit = pt(u.aiGoalX, u.aiGoalZ);
    if (
      near(u, pit, 1250) &&
      cache.monsters.some(
        (m) =>
          (m.monsterKind === 'baron' || m.monsterKind === 'elder') &&
          near(m, pit, 450) &&
          m.hp === m.max,
      ) &&
      !host.heroes.some(
        (a) => a.alive && a.team === u.team && a !== u && !a.retreat && !a.recall && near(a, pit, 1100),
      )
    ) {
      u.target = -1;
      const waitSpot = towards(pit, home, 620, true);
      if (!near(u, waitSpot, 180)) moveSmart(host, u, waitSpot);
      return;
    }
  }

  // 7. PICK COMBAT TARGET (Structure vs Priority Champion vs Neutral Objective/Camp vs Precision Last-Hit Minion)
  const structureTarget = pickStructureTarget(host, cache, u, 920);
  const onCore = structureTarget === core && near(u, core, u.effectiveRange + u.radius + core.radius);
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
      if (!m.alive || !m.monsterKind) continue;
      const spec = monsters[m.monsterKind];
      const mHome = pt(m.homeX, m.homeZ);
      // Match strictly the assigned objective (epic boss at pit) or assigned camp (by camp home, never stray Scuttle!)
      const inFocusCamp =
        u.aiGoal === AI_GOAL.OBJECTIVE
          ? !!spec.epic && near(mHome, goalPt, 450)
          : u.aiGoal === AI_GOAL.JUNGLE && near(mHome, goalPt, 350);
      if (!inFocusCamp && m.aggro !== u.id) continue;
      if (!near(u, m, u.target === m.id ? 1350 : 1100)) continue;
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
    !!focusHero &&
    near(
      u,
      focusHero,
      u.effectiveRange + u.radius + focusHero.radius + (u.target === focusHero.id ? 140 : 70),
    );
  const lethalMinion = minionPlan.isLethal && !!minionPlan.target;
  const earlyLaning = tick < 12 * 60 * HZ;
  const heroKillable =
    !!focusHero &&
    focusHero.hp + focusHero.totalShield <= estimateSpellKillBurst(u, focusHero, tick) * 1.05;
  // Three nearby minions can outdamage a level-one hero. Thin the wave
  // before drawing its aggro, unless we can finish the opponent or have help.
  const respectWave =
    !!focusHero &&
    u.level < 6 &&
    !heroKillable &&
    fight.enemiesNear >= fight.alliesNear &&
    fight.enemyMinionsNear >= 3 &&
    focusHero.hp > focusHero.max * 0.42 &&
    wouldDrawWave(cache, u, focusHero);
  const tradingBack =
    !!focusHero &&
    tick - u.lastHeroHit < Math.round(1.5 * HZ) &&
    heroInAttackRange &&
    fight.stance !== 'defensive';
  // Never lock primaryTarget onto an unreachable hero hiding under an untanked enemy turret (prevents 10s freezes!)
  const focusUntankedUnreachable =
    !!focusHero &&
    isUnderUntankedTower(host, cache, u, focusHero) &&
    !(
      heroInAttackRange &&
      !enemyTowerAt(host, u.team, u, 20)
    ) &&
    !(
      heroKillable &&
      hpPct > 0.6 &&
      near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius + 140)
    );
  const focusOverChase =
    !!focusHero &&
    earlyLaning &&
    fight.stance === 'trade' &&
    !heroKillable &&
    !near(u, focusHero, u.effectiveRange + 280);
  const prepUrgent =
    !!minionPlan.prepMinion &&
    minionPlan.prepMinion.hp <= host.lastHitDamage(u, minionPlan.prepMinion) * 1.35;

  // A screened defender can draw turret fire onto us even with minion
  // cover. Spend that cover on the tower while we're in its aggro radius.
  const siege =
    u.aiGoal === AI_GOAL.GROUP &&
    structureTarget?.kind === 'tower' &&
    !heroKillable &&
    !!focusHero &&
    fight.stance !== 'defensive' &&
    near(structureTarget, u, structureTarget.range + structureTarget.radius + u.radius) &&
    near(structureTarget, focusHero, structureTarget.range + structureTarget.radius + 200) &&
    (cache.towerMinions.get(structureTarget.id) ?? 0) >= 2;
  if (
    structureTarget &&
    (siege || structureTarget.kind === 'core' || structureTarget.kind === 'inhibitor') &&
    (onCore || fight.stance !== 'defensive')
  ) {
    primaryTarget = structureTarget;
  } else if (focusHero && heroKillable && !focusUntankedUnreachable) {
    primaryTarget = focusHero;
  } else if (
    earlyLaning &&
    lethalMinion &&
    minionPlan.target &&
    (!heroInAttackRange ||
      near(u, minionPlan.target, u.effectiveRange + u.radius + minionPlan.target.radius + 120))
  ) {
    // Challenger laning rule: secure reachable last-hits without turning 180 deg away from an active trade!
    primaryTarget = minionPlan.target;
  } else if (
    focusHero &&
    !focusUntankedUnreachable &&
    !respectWave &&
    !focusOverChase &&
    (fight.stance === 'allin' ||
      tradingBack ||
      (fight.stance === 'trade' && heroInAttackRange && !prepUrgent))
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
  if (!primaryTarget && structureTarget && fight.stance !== 'defensive' && !prepUrgent) {
    primaryTarget = structureTarget;
  }
  if (!primaryTarget && minionPlan.target) {
    primaryTarget = minionPlan.target;
  }
  if (
    !primaryTarget &&
    focusHero &&
    !respectWave &&
    !focusUntankedUnreachable &&
    fight.stance === 'trade' &&
    !prepUrgent &&
    near(u, focusHero, u.effectiveRange + (isSupportRole(u.hero) ? 270 : 220))
  ) {
    const safeSupPoke = !isSupportRole(u.hero) || fight.enemyMinionsNear < 6;
    if (safeSupPoke) primaryTarget = focusHero;
  }

  u.target = primaryTarget?.id ?? -1;

  // 8. CHAMPION COMBO & SPELL CASTING
  if (
    castChampionSpells(
      host,
      cache,
      u,
      respectWave || siege ? undefined : focusHero,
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
    const spinTarget =
      (respectWave ? undefined : focusHero) ??
      primaryTarget ??
      cache.teamMinions[1 - u.team].find((m) => near(u, m, 520)) ??
      cache.monsters.find((m) => near(u, m, 520));
    if (spinTarget?.alive) {
      const lead = pt(spinTarget.x + spinTarget.vx * 3, spinTarget.z + spinTarget.vz * 3);
      if (!near(u, lead, 85)) host.botMove(u, lead);
      return;
    }
    if (u.isRecastReady(2, tick)) {
      host.botCast(u, 2, u);
      return;
    }
  }

  // B) Akali Assassin's Mark Ring: intentionally step across 500-unit ring edge to arm Swinging Kama!
  if (u.hero === 'masamune' && u.passiveReady === 0) {
    const ring = cache.assassinRings.get(u.id);
    if (ring && near(u, ring, ring.radius)) {
      const distFromCenter = Math.sqrt(dist2(u, ring));
      // Step out quickly whenever close to ring edge (or during AA cooldown if >= 200 from center)!
      if (distFromCenter >= 320 || (u.attackMs > 0 && distFromCenter >= 200)) {
        const edgeOut = towards(ring, u, ring.radius + 70, true);
        if (!insideGroveOrEdge(edgeOut, 45, u.team) && !enemyTowerAt(host, u.team, edgeOut, 10)) {
          host.botMove(u, edgeOut);
          return;
        }
      }
    }
  }

  // C) Akali Twilight Shroud Stealth Dance: weave smoothly inside smoke while recovering Energy/CDs!
  if (u.hero === 'masamune' && u.invis && (u.mana < 70 || u.attackMs > 0)) {
    const shroud = cache.shrouds.get(u.id);
    if (shroud && focusHero && near(u, focusHero, 650)) {
      const dir = nextStrafeDir(u, tick);
      const ang = Math.atan2(focusHero.z - shroud.z, focusHero.x - shroud.x) + dir * 1.35;
      const dancePt = pt(
        Math.round(shroud.x + Math.cos(ang) * 220),
        Math.round(shroud.z + Math.sin(ang) * 220),
      );
      if (!near(u, dancePt, 35)) host.botMove(u, dancePt);
      return;
    }
  }

  // D) Bolton Rite of the Arcane: remain anchored while firing, or cancel & step back on close threat!
  if (u.hero === 'bolton' && u.rBarrageShots > 0 && u.rBarrageUntil > tick) {
    const closeThreat = cache.visibleEnemies[u.team].some((e) => e.alive && near(u, e, 560));
    const anyTarget = cache.visibleEnemies[u.team].some(
      (e) => e.alive && e.stasis === 0 && near(u, e, 4950),
    );
    if (closeThreat || (!anyTarget && u.rBarrageUntil - tick < 8 * HZ)) {
      host.botMove(u, towards(u, home, 280, true));
      return;
    }
    return;
  }

  // E) Hogan Undertow Axe Pickup: step cleanly onto nearby dropped axe to reset Undertow!
  if (u.hero === 'hogan' && u.cooldowns[0] > 0 && fight.stance !== 'retreat') {
    const axe = host.zones.find(
      (z) => z.kind === 'droppedAxe' && z.fromId === u.id && near(u, z, 420),
    );
    if (axe && (u.attackMs > 0 || !primaryTarget || !near(u, primaryTarget, u.effectiveRange + 120))) {
      const t = enemyTowerAt(host, u.team, axe, 20);
      if (!t || (cache.towerMinions.get(t.id) ?? 0) > 0) {
        host.botMove(u, axe);
        return;
      }
    }
  }

  // 10. SECONDARY DODGING (medium-urgency skillshots/zones during attack cooldown or idle)
  if (dodge && (u.attackMs > 0 || !primaryTarget || dodge.urgency >= 54)) {
    commitMove(u, 1, dodge.point, tick + 7);
    host.botMove(u, dodge.point);
    return;
  }

  // 11. DEFENSIVE SPACING / TETHERING (smooth deadband — never bounces back into danger every tick!)
  if (fight.stance === 'defensive' && focusHero && !onCore) {
    const dToThreat = Math.sqrt(dist2(u, focusHero));
    const threatBuffer =
      fight.enemiesNear > fight.alliesNear
        ? focusHero.effectiveRange + focusHero.radius + u.radius + (isSupportRole(u.hero) ? 140 : 75)
        : 0;
    const safeRange = Math.max(
      isRanged(u) ? Math.round((u.effectiveRange + u.radius + focusHero.radius) * 0.92) : 540,
      threatBuffer,
    );
    if (
      isRanged(u) &&
      !respectWave &&
      fight.enemiesNear <= fight.alliesNear &&
      u.attackMs === 0 &&
      near(u, focusHero, u.effectiveRange + u.radius + focusHero.radius) &&
      !isUnderUntankedTower(host, cache, u, focusHero)
    ) {
      host.botStrike(u, focusHero);
      return;
    }
    // Finish the short step before strafing. The safe range can change
    // every tick as other fighters cross the edge of the engagement.
    if (u.aiCommitKind === 2 && tick < u.aiCommitUntil) {
      moveSmart(host, u, pt(u.aiCommitX, u.aiCommitZ));
      return;
    }
    if (dToThreat < safeRange - 25) {
      const back = towards(focusHero, u, safeRange + 170, true);
      const blend = pt(
        Math.round(back.x * 0.72 + home.x * 0.28),
        Math.round(back.z * 0.72 + home.z * 0.28),
      );
      let dest = towards(u, blend, 260, true);
      // Never step straight back into an active enemy ground hazard (prevents dodge <-> defensive ping-pong!)
      const stepIntoZone = cache.enemyZones[u.team].find((z) =>
        near(dest, z, z.radius + u.radius + 55),
      );
      if (stepIntoZone) {
        const alt = weaveStep(host, cache, u, stepIntoZone);
        if (alt) dest = alt;
      }
      const safeDest = insideGroveOrEdge(dest, 50, u.team) ? home : dest;
      commitMove(u, 2, safeDest, tick + 8);
      moveSmart(host, u, safeDest);
      return;
    }
    // Inside the defensive tether buffer [safeRange - 25 .. safeRange + 185]:
    // Do NOT fall through to march straight back into the threat! Farm safe minions or weave laterally.
    if (dToThreat < safeRange + 185) {
      if (
        primaryTarget &&
        primaryTarget.kind === 'minion' &&
        near(u, primaryTarget, u.effectiveRange + u.radius + primaryTarget.radius)
      ) {
        if (u.attackMs <= 0) {
          host.botStrike(u, primaryTarget);
          return;
        }
      }
      const weave = weaveStep(host, cache, u, focusHero, {
        center: focusHero,
        radius: safeRange + 155,
      });
      if (weave) host.botMove(u, weave);
      return;
    }
  }

  // 12. ACTIVE COMBAT EXECUTION & HUMAN-LIKE ORB-WALKING / KITING
  if (primaryTarget) {
    // Ranged bots must path cleanly INSIDE a neutral monster's pit & leash ring BEFORE firing!
    if (isRanged(u) && primaryTarget.kind === 'monster') {
      const mHome = pt(primaryTarget.homeX, primaryTarget.homeZ);
      const safeLeash = Math.max(240, primaryTarget.leash - 85);
      if (wallBlocks(u, mHome, u.team) || !near(u, mHome, safeLeash)) {
        moveSmart(host, u, monsterStandPoint(u, primaryTarget));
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
    if ((siege || onCore) && inRange) return;

    // ORB-WALKING / KITING / HUMAN WEAVING DURING ATTACK COOLDOWN
    // Note: if we just kited slightly past max range while attackMs > 220, keep kiting/weaving smoothly
    // instead of instantly flipping 180 deg back into the enemy before our attack is even ready!
    const orbWalkWindow =
      u.attackMs > 0 &&
      (inRange || (isRanged(u) && u.attackMs > 220 && near(u, primaryTarget, reach + 160)));
    if (orbWalkWindow) {
      if (isRanged(u)) {
        // When fighting a neutral camp / Dragon / Baron, stay steady INSIDE the open pit & leash ring!
        if (primaryTarget.kind === 'monster') {
          const mHome = pt(primaryTarget.homeX, primaryTarget.homeZ);
          if (wallBlocks(u, mHome, u.team) || !near(u, mHome, Math.max(240, primaryTarget.leash - 105))) {
            moveSmart(host, u, monsterStandPoint(u, primaryTarget));
          }
          return;
        }
        // Find closest visible enemy champion to space / orb-walk around
        let closestThreat: Unit | undefined;
        let lowD2 = Infinity;
        for (const e of cache.visibleEnemies[u.team]) {
          if (!e.alive) continue;
          const d2 = dist2(u, e);
          if (d2 < lowD2) {
            lowD2 = d2;
            closestThreat = e;
          }
        }
        if (closestThreat && lowD2 <= 1120 * 1120) {
          const d = Math.sqrt(lowD2);
          const meleeThreat = heroes[closestThreat.hero].projectile === 0;
          // Center-to-center ideal spacing (properly includes both unit radii!)
          const ideal = Math.round(
            (u.effectiveRange + u.radius + closestThreat.radius) * (meleeThreat ? 0.9 : 0.87),
          );
          const activeKite = u.aiCommitKind === 2 && tick < u.aiCommitUntil;
          if (d < ideal - 55 || (activeKite && d < ideal + 20)) {
            // Kite cleanly away from closing enemy with short commitment so we never flip away<->weave!
            const away = towards(closestThreat, u, ideal + 135, true);
            let safeStep = towards(
              u,
              pt(
                Math.round(away.x * 0.75 + home.x * 0.25),
                Math.round(away.z * 0.75 + home.z * 0.25),
              ),
              220,
              true,
            );
            // A melee flanker may be between us and home. Don't kite
            // straight through their attack range.
            if (meleeThreat && dist2(safeStep, closestThreat) < lowD2) {
              safeStep = towards(u, away, 220, true);
            }
            if (!insideGroveOrEdge(safeStep, 50, u.team) && !enemyTowerAt(host, u.team, safeStep, 20)) {
              if (!activeKite) commitMove(u, 2, safeStep, tick + 7);
              host.botMove(u, safeStep);
              return;
            }
          } else if (
            primaryTarget.kind === 'hero' &&
            (fight.stance === 'allin' ||
              (fight.stance === 'trade' &&
                hpPct > closestThreat.hp / Math.max(1, closestThreat.max) + 0.14)) &&
            d > ideal + 55
          ) {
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
          } else if (u.attackMs >= 120) {
            // In ideal spacing sweet spot: smoothly strafe/orb-walk laterally like a human player!
            const weave = weaveStep(host, cache, u, closestThreat, {
              center: primaryTarget,
              radius: Math.max(180, reach + 40),
            });
            if (weave) {
              host.botMove(u, weave);
              return;
            }
          }
        }
      } else if (primaryTarget.kind === 'hero') {
        // Melee orb-walk: step smoothly ahead of target's escape path between auto-attacks!
        const movingAway = Math.abs(primaryTarget.vx) + Math.abs(primaryTarget.vz) >= 4;
        const ahead = movingAway
          ? pt(primaryTarget.x + primaryTarget.vx * 5, primaryTarget.z + primaryTarget.vz * 5)
          : towards(primaryTarget, bases[primaryTarget.team], 75);
        if (!near(u, ahead, 80)) {
          const tAhead = enemyTowerAt(host, u.team, ahead, 15);
          if (!tAhead || (cache.towerMinions.get(tAhead.id) ?? 0) > 0) {
            host.botMove(u, ahead);
            return;
          }
        }
      }
      return;
    }

    // Move into attack range (ranged bots stop cleanly at max home-side range; never pull monsters out of leash!)
    if (!inRange) {
      const targetTower = enemyTowerAt(host, u.team, primaryTarget, 60);
      const untankedTargetTower =
        targetTower && (cache.towerMinions.get(targetTower.id) ?? 0) === 0;
      if (untankedTargetTower && primaryTarget.kind !== 'tower') {
        const safeR = targetTower.range + targetTower.radius + 200;
        if (near(u, targetTower, safeR - 45)) {
          const hold = towards(targetTower, u, safeR + 60, true);
          const safeHold = insideGroveOrEdge(hold, 50, u.team) ? home : hold;
          commitMove(u, 3, safeHold, tick + 10);
          host.botMove(u, safeHold);
          return;
        }
        // Already safely outside the untanked tower: weave gently instead of bouncing into the tower ring!
        const weave = weaveStep(host, cache, u, targetTower);
        if (weave) host.botMove(u, weave);
        return;
      } else if (isRanged(u) && primaryTarget.kind === 'minion') {
        const safeStand = towards(primaryTarget, home, Math.round(u.effectiveRange * 0.88));
        moveSmart(host, u, wallBlocks(u, safeStand, u.team) ? primaryTarget : safeStand);
        return;
      } else if (isRanged(u) && primaryTarget.kind === 'monster') {
        moveSmart(host, u, monsterStandPoint(u, primaryTarget));
        return;
      } else {
        moveSmart(host, u, primaryTarget);
        return;
      }
    }
  }

  // 13. WAITING FOR LAST-HIT (pre-position cleanly + subtle human micro-spacing when enemies are nearby!)
  if (minionPlan.prepMinion) {
    const pm = minionPlan.prepMinion;
    const idealDist = isRanged(u) ? Math.round(u.effectiveRange * 0.85) : 145;
    const dPm = Math.sqrt(dist2(u, pm));
    if (dPm > idealDist + pm.radius + 75 || (isRanged(u) && dPm < idealDist - 130)) {
      const stand = towards(pm, home, idealDist);
      if (!enemyTowerAt(host, u.team, stand, 15)) {
        host.botMove(u, stand);
        return;
      }
    }
    if (focusHero && near(u, focusHero, 950)) {
      // Keep moving subtly like a real laner waiting for a CS instead of freezing motionless!
      const tether = weaveStep(host, cache, u, focusHero, {
        center: pm,
        radius: idealDist + pm.radius + 80,
      });
      // Stay inside the last-hit band so a strafe won't force a U-turn.
      if (
        tether &&
        near(pm, tether, idealDist + pm.radius + 60) &&
        (!isRanged(u) || !near(pm, tether, idealDist - 115))
      ) {
        host.botMove(u, tether);
      }
    }
    return;
  }

  // A detour can briefly break vision. Follow the existing route to the
  // last sighting until focus expires, without attacking or tracking through fog.
  const routeEnd = u.chase.at(-1);
  const id = u.aiFocusId;
  if (
    !focusHero &&
    routeEnd &&
    id >= 0 &&
    tick < u.aiFocusUntil &&
    host.lastSeenTick[u.team][id] < tick &&
    host.get(id)?.alive
  ) {
    const lastSeen = pt(host.lastSeenX[u.team][id], host.lastSeenZ[u.team][id]);
    if (near(routeEnd, lastSeen, 260) && !enemyTowerAt(host, u.team, lastSeen, 60)) {
      moveSmart(host, u, lastSeen);
      return;
    }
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
      isSupportRole(u.hero) && u.lane === 2 ? towards(baseEscort, pt(0, 0), 190) : baseEscort;
    if (!near(u, escortPt, 140)) moveSmart(host, u, escortPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.DEFEND) {
    const defPt = pt(u.aiGoalX, u.aiGoalZ);
    // Anchor the search to the defended point. Crossing its arrival radius
    // while closing on a threat must not send the defender back to the point.
    const nearThreat =
      cache.visibleEnemies[u.team].find((e) => e.alive && !e.stasis && near(defPt, e, 1600)) ??
      cache.teamMinions[1 - u.team].find((m) => m.alive && near(defPt, m, 1400));
    if (nearThreat && near(u, defPt, 1600)) {
      if (!near(u, nearThreat, u.effectiveRange + u.radius + nearThreat.radius))
        moveSmart(host, u, nearThreat);
    } else if (!near(u, defPt, 240)) moveSmart(host, u, defPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.OBJECTIVE) {
    const pitPt = pt(u.aiGoalX, u.aiGoalZ);
    if (!near(u, pitPt, 220) || wallBlocks(u, pitPt, u.team)) moveSmart(host, u, pitPt);
    return;
  }

  if (u.aiGoal === AI_GOAL.JUNGLE || u.aiGoal === AI_GOAL.ROAM) {
    // Combat has already been handled above. Hold the destination until
    // the next plan instead of starting a new route on arrival.
    const goal = pt(u.aiGoalX, u.aiGoalZ);
    const camp = u.aiGoal === AI_GOAL.JUNGLE;
    if (!near(u, goal, camp ? 200 : 320) || (camp && wallBlocks(u, goal, u.team)))
      moveSmart(host, u, goal);
    return;
  }

  if (u.aiGoal === AI_GOAL.SUPPORT) {
    // Support keeps parallel Bot-lane presence with strict inner/outer hysteresis (zero zone-edge ping-pong!)
    const zonePt = pt(u.aiGoalX, u.aiGoalZ);
    const returningToZone = u.aiCommitKind === 4 && tick < u.aiCommitUntil;
    if (!near(u, zonePt, 460) || (returningToZone && !near(u, zonePt, 240))) {
      if (!returningToZone) commitMove(u, 4, zonePt, tick + 16);
      moveSmart(host, u, zonePt);
      return;
    }
    if (returningToZone) u.aiCommitKind = 0;

    // Inside the parallel zone: actively maintain poke spacing or weave strictly INSIDE radius 330 (< 460!)
    if (focusHero && fight.stance !== 'defensive' && near(u, focusHero, 1080)) {
      const d = Math.sqrt(dist2(u, focusHero));
      if (d > 800) {
        const stepUp = towards(u, focusHero, 180);
        const t = enemyTowerAt(host, u.team, stepUp, 40);
        if (
          !insideGroveOrEdge(stepUp, 50, u.team) &&
          (!t || (cache.towerMinions.get(t.id) ?? 0) > 0) &&
          near(stepUp, zonePt, 330)
        ) {
          host.botMove(u, stepUp);
          return;
        }
      } else if (d < 460) {
        const stepBack = towards(focusHero, u, 640, true);
        if (!insideGroveOrEdge(stepBack, 50, u.team) && near(stepBack, zonePt, 330)) {
          host.botMove(u, stepBack);
          return;
        }
      } else {
        const weave = weaveStep(host, cache, u, focusHero, { center: zonePt, radius: 320 });
        if (weave) {
          host.botMove(u, weave);
          return;
        }
      }
    } else if (cache.teamMinions[1 - u.team].some((m) => near(u, m, 900))) {
      // Gently hover inside radius 260 (< 460!) alongside the wave instead of freezing or bouncing!
      const weave = weaveStep(host, cache, u, home, { center: zonePt, radius: 260 });
      if (weave) host.botMove(u, weave);
    }
    return;
  }

  const targetLane = u.aiLane >= 0 ? u.aiLane : u.lane;

  // NEVER march into ANY live untanked enemy turret (even locked turrets or off-lane turrets approached via jungle!) —
  // hold cleanly outside turret range in a role-spread crescent so bots never ping-pong at the turret edge!
  const nextEnemyTower =
    enemyTowerAt(host, u.team, u, 420) ??
    host.towers
      .filter((t) => t.alive && t.team !== u.team && t.lane === targetLane && !host.locked(t))
      .sort((a, b) => a.tier - b.tier)[0];
  if (
    nextEnemyTower &&
    !(nextEnemyTower.hp < 240 && hpPct > 0.6 && !host.locked(nextEnemyTower)) &&
    near(u, nextEnemyTower, nextEnemyTower.range + nextEnemyTower.radius + 420) &&
    (cache.towerMinions.get(nextEnemyTower.id) ?? 0) === 0
  ) {
    // Role-specific siege wait depth: always well outside section 5's +115 trigger (zero oscillation!)
    // Step back along the actual lane route (never diagonally into side-lane jungle cliffs toward home!)
    const kit = heroes[u.hero].kit;
    const depth =
      isTankRole(u.hero) ? 245 : kit === 'assassin' ? 255 : isSupportRole(u.hero) ? 305 : 325;
    const latSign =
      isTankRole(u.hero) || kit === 'mage'
        ? -1
        : kit === 'assassin' || kit === 'archer'
          ? 1
          : 0;
    const towerLane = nextEnemyTower.lane >= 0 && nextEnemyTower.lane < 3 ? nextEnemyTower.lane : targetLane;
    let bestWp = 1;
    let bestWpD2 = Infinity;
    for (let wi = 1; wi <= LANE_LAST; wi++) {
      const d2 = dist2(nextEnemyTower, routePoint(u.team, towerLane, wi));
      if (d2 < bestWpD2) {
        bestWpD2 = d2;
        bestWp = wi;
      }
    }
    const backAnchor = routePoint(u.team, towerLane, Math.max(0, bestWp - 1));
    const safeClear = nextEnemyTower.range + nextEnemyTower.radius + 150;
    let baseWait = towards(
      nextEnemyTower,
      backAnchor,
      nextEnemyTower.range + nextEnemyTower.radius + depth,
      true,
    );
    if (
      insideGroveOrEdge(baseWait, 55, u.team) ||
      wallBlocks(nextEnemyTower, baseWait, u.team) ||
      segmentHits(u, baseWait, nextEnemyTower, safeClear)
    ) {
      baseWait = towards(
        nextEnemyTower,
        u,
        nextEnemyTower.range + nextEnemyTower.radius + depth,
        true,
      );
      // Already outside the danger ring. Hold here if the fallback is in
      // a wall instead of chasing a moving homeward waypoint.
      if (insideGroveOrEdge(baseWait, 55, u.team)) baseWait = u;
    }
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
      if (
        !insideGroveOrEdge(side, 60, u.team) &&
        !wallBlocks(baseWait, side, u.team) &&
        !segmentHits(u, side, nextEnemyTower, safeClear)
      )
        waitPt = side;
    }
    // It's a staging position, so don't detour around a wall just to reach it.
    if (!near(u, waitPt, 190) && !wallBlocks(u, waitPt, u.team, WALL_CLEARANCE)) {
      moveSmart(host, u, waitPt);
      return;
    }
    // Waiting for next wave with gold to spend and no danger: take a clean reset recall!
    const waveApproaching = cache.teamMinions[u.team].some(
      (m) => m.lane === targetLane && near(m, nextEnemyTower, 2200),
    );
    if (
      !waveApproaching &&
      fight.enemiesNear === 0 &&
      tick - u.lastHit > 4 * HZ &&
      (u.gold >= 950 || hpPct < 0.55 || manaPct < 0.3)
    ) {
      host.botRecall(u);
      return;
    }
    return;
  }

  moveAlongLane(host, u, targetLane, false);
}
