import { HZ, STEP } from './commands';
import { heroes, rankLimit, unlockLevel, type HeroId } from './heroes';
import { bonuses, hasPassive, START_GOLD } from './items';
import { drakeLabel, monsters, type DrakeElement, type MonsterKind } from './jungle';
import { fountains, near, pt, type Point } from './map';

// Exact League of Legends Summoner's Rift timings & constants
export const RECALL = 8 * HZ; // 8.0s Recall channel
export const MASAMUNE_R2_RANGE = 750;
export const BOLTON_Q_MIN_RANGE = 735;
export const BOLTON_Q_MAX_RANGE = 1450;
export const BOLTON_Q_CHARGE_TICKS = Math.round(1.5 * HZ); // 1.5s full charge
export const BOLTON_Q_HOLD_TICKS = 3 * HZ; // 3.0s max hold before refund cancel
export const FIRST_WAVE_TICK = 30 * HZ; // 0:30 first wave spawn (modern LoL Summoner's Rift)
export const WAVE_EARLY = 30 * HZ; // 30s wave interval (0:30 - 14:00)
export const WAVE_MID = 25 * HZ; // 25s wave interval (14:00 - 30:00)
export const WAVE_LATE = 20 * HZ; // 20s wave interval (30:00+)
export const PLATING_END_TICK = 14 * 60 * HZ; // 14:00 Turret Plating falls
export const INHIB_RESPAWN = 5 * 60 * HZ; // 5:00 Inhibitor respawn
export const NEXUS_TURRET_RESPAWN = 3 * 60 * HZ; // 3:00 Nexus Turret respawn
export const AS_CAP = 2.5; // Classic League of Legends Attack Speed cap

// Default lanes by team seat (Top: 0, Mid: 1, Bot: 2, Jungle: 3): classic LoL 1 Top, 1 Jungle, 1 Mid, 2 Bot
export const lanesBySeat = [2, 0, 2, 3, 1];

// Exact League of Legends vision radii (in LoL units)
export const vision = (u: Unit) =>
  u.kind === 'minion' ? 1200 : u.kind === 'inhibitor' || u.kind === 'core' ? 1100 : 1350;

// Exact League of Legends XP table: Level 1->2 = 280, +100 per level up to 17->18 = 1880 (18,360 total)
export const xpToNext = (lvl: number) => 180 + lvl * 100;

// Exact League of Legends non-linear stat growth curve:
// base + growth * (n - 1) * (0.7025 + 0.0175 * (n - 1))
export function statAtLevel(base: number, growth: number, level: number) {
  const n = level - 1;
  return base + growth * n * (0.7025 + 0.0175 * n);
}

// Exact League of Legends Movement Speed soft caps (415 at 80%, 490 at 50%, floor 110)
export function effectiveMoveSpeed(raw: number) {
  if (raw < 110) return 110;
  if (raw <= 415) return raw;
  if (raw <= 490) return 415 + (raw - 415) * 0.8;
  return 475 + (raw - 490) * 0.5;
}

// Exact League of Legends Base Respawn Wait (BRW) + Time Increase Factor (TIF)
export function respawnTicks(level: number, tick: number) {
  const brw = level <= 6 ? level * 2 + 4 : level === 7 ? 21 : level * 2.5 + 7.5;
  const minutes = tick / (60 * HZ);
  let tif = 0;
  if (minutes >= 15) {
    const halfMins = Math.floor((minutes - 15) * 2);
    if (minutes < 30) tif = halfMins * 0.00425;
    else if (minutes < 45) tif = 0.1275 + Math.floor((minutes - 30) * 2) * 0.003;
    else tif = Math.min(0.5, 0.2175 + Math.floor((minutes - 45) * 2) * 0.0145);
  }
  return Math.round(brw * (1 + tif) * HZ);
}

// Exact League of Legends lane minion base stats & 90-second upgrade scaling
export const troops = {
  melee: {
    name: 'Melee Minion',
    hp: 477,
    hpUp: 21,
    ad: 12,
    adUp: 1,
    armor: 0,
    mr: 0,
    range: 110,
    as: 1.25,
    windupPct: 0.3,
    projectile: 0,
    radius: 48,
    gold: 21,
    goldUp: 0,
    xp: 59,
    turretPct: 0.45, // Survives 2 turret shots + 1 AA (exact LoL!)
  },
  caster: {
    name: 'Caster Minion',
    hp: 296,
    hpUp: 14,
    ad: 24,
    adUp: 2,
    armor: 0,
    mr: 0,
    range: 550,
    as: 0.667,
    windupPct: 0.3,
    projectile: 650,
    radius: 48,
    gold: 14,
    goldUp: 0,
    xp: 29,
    turretPct: 0.7, // Survives 1 turret shot + 2 AAs (exact LoL!)
  },
  siege: {
    name: 'Siege Minion',
    hp: 912,
    hpUp: 50,
    ad: 41,
    adUp: 2,
    armor: 0,
    mr: 0,
    range: 300,
    as: 1.0,
    windupPct: 0.3,
    projectile: 1200,
    radius: 65,
    gold: 60,
    goldUp: 3, // +3g every 90s capped at 90g
    xp: 92,
    turretPct: 0.14, // Survives 7-8 turret shots (exact LoL!)
  },
  super: {
    name: 'Super Minion',
    hp: 1600,
    hpUp: 100,
    ad: 230,
    adUp: 5,
    armor: 100,
    mr: -30, // Exact LoL: high Armor, negative Magic Resist!
    range: 170,
    as: 0.85,
    windupPct: 0.3,
    projectile: 0,
    radius: 65,
    gold: 60,
    goldUp: 3,
    xp: 97,
    turretPct: 0.05,
  },
  herald: {
    name: 'Rift Herald',
    hp: 3800,
    hpUp: 120,
    ad: 120,
    adUp: 8,
    armor: 60,
    mr: 50,
    range: 200,
    as: 0.55,
    windupPct: 0.3,
    projectile: 0,
    radius: 90,
    gold: 25,
    goldUp: 0,
    xp: 0,
    turretPct: 0.06,
  },
};

export type Troop = keyof typeof troops;
export type Kind = 'hero' | 'tower' | 'inhibitor' | 'core' | 'minion' | 'monster';

export interface Cast {
  index: number;
  a: Point;
  b: Point;
  targetId: number;
  castMs: number;
  echo?: boolean;
  recast?: boolean;
  range?: number;
}

const noStats = bonuses([]);

export class Unit {
  x = 0;
  z = 0;
  dx = 0;
  dz = 0;
  vx = 0; // Actual per-tick displacement (LoL units/tick) for deterministic skillshot leading
  vz = 0;
  hp = 1;
  max = 1;
  mana = 0;
  maxMana = 0;
  // Sub-integer fractional accumulators (in tenths) for exact LoL HP5, MP5, and passive gold
  hpRegenFrac = 0;
  manaRegenFrac = 0;
  goldTenths = START_GOLD * 10;
  earned = 0;

  shield = 0;
  guard = 0; // shield expiry ticks
  overShield = 0; // Bloodthirster overshield

  // Crowd control & debuffs (all in ticks)
  readonly slowTimers = new Map<number, number>(); // percentage to remaining ticks
  slowPct = 0; // 0..99
  root = 0;
  silence = 0;
  stun = 0;
  charm = 0;
  charmFrom = -1;
  stasis = 0;
  grievous = 0;
  frost = 0; // Ashe Frost Shot mark ticks
  armorShred = 0; // Garen E 25% / Olaf Q 20% shred ticks
  armorShredPct = 0;
  cleaverStacks = 0;
  cleaverUntil = 0;
  mrShred = 0; // Malignance -10 MR ticks
  brittle = 0; // Ornn Brittle debuff ticks
  brittleFrom = -1;
  unstoppable = 0; // CC immunity ticks (Ornn W, Olaf R)
  chronoUntil = 0; // Zilean R Chronoshift buff expiry tick
  chronoFrom = -1;
  chronoRank = 0;
  chronoReviveAt = 0; // Tick when Chronoshift 2.0s stasis revive completes
  chronoReviveHp = 0;

  // Buffs & temporary stats
  msBuff = 0;
  msBuffPct = 0; // e.g., 35 for +35%
  msBuffFlat = 0;
  msBuffFlatUntil = 0;
  asBuff = 0;
  asBuffPct = 0;
  drUntil = 0; // Garen W 30% damage reduction
  tenacityBuff = 0;
  tenacityBuffPct = 0;
  apBuffUntil = 0; // Staff of Flowing Water +45 AP
  ardentUntil = 0; // Ardent Censer +25% AS & +20 magic on-hit
  potionTicks = 0;
  doransShieldTicks = 0;

  // Champion progression & stats
  level = 1;
  xp = 0;
  items: number[] = [];
  itemCds: number[] = [0, 0, 0, 0, 0, 0];
  stats = noStats;
  baseAd = 0;
  bonusAd = 0;
  power = 0; // Total AD
  ap = 0;
  armor = 0;
  ward = 0; // Magic Resist
  baseArmor = 0;
  baseMr = 0;
  hp5 = 0;
  mp5 = 0;
  as = 0.625; // Current Attacks per Second
  bonusAsPct = 0; // Total bonus AS % (from growth + items + buffs)
  intervalMs = 1600;
  windupMs = 300;
  critChance = 0; // 0..100
  critDmg = 1.75;
  critPrd = 0; // Deterministic PRD crit accumulator (0..999)
  tenacity = 0; // 0..100
  ranks = [0, 0, 0, 0];

  // Scoreboard & bounties
  kills = 0;
  deaths = 0;
  assists = 0;
  spree = 0; // Consecutive kills without dying
  deathStreak = 0; // Consecutive deaths without getting a kill
  cs = 0;

  // Movement & combat orders
  path: Point[] = [];
  chase: Point[] = [];
  walk = pt(0, 0);
  attackMove = false;
  hold = false;
  target = -1;
  aggro = -1;
  angryUntil = 0;
  focus = -1;
  chain = 0; // Turret consecutive champion hit counter (0..3 -> up to +120% damage)
  attackMs = 0; // Remaining ms before next attack can start
  attackAt = -100;
  releaseAt = -100;
  recoverAt = -100;
  winding = -1;
  uncancellable = false;
  casting?: Cast;
  queued?: Point & { index: number };
  lastHit = -1000;
  lastHeroHit = -1000; // For Garen Perseverance 8s out-of-champion/turret-combat check
  recall = 0;
  recallDuration = RECALL;
  respawn = 0;
  cooldowns = [0, 0, 0, 0];

  // Champion-specific mechanics state
  // Fee (Ashe): Focus stacks (0..4), Ranger's Focus active ticks, Hawkshot charges
  focusStacks = 0;
  focusTimer = 0;
  qActive = 0;
  eCharges = 0;
  eRecharge = 0;
  // Lancelot (Garen): Q empower ticks, W Courage CS stacks (0..120), E Judgment spin state
  qEmpower = 0;
  courageStacks = 0;
  eSpinTicks = 0;
  eSpinCount = 0;
  eSpinHits: Record<number, number> = {};
  // Azura (Seraphine): Echo spell counter (0..2), Harmony Notes (0..20), delayed W heal
  echoCount = 0;
  notes = 0;
  notesUntil = 0;
  wHealTimer = 0;
  wHealPct = 0;
  // Masamune (Akali): Passive empowered AA, Shroud invisibility, E mark, R2 recast window
  passiveReady = 0; // ticks remaining for Swinging Kama
  invis = false;
  revealUntil = 0;
  brushRevealUntil = 0; // 4.5s LoL combat reveal when attacking from Summoner's Rift brush
  shroudUntil = 0;
  markTarget = -1;
  markUntil = 0;
  r2ReadyAt = 0;
  r2Until = 0;
  // Efrigid (Lissandra): active Glacial Path claw ID
  clawId = -1;
  // Leif (Ornn): Living Forge out-of-base state, W Bellows Breath march, active R1 magma ram
  canForge = false;
  wBreathTicks = 0;
  wBreathDx = 0;
  wBreathDz = 0;
  ramId = -1;
  ramRedirected = false;
  // Yan (Zilean): Time in a Bottle stored XP (in tenths) & transfer cooldown
  bottleXp = 0;
  bottleCd = 0;
  // Hogan (Olaf): Undertow throw tick (for 2.5s pickup refund) & Ragnarok active state
  qThrowTick = -1000;
  ragTicks = 0;
  ragRank = 0;
  // Bolton (Xerath): Mana Surge passive CD, Q Arcanopulse charge start tick, R Rite of the Arcane stance
  manaSurgeCd = 0;
  qChargeAt = -1;
  rBarrageShots = 0;
  rBarrageUntil = 0;
  rBarrageNext = 0;
  rBarrageHits = 0;
  rBarrageFired = 0;

  // Item passives state
  krakenHits = 0;
  spellbladeUntil = 0;
  spellbladeCd = 0;
  revvedCd = 0;
  deadmansStacks = 0; // 0..100
  supportCharges = 0;
  supportChargeTimer = 0;
  supportGold = 0;
  supportTier = 0;

  // Jungle, Smite & Epic Objective Buffs (all deterministic & hashed in Game.checksum())
  smiteCharges = 1;
  smiteRecharge = 0;
  smiteCd = 0;
  jungleCamps = 0; // Large monsters slain (upgrades Smite 600 -> 900 -> 1200)
  blueBuff = 0; // Crest of Insight ticks remaining
  redBuff = 0; // Crest of Cinders ticks remaining
  baronBuff = 0; // Hand of Baron ticks remaining
  elderBuff = 0; // Aspect of the Dragon ticks remaining
  redBurn = 0;
  redBurnFrom = -1;
  redBurnDmg = 0;
  elderBurn = 0;
  elderBurnFrom = -1;
  teamInfernal = 0;
  teamMountain = 0;
  teamOcean = 0;
  teamCloud = 0;
  teamSoul = false;

  // Neutral monster & Rift Herald state
  campId = -1;
  monsterKind: MonsterKind | '' = '';
  monsterElement: DrakeElement | '' = '';
  homeX = 0;
  homeZ = 0;
  patience = 100;
  resetting = false;
  leash = 650;
  heraldCharged = false;

  // Structure-specific state (Outer turret plates, Bulwark, Inhib/Nexus respawn)
  plates = 0; // 0..5 on Outer turrets before 14:00
  bulwarkUntil = 0;
  bulwarkStacks = 0;
  respawnStructure = 0;

  // Metadata
  bot = true;
  name = '';
  hero: HeroId = 'fee';
  wp = 1;
  tier = 0; // 1=Outer, 2=Inner, 3=Inhibitor Turret, 4=Nexus Turret
  troop: Troop = 'melee';
  troopGold = 21;
  troopXp = 59;
  retreat = false;
  // Deterministic bot AI state (all hashed in Game.checksum())
  aiGoal = 0; // 0=lane, 1=defend, 2=group/siege, 3=roam, 4=support
  aiLane = -1;
  aiGoalX = 0;
  aiGoalZ = 0;
  aiPathTick = 0;
  aiHawkTick = 0;
  aiHysteresis = -1000;
  aiStance = 2; // 0=retreat, 1=defensive, 2=trade, 3=allin
  aiStanceTick = -1000;
  aiFocusId = -1;
  aiFocusUntil = -1000;
  aiCommitKind = 0; // 0=none, 1=dodge, 2=space, 3=turretBack, 4=strafe
  aiCommitX = 0;
  aiCommitZ = 0;
  aiCommitUntil = -1000;
  aiTurnUntil = -1000;
  aiStrafeDir = 1;
  aiStrafeUntil = -1000;
  damageLog: number[] = Array(10).fill(-1000);
  aidLog: number[] = Array(10).fill(-1000);

  constructor(
    public id: number,
    public team: number,
    public kind: Kind,
    public lane: number,
    p: Point,
    hp: number,
    power: number,
    public range: number,
    public speed: number, // Move speed in LoL units/sec (e.g., 325)
    public interval: number, // Legacy ticks alias; simulation uses intervalMs
    public radius: number,
  ) {
    this.x = p.x;
    this.z = p.z;
    this.max = this.hp = hp;
    this.power = this.baseAd = power;
    this.intervalMs = Math.max(100, Math.round(interval * STEP));
    this.windupMs = Math.max(50, Math.round(this.intervalMs * 0.25));
    this.dx = team ? -1 : 1;
    this.dz = -this.dx;
  }

  get gold() {
    return Math.floor(this.goldTenths / 10);
  }
  set gold(v: number) {
    this.goldTenths = Math.max(0, Math.round(v * 10));
  }
  get structure() {
    return this.kind === 'core' || this.kind === 'tower' || this.kind === 'inhibitor';
  }
  get siege() {
    return this.troop === 'siege' || this.troop === 'super' || this.troop === 'herald';
  }
  get alive() {
    return this.hp > 0;
  }
  get totalShield() {
    return this.shield + this.overShield;
  }
  get slow() {
    return this.slowTimers.get(this.slowPct) ?? 0;
  }
  addSlow(pct: number, ticks: number) {
    this.slowTimers.set(pct, Math.max(ticks, this.slowTimers.get(pct) ?? 0));
    this.slowPct = Math.max(this.slowPct, pct);
  }
  tickSlows() {
    if (!this.slowTimers.size) return;
    // Weaker slows keep counting down even while a stronger one sets movement speed.
    this.slowPct = 0;
    for (const [pct, ticks] of this.slowTimers) {
      if (ticks <= 1) this.slowTimers.delete(pct);
      else {
        this.slowTimers.set(pct, ticks - 1);
        this.slowPct = Math.max(this.slowPct, pct);
      }
    }
  }
  clearSlows() {
    this.slowTimers.clear();
    this.slowPct = 0;
  }
  // Exact League of Legends separate Pathing Radius (unit collision) vs Gameplay Radius (hitboxes/ranges):
  // Standard champion = 35 (vs 65 gameplay), Melee/Caster = 26 (vs 48), Siege/Super = 36 (vs 65), Structures = full.
  get pathRadius() {
    if (this.structure) return this.radius;
    if (this.kind === 'monster' && this.monsterKind) return monsters[this.monsterKind].pathRadius;
    if (this.kind === 'hero') return 35;
    return this.siege ? 36 : 26;
  }
  // Exact League of Legends Ghosting (ignore unit-to-unit collision while still colliding with terrain & structures):
  // Garen E Judgment while spinning & Phantom Dancer Spectral Waltz.
  get ghosted() {
    return this.kind === 'hero' && (this.eSpinTicks > 0 || hasPassive(this.items, 'phantomDancer'));
  }
  get effectiveRange() {
    if (this.kind !== 'hero') return this.range;
    let r = this.range;
    if (this.hero === 'connie') r += 7 * (this.level - 1);
    if (this.hero === 'lancelot' && this.qEmpower > 0) r += 50;
    if (this.hero === 'masamune' && this.passiveReady > 0) r += 125;
    if (this.hero === 'azura' && this.notes > 0 && this.notesUntil > 0) r += this.notes * 25;
    return r;
  }
  get berserkerRatio() {
    if (this.kind !== 'hero' || this.hero !== 'hogan') return 0;
    return Math.min(1, Math.max(0, (this.max - this.hp) / Math.max(1, this.max * 0.7)));
  }
  get lifesteal() {
    const base = this.stats.lifesteal;
    if (this.kind !== 'hero' || this.hero !== 'hogan') return base;
    const maxLs = 8 + ((this.level - 1) * 17) / 17;
    return base + maxLs * this.berserkerRatio;
  }
  get bonusArmor() {
    return Math.max(0, this.armor - Math.round(this.baseArmor));
  }
  get bonusMr() {
    return Math.max(0, this.ward - Math.round(this.baseMr));
  }
  boltonQRange(tick: number) {
    if (this.qChargeAt < 0) return BOLTON_Q_MAX_RANGE;
    const frac = Math.min(1, Math.max(0, (tick - this.qChargeAt) / BOLTON_Q_CHARGE_TICKS));
    return Math.round(BOLTON_Q_MIN_RANGE + (BOLTON_Q_MAX_RANGE - BOLTON_Q_MIN_RANGE) * frac);
  }
  get moveSpeed() {
    if (this.structure) return 0;
    let flat = this.speed;
    let pct = 0;
    if (this.kind === 'hero') {
      flat += this.stats.ms;
      pct += this.stats.msPct / 100;
      if (this.teamCloud > 0) pct += this.teamCloud * 0.05;
      if (this.msBuff > 0) pct += this.msBuffPct / 100;
      if (this.msBuffFlatUntil > 0) flat += this.msBuffFlat;
      if (this.deadmansStacks > 0 && hasPassive(this.items, 'deadmans'))
        flat += Math.round((this.deadmansStacks / 100) * 20);
    }
    const selfSlow = this.hero === 'bolton' && this.qChargeAt >= 0 ? 35 : 0;
    const slowMult = 1 - Math.max(this.slowPct, selfSlow) / 100;
    const raw = flat * (1 + pct) * slowMult;
    return effectiveMoveSpeed(raw);
  }
  get distancePerTick() {
    return Math.round(this.moveSpeed / HZ);
  }
  get inBase() {
    return this.team < 2 && near(this, fountains[this.team], 720);
  }
  get inFountain() {
    return this.team < 2 && near(this, fountains[this.team], 650);
  }
  targeting(v: Unit) {
    return (
      this.alive &&
      v.alive &&
      this.team !== v.team &&
      (this.winding === -1 ? this.target : this.winding) === v.id
    );
  }
  get canShop() {
    return !this.alive || this.inBase || (this.hero === 'leif' && this.canForge);
  }
  beginRecall() {
    this.stop();
    this.recallDuration = this.baronBuff > 0 ? RECALL / 2 : RECALL;
    this.recall = this.recallDuration;
  }
  get idLabel() {
    return this.kind === 'hero'
      ? this.name
      : this.kind === 'tower'
        ? this.tier === 4
          ? 'Nexus Turret'
          : this.tier === 3
            ? 'Inhibitor Turret'
            : this.tier === 2
              ? 'Inner Turret'
              : 'Outer Turret'
        : this.kind === 'inhibitor'
          ? 'Inhibitor'
          : this.kind === 'core'
            ? 'Nexus'
            : this.kind === 'monster' && this.monsterKind
              ? this.monsterKind === 'drake' && this.monsterElement
                ? drakeLabel(this.monsterElement)
                : monsters[this.monsterKind].name
              : troops[this.troop].name;
  }
  get windup() {
    return Math.max(1, Math.round(this.windupMs / STEP));
  }
  get projectile() {
    if (this.kind === 'tower') return 1200;
    if (this.kind === 'minion') return troops[this.troop].projectile;
    if (this.kind === 'monster' && this.monsterKind) return monsters[this.monsterKind].projectile;
    if (this.kind === 'hero') return heroes[this.hero].projectile;
    return 0;
  }
  get points() {
    return this.level - this.ranks.reduce((a, b) => a + b, 0);
  }
  get resourceMax() {
    if (this.kind !== 'hero') return 0;
    const h = heroes[this.hero];
    if (h.resource === 'energy') return h.mana + (this.shroudUntil > 0 ? 100 : 0);
    return this.maxMana;
  }
  canLearn(i: number) {
    return (
      this.points > 0 && this.ranks[i] < rankLimit(i) && this.level >= unlockLevel(i, this.ranks[i])
    );
  }
  skillCost(i: number) {
    const s = heroes[this.hero].skills[i];
    const r = Math.max(0, Math.min(s.cost.length - 1, Math.max(1, this.ranks[i]) - 1));
    return s.cost[r];
  }
  isRecastReady(i: number, tick: number) {
    if (this.hero === 'masamune' && i === 2 && this.markUntil > tick && this.markTarget >= 0)
      return true;
    if (this.hero === 'masamune' && i === 3 && this.r2Until > tick && tick >= this.r2ReadyAt)
      return true;
    if (this.hero === 'efrigid' && i === 2 && this.clawId >= 0) return true;
    if (this.hero === 'lancelot' && i === 2 && this.eSpinTicks > 0 && this.eSpinTicks <= 2 * HZ)
      return true;
    if (this.hero === 'leif' && i === 3 && this.ramId >= 0 && !this.ramRedirected) return true;
    if (this.hero === 'bolton' && i === 0 && this.qChargeAt >= 0) return true;
    if (
      this.hero === 'bolton' &&
      i === 3 &&
      this.rBarrageShots > 0 &&
      this.rBarrageUntil > tick &&
      tick >= this.rBarrageNext
    )
      return true;
    return false;
  }
  aimShape(i: number, tick: number) {
    if (!this.isRecastReady(i, tick)) return heroes[this.hero].skills[i].shape;
    if (this.hero === 'masamune' && i === 3) return 'dash';
    if (this.hero === 'leif' && i === 3) return 'line';
    if (this.hero === 'bolton' && i === 0) return 'line';
    if (this.hero === 'bolton' && i === 3) return 'circle';
    // The other E recasts already have a destination or cancel an active skill.
    return 'self';
  }
  canCast(i: number, tick = 0) {
    if (!this.alive || this.stasis > 0) return false;
    // Olaf Ragnarok (Hogan R) can be activated while crowd-controlled to cleanse all disables!
    const ccImmuneCast = this.hero === 'hogan' && i === 3;
    if (!ccImmuneCast && (this.stun > 0 || this.charm > 0 || this.silence > 0)) return false;
    if (this.wBreathTicks > 0) return false;
    if (this.rBarrageShots > 0 && this.rBarrageUntil > tick && !(this.hero === 'bolton' && i === 3))
      return false;
    if (this.qChargeAt >= 0 && !(this.hero === 'bolton' && i === 0)) return false;
    if (this.isRecastReady(i, tick)) return true;
    if (this.hero === 'bolton' && i === 3 && this.rBarrageShots > 0 && this.rBarrageUntil > tick)
      return false;
    if (this.ranks[i] === 0 && !this.canLearn(i)) return false;
    const h = heroes[this.hero];
    const s = h.skills[i];
    if (s.maxCharges && this.ranks[i] > 0 && this.eCharges <= 0) return false;
    if (this.cooldowns[i] > 0) return false;
    if (this.hero === 'fee' && i === 0 && this.focusStacks < 4) return false;
    if (this.hero === 'yan' && i === 1 && this.cooldowns[0] <= 0 && this.cooldowns[2] <= 0)
      return false;
    if (h.resource !== 'none' && this.mana < this.skillCost(i)) return false;
    return true;
  }
  get abilityHaste() {
    return this.stats.haste + (this.blueBuff > 0 ? 10 : 0);
  }
  cooldown(i: number) {
    const s = heroes[this.hero].skills[i];
    const r = Math.max(0, Math.min(s.cooldown.length - 1, Math.max(1, this.ranks[i]) - 1));
    const baseSec = s.cooldown[r];
    if (baseSec <= 0) return 0;
    const haste = this.abilityHaste + (i === 3 ? this.stats.ultHaste : 0);
    return Math.max(1, Math.round((baseSec * HZ * 100) / (100 + haste)));
  }
  rechargeTicks(i: number) {
    const s = heroes[this.hero].skills[i];
    if (!s.recharge) return 0;
    const r = Math.max(0, Math.min(s.recharge.length - 1, Math.max(1, this.ranks[i]) - 1));
    return Math.max(1, Math.round((s.recharge[r] * HZ * 100) / (100 + this.abilityHaste)));
  }
  rebuild() {
    if (this.kind !== 'hero') return;
    const h = heroes[this.hero];
    const stats = (this.stats = bonuses(this.items, this.supportTier));

    // Ornn Living Forge passive: +10% bonus HP, Armor & MR (+4% per Masterwork level 13-17 up to +30%)
    const forgeMult =
      this.hero === 'leif' ? 1.1 + Math.max(0, Math.min(5, this.level - 12)) * 0.04 : 1;
    const masterwork = this.hero === 'leif' && this.level >= 13 && this.items.length > 0 ? 1 : 0;

    const bonusHp = Math.round((stats.hp + masterwork * 300) * forgeMult);
    const maxHp = Math.round(statAtLevel(h.hp, h.hpGrowth, this.level) + bonusHp);
    if (this.alive) this.hp = Math.max(1, Math.min(maxHp, this.hp + maxHp - this.max));
    this.max = maxHp;

    if (h.resource === 'mana') {
      const maxMana = Math.round(statAtLevel(h.mana, h.manaGrowth, this.level) + stats.mana);
      if (this.alive)
        this.mana = Math.max(0, Math.min(maxMana, this.mana + maxMana - this.maxMana));
      this.maxMana = maxMana;
    } else if (h.resource === 'energy') {
      this.maxMana = h.mana;
      this.mana = Math.min(this.resourceMax, this.mana);
    } else {
      this.maxMana = 0;
      this.mana = 0;
    }

    const baseHp5 = statAtLevel(h.hp5, h.hp5Growth, this.level);
    this.hp5 = baseHp5 * (1 + stats.hp5Pct / 100) + stats.hp5;
    const baseMp5 = statAtLevel(h.mp5, h.mp5Growth, this.level);
    this.mp5 = h.resource === 'mana' ? baseMp5 * (1 + stats.mp5Pct / 100) : baseMp5;

    this.baseAd = Math.round(statAtLevel(h.ad, h.adGrowth, this.level));
    const baronAd = this.baronBuff > 0 ? 28 + Math.min(20, this.level) : 0;
    const rawBonusAd = stats.ad + baronAd;
    const ragFlat = this.hero === 'hogan' && this.ragTicks > 0 ? [10, 20, 30][Math.max(0, this.ragRank - 1)] : 0;
    const ragPct = this.hero === 'hogan' && this.ragTicks > 0 ? Math.round((this.baseAd + rawBonusAd) * 0.3) : 0;
    this.bonusAd = rawBonusAd + ragFlat + ragPct;
    const infernalMult = 1 + this.teamInfernal * 0.05 + (this.teamSoul ? 0.08 : 0);
    this.power = Math.round((this.baseAd + this.bonusAd) * infernalMult);

    const baronAp = this.baronBuff > 0 ? 40 + Math.min(40, this.level * 2) : 0;
    const rawAp = (stats.ap + baronAp + (this.apBuffUntil > 0 ? 45 : 0)) * infernalMult;
    this.ap = hasPassive(this.items, 'deathcap') ? Math.round(rawAp * 1.3) : Math.round(rawAp);

    this.baseArmor = statAtLevel(h.armor, h.armorGrowth, this.level);
    this.baseMr = statAtLevel(h.mr, h.mrGrowth, this.level);
    const courage = this.hero === 'lancelot' ? Math.min(30, this.courageStacks * 0.25) : 0;
    const ragResist =
      this.hero === 'hogan' && this.ranks[3] > 0 ? [10, 20, 30][this.ranks[3] - 1] : 0;
    let bonusArmor = (stats.armor + courage + ragResist + masterwork * 25) * forgeMult;
    let bonusMr = (stats.mr + courage + ragResist + masterwork * 25) * forgeMult;
    if (this.hero === 'lancelot' && this.courageStacks >= 120) {
      bonusArmor = bonusArmor * 1.1;
      bonusMr = bonusMr * 1.1;
    }
    const mountainMult = 1 + this.teamMountain * 0.06 + (this.teamSoul ? 0.08 : 0);
    this.armor = Math.round((this.baseArmor + bonusArmor) * mountainMult);
    this.ward = Math.round((this.baseMr + bonusMr) * mountainMult);

    this.speed = h.ms;
    this.critChance = Math.min(100, stats.crit);
    this.critDmg = 1.75 + stats.critDmg / 100;

    // Multiplicative tenacity stacking (exact LoL!)
    let ten = 1 - stats.tenacity / 100;
    if (this.tenacityBuff > 0) ten *= 1 - this.tenacityBuffPct / 100;
    this.tenacity = Math.round((1 - ten) * 100);

    // Exact League of Legends Attack Speed & Attack Windup formulas:
    // totalAS = min(2.5, baseAS + (bonusAS% / 100) * asRatio)
    // cWindup = bWindup + (attackTime * windupPct - bWindup) * windupMod
    const levelAsPct = statAtLevel(0, h.asGrowth, this.level);
    const berserkerAs =
      this.hero === 'hogan' ? (50 + ((this.level - 1) * 50) / 17) * this.berserkerRatio : 0;
    const buffAsPct =
      (this.asBuff > 0 ? this.asBuffPct : 0) + (this.ardentUntil > 0 ? 25 : 0) + berserkerAs;
    this.bonusAsPct = levelAsPct + stats.as + buffAsPct;
    this.as = Math.min(AS_CAP, h.baseAS + (this.bonusAsPct / 100) * h.asRatio);
    this.intervalMs = Math.round(1000 / this.as);
    const baseWindupMs = (1000 / h.baseAS) * h.windupPct;
    this.windupMs = Math.max(
      50,
      Math.round(baseWindupMs + (this.intervalMs * h.windupPct - baseWindupMs) * h.windupMod),
    );
    this.interval = Math.max(1, Math.round(this.intervalMs / STEP));
  }

  // Compute expected basic attack damage for HUD last-hit bar & AI last-hit evaluation
  basicDamage(v: Unit) {
    if (this.kind === 'tower') {
      if (v.kind === 'minion') return Math.round(v.max * troops[v.troop].turretPct);
      return Math.round(
        this.power * (v.kind === 'hero' && this.focus === v.id ? 1 + this.chain * 0.4 : 1),
      );
    }
    if (this.kind === 'minion' || this.kind === 'monster') return this.power;
    if (v.structure) {
      // Exact LoL structure basic attack: Base AD + max(Bonus AD, 60% AP)
      return Math.round(this.baseAd + Math.max(this.bonusAd, this.ap * 0.6));
    }
    let dmg = this.power;
    if (
      v.kind === 'minion' &&
      (hasPassive(this.items, 'doransRing') || hasPassive(this.items, 'doransShield'))
    )
      dmg += 5;
    if (this.hero === 'fee' && v.frost > 0) {
      const bonus = 0.2 + (this.critChance / 100) * (this.critDmg - 1);
      dmg = Math.round(dmg * (1 + bonus));
    }
    if (this.hero === 'fee' && this.qActive > 0) {
      const r = Math.max(0, this.ranks[0] - 1);
      dmg = Math.round(dmg * (1.05 + r * 0.05));
    }
    return dmg;
  }

  cancelAttack() {
    if (this.winding === -1 || this.uncancellable) return;
    this.winding = -1;
    this.recoverAt = -1;
  }
  stop() {
    this.cancelAttack();
    this.queued = undefined;
    this.target = -1;
    this.attackMove = this.hold = false;
    this.path = [];
    this.chase = [];
    this.walk = pt(0, 0);
    this.recall = 0;
  }
}
