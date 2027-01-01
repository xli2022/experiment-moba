export type HeroId = keyof typeof heroes;
export type Shape = 'line' | 'cone' | 'circle' | 'dash' | 'self' | 'target';
export type Resource = 'mana' | 'energy' | 'none';
export type DamageType = 'physical' | 'magic' | 'true' | 'none';

export interface Skill {
  name: string;
  info: string;
  castMs: number; // Exact LoL cast windup time in milliseconds (0 = instant)
  projectile?: number; // Exact LoL missile speed in units/sec
  cooldown: number[]; // Per rank in seconds
  cost: number[]; // Per rank (Mana or Energy; 0 if free)
  range: number; // Exact LoL units (0 = self-centered)
  radius: number; // Hitbox/AoE radius in LoL units
  shape: Shape;
  dmgType: DamageType;
  base?: number[]; // Per-rank base damage/shield/heal
  adRatio?: number | number[]; // Total AD ratio, constant or per rank
  levelBonus?: number; // Additional base damage at level 18
  bonusAdRatio?: number | number[]; // Bonus AD ratio, constant or per rank
  apRatio?: number; // AP ratio
  bonusHpRatio?: number; // Bonus HP ratio
  armorMrRatio?: number; // Bonus Armor + Bonus MR ratio (e.g., Ornn E)
  recharge?: number[]; // Charge recharge time per rank (e.g., Ashe E)
  maxCharges?: number;
  selfCastable?: boolean; // e.g., Lissandra R, Zilean E/R can target self
  allyCastable?: boolean; // e.g., Zilean E can target ally, self, or enemy
  allyOnly?: boolean; // e.g., Zilean R targets self or allied champion
  turretTargetable?: boolean; // e.g., Tristana E can target enemy turrets
  movableCast?: boolean; // e.g., Seraphine W can move during 0.25s cast
}

export interface Kit {
  kit: 'archer' | 'knight' | 'support' | 'assassin' | 'mage';
  icon: 'bow' | 'shield' | 'wing' | 'swords' | 'gem';
  role: string;
  defaultLane: 0 | 1 | 2 | 3;
  resource: Resource;
  // Level 1 base stats & League of Legends per-level growth constants
  hp: number;
  hpGrowth: number;
  hp5: number;
  hp5Growth: number;
  mana: number;
  manaGrowth: number;
  mp5: number;
  mp5Growth: number;
  ad: number;
  adGrowth: number;
  armor: number;
  armorGrowth: number;
  mr: number;
  mrGrowth: number;
  // Attack & animation timing constants (exact LoL formulas)
  baseAS: number;
  asRatio: number;
  asGrowth: number; // % per level
  windupPct: number; // Basic attack windup fraction (e.g., 0.2193 = 21.93%)
  windupMod: number; // Attack speed windup scaling modifier (1.0 standard)
  range: number; // Edge-to-edge attack range in LoL units
  ms: number; // Base movement speed in LoL units/sec
  projectile: number; // AA missile speed in LoL units/sec (0 = melee)
  radius: number; // Gameplay collision radius (65 standard)
  contact: number; // Normalized release pose in the supplied GLB attack clip
  passive: string;
  trait: string;
  priority: number[]; // Ability max order for AI
  skills: [Skill, Skill, Skill, Skill];
}

const archer: Kit = {
  kit: 'archer',
  icon: 'bow',
  role: 'Marksman',
  defaultLane: 2,
  resource: 'mana',
  hp: 640,
  hpGrowth: 101,
  hp5: 3.5,
  hp5Growth: 0.55,
  mana: 280,
  manaGrowth: 35,
  mp5: 7.0,
  mp5Growth: 0.65,
  ad: 59,
  adGrowth: 2.95,
  armor: 26,
  armorGrowth: 4.6,
  mr: 30,
  mrGrowth: 1.3,
  baseAS: 0.658,
  asRatio: 0.658,
  asGrowth: 3.33,
  windupPct: 0.2193,
  windupMod: 1.0,
  range: 600,
  ms: 325,
  projectile: 2500,
  radius: 65,
  contact: 0.375,
  passive: 'Frost Shot',
  trait:
    'Basic attacks and abilities apply Frost for 2s, slowing by 20%–30% (doubled on crits). Attacks against Frosted targets deal 20% (+75%–115% of Crit Chance) bonus physical damage instead of normal critical spikes.',
  priority: [1, 0, 2],
  skills: [
    {
      name: "Ranger's Focus",
      info: 'Stack 4 Focus with basic attacks. Activate to reset your attack timer, gain {val}% Attack Speed, and fire a 5-arrow flurry dealing 105%–125% total AD for 6s.',
      castMs: 0,
      cooldown: [0, 0, 0, 0, 0],
      cost: [30, 30, 30, 30, 30],
      range: 0,
      radius: 220,
      shape: 'self',
      dmgType: 'physical',
      base: [25, 32.5, 40, 47.5, 55],
    },
    {
      name: 'Volley',
      info: 'Fire a cone of 7–11 arrows dealing {dmg} physical damage to the first enemy each arrow hits and applying Critical Frost slow.',
      castMs: 250,
      projectile: 2000,
      cooldown: [18, 14.5, 11, 7.5, 4],
      cost: [75, 70, 65, 60, 55],
      range: 1200,
      radius: 420,
      shape: 'cone',
      dmgType: 'physical',
      base: [20, 35, 50, 65, 80],
      adRatio: 1.0,
    },
    {
      name: 'Hawkshot',
      info: 'Send a scouting falcon anywhere on the map, granting 1000-unit vision along its path and for 5s at its destination (stores up to 2 charges).',
      castMs: 250,
      projectile: 1400,
      cooldown: [5, 5, 5, 5, 5],
      recharge: [90, 80, 70, 60, 50],
      maxCharges: 2,
      cost: [0, 0, 0, 0, 0],
      range: 9999,
      radius: 1000,
      shape: 'line',
      dmgType: 'none',
    },
    {
      name: 'Enchanted Crystal Arrow',
      info: 'Fire a global arrow that collides with the first enemy champion for {dmg} magic damage and stuns for 1.0s–3.5s based on distance traveled, damaging and slowing nearby foes.',
      castMs: 250,
      projectile: 1600,
      cooldown: [100, 80, 60],
      cost: [100, 100, 100],
      range: 9999,
      radius: 130,
      shape: 'line',
      dmgType: 'magic',
      base: [200, 400, 600],
      apRatio: 1.2,
    },
  ],
};

const knight: Kit = {
  kit: 'knight',
  icon: 'shield',
  role: 'Juggernaut',
  defaultLane: 0,
  resource: 'none',
  hp: 690,
  hpGrowth: 98,
  hp5: 8.0,
  hp5Growth: 0.5,
  mana: 0,
  manaGrowth: 0,
  mp5: 0,
  mp5Growth: 0,
  ad: 69,
  adGrowth: 4.5,
  armor: 38,
  armorGrowth: 4.2,
  mr: 32,
  mrGrowth: 1.55,
  baseAS: 0.625,
  asRatio: 0.625,
  asGrowth: 3.65,
  windupPct: 0.18,
  windupMod: 1.0,
  range: 175,
  ms: 340,
  projectile: 0,
  radius: 65,
  contact: 0.23,
  passive: 'Perseverance',
  trait:
    'After 8s without taking damage from enemy champions or turrets, regenerate 1.5%–10.1% of max Health every 5s (scales with level).',
  priority: [2, 0, 1],
  skills: [
    {
      name: 'Decisive Strike',
      info: 'Cleanse all slows, gain +35% Move Speed (1.0s–3.6s), and reset your attack timer. Your next attack lunges for +{dmg} physical damage and silences for 1.5s.',
      castMs: 0,
      cooldown: [8, 8, 8, 8, 8],
      cost: [0, 0, 0, 0, 0],
      range: 0,
      radius: 225,
      shape: 'self',
      dmgType: 'physical',
      base: [30, 60, 90, 120, 150],
      adRatio: 0.5,
    },
    {
      name: 'Courage',
      info: 'Passive: Killing units permanently grants +0.25 Armor & MR (max 30, then +10% bonus). Active: Gain 30% Damage Reduction for 4s, plus a {val} shield and 60% Tenacity for 0.75s.',
      castMs: 0,
      cooldown: [22, 19.5, 17, 14.5, 12],
      cost: [0, 0, 0, 0, 0],
      range: 0,
      radius: 200,
      shape: 'self',
      dmgType: 'none',
      base: [65, 85, 105, 125, 145],
      bonusHpRatio: 0.18,
    },
    {
      name: 'Judgment',
      info: 'Become Ghosted and spin your greatsword for 3s (7 + 1 per 25% bonus AS spins), dealing {dmg} physical damage per spin (+25% to nearest foe). 6 hits shred 25% Armor for 6s. Recast to cancel.',
      castMs: 0,
      cooldown: [9, 9, 9, 9, 9],
      cost: [0, 0, 0, 0, 0],
      range: 0,
      radius: 325,
      shape: 'self',
      dmgType: 'physical',
      base: [4, 8, 12, 16, 20],
      adRatio: [0.36, 0.38, 0.4, 0.42, 0.44],
      levelBonus: 8.2,
    },
    {
      name: 'Demacian Justice',
      info: 'Call down a massive greatsword on a target enemy champion, dealing {dmg} plus 25%/30%/35% of their missing Health as true damage.',
      castMs: 435,
      cooldown: [120, 100, 80],
      cost: [0, 0, 0],
      range: 400,
      radius: 150,
      shape: 'target',
      dmgType: 'true',
      base: [150, 300, 450],
    },
  ],
};

const support: Kit = {
  kit: 'support',
  icon: 'wing',
  role: 'Support',
  defaultLane: 2,
  resource: 'mana',
  hp: 570,
  hpGrowth: 95,
  hp5: 6.5,
  hp5Growth: 0.6,
  mana: 360,
  manaGrowth: 40,
  mp5: 11.5,
  mp5Growth: 0.95,
  ad: 50,
  adGrowth: 3.0,
  armor: 26,
  armorGrowth: 4.2,
  mr: 30,
  mrGrowth: 1.3,
  baseAS: 0.669,
  asRatio: 0.625,
  asGrowth: 2.0,
  windupPct: 0.206,
  windupMod: 1.0,
  range: 525,
  ms: 330,
  projectile: 1800,
  radius: 65,
  contact: 0.54,
  passive: 'Stage Presence',
  trait:
    'Echo: Every 3rd basic ability casts twice automatically. Harmony: Spells grant Notes to nearby allies; your next basic attack consumes Notes for +25 range and bonus magic damage per Note.',
  priority: [1, 2, 0],
  skills: [
    {
      name: 'High Note',
      info: 'Project a radiant blast dealing {dmg} magic damage in an area, increased by up to +60% against champions based on their missing Health.',
      castMs: 250,
      projectile: 1300,
      cooldown: [8, 7.5, 7, 6.5, 6],
      cost: [60, 70, 80, 90, 100],
      range: 900,
      radius: 350,
      shape: 'circle',
      dmgType: 'magic',
      base: [60, 85, 110, 135, 160],
      apRatio: 0.5,
    },
    {
      name: 'Surround Sound',
      info: 'Grant yourself and nearby allies a {val} shield and Move Speed (+20% self / +8% allies) for 2.5s. If already shielded, heal allies for 3%–5% missing Health per nearby ally after 2.5s.',
      castMs: 250,
      movableCast: true,
      cooldown: [22, 21, 20, 19, 18],
      cost: [70, 75, 80, 85, 90],
      range: 0,
      radius: 800,
      shape: 'self',
      dmgType: 'none',
      base: [60, 80, 100, 120, 140],
      apRatio: 0.2,
    },
    {
      name: 'Beat Drop',
      info: 'Fire a piercing wave dealing {dmg} magic damage and slowing enemies by 99% for 1.1s–1.5s. Slowed foes are rooted; already immobilized foes are stunned.',
      castMs: 250,
      projectile: 1200,
      cooldown: [11, 10.5, 10, 9.5, 9],
      cost: [60, 65, 70, 75, 80],
      range: 1300,
      radius: 70,
      shape: 'line',
      dmgType: 'magic',
      base: [70, 100, 130, 160, 190],
      apRatio: 0.5,
    },
    {
      name: 'Encore',
      info: 'Unleash a captivating wave dealing {dmg} magic damage and charming enemies for 1.25s/1.5s/1.75s. Range extends by 1200 through every allied or enemy champion touched.',
      castMs: 500,
      projectile: 1600,
      cooldown: [160, 140, 120],
      cost: [100, 100, 100],
      range: 1200,
      radius: 160,
      shape: 'line',
      dmgType: 'magic',
      base: [150, 200, 250],
      apRatio: 0.4,
    },
  ],
};

const assassin: Kit = {
  kit: 'assassin',
  icon: 'swords',
  role: 'Assassin',
  defaultLane: 3,
  resource: 'energy',
  hp: 600,
  hpGrowth: 119,
  hp5: 9.0,
  hp5Growth: 0.9,
  mana: 200,
  manaGrowth: 0,
  mp5: 50, // 10 Energy per second
  mp5Growth: 0,
  ad: 62,
  adGrowth: 3.3,
  armor: 23,
  armorGrowth: 4.7,
  mr: 37,
  mrGrowth: 2.05,
  baseAS: 0.625,
  asRatio: 0.625,
  asGrowth: 3.2,
  windupPct: 0.25,
  windupMod: 1.0,
  range: 125,
  ms: 345,
  projectile: 0,
  radius: 65,
  contact: 0.39,
  passive: "Assassin's Mark",
  trait:
    'Damaging an enemy champion with a spell creates a 500-unit ring for 4s. Crossing the ring empowers your next basic attack with +125 range and 35–182 (+60% bonus AD, +55% AP) bonus magic damage.',
  priority: [0, 2, 1],
  skills: [
    {
      name: 'Five Point Strike',
      info: 'Throw blades in a cone for {dmg} magic damage. Enemies hit at the outer edge are slowed by 50% for 0.5s.',
      castMs: 250,
      cooldown: [1.5, 1.5, 1.5, 1.5, 1.5],
      cost: [110, 100, 90, 80, 70],
      range: 500,
      radius: 260,
      shape: 'cone',
      dmgType: 'magic',
      base: [45, 70, 95, 120, 145],
      adRatio: 0.65,
      apRatio: 0.6,
    },
    {
      name: 'Twilight Shroud',
      info: 'Drop a purple smoke shroud for 5s–7s, restoring 100 Energy (+100 max Energy), granting +30%–50% Move Speed for 2s and turning you Invisible inside the smoke.',
      castMs: 250,
      cooldown: [20, 19, 18, 17, 16],
      cost: [0, 0, 0, 0, 0],
      range: 0,
      radius: 325,
      shape: 'self',
      dmgType: 'none',
    },
    {
      name: 'Shuriken Flip',
      info: 'Flip backward and throw a shuriken for {dmg} magic damage, marking the first enemy hit for 3s. Recast to dash to the marked target for heavy magic damage.',
      castMs: 250,
      projectile: 1800,
      cooldown: [16, 14.5, 13, 11.5, 10],
      cost: [30, 30, 30, 30, 30],
      range: 825,
      radius: 60,
      shape: 'line',
      dmgType: 'magic',
      base: [30, 56, 82, 108, 135],
      adRatio: 0.255,
      apRatio: 0.36,
    },
    {
      name: 'Perfect Execution',
      info: 'R1: Dash through a target champion for {dmg} magic damage. After 2.5s, recast R2 to dash through enemies dealing up to 3× magic damage based on missing Health.',
      castMs: 0,
      cooldown: [120, 90, 60],
      cost: [0, 0, 0],
      range: 675,
      radius: 110,
      shape: 'target',
      dmgType: 'magic',
      base: [110, 220, 330],
      bonusAdRatio: 0.5,
      apRatio: 0.3,
    },
  ],
};

const mage: Kit = {
  kit: 'mage',
  icon: 'gem',
  role: 'Mage',
  defaultLane: 1,
  resource: 'mana',
  hp: 620,
  hpGrowth: 110,
  hp5: 7.0,
  hp5Growth: 0.55,
  mana: 475,
  manaGrowth: 30,
  mp5: 8.0,
  mp5Growth: 0.4,
  ad: 55,
  adGrowth: 2.7,
  armor: 22,
  armorGrowth: 4.2,
  mr: 30,
  mrGrowth: 1.3,
  baseAS: 0.656,
  asRatio: 0.625,
  asGrowth: 1.5,
  windupPct: 0.215,
  windupMod: 1.0,
  range: 550,
  ms: 325,
  projectile: 2200,
  radius: 65,
  contact: 0.48,
  passive: 'Iceborn Subjugation',
  trait:
    'Enemy champions who die near you become Frozen Thralls that chase enemies for 4s, slowing by 25% before shattering for 120–520 (+50% AP) magic damage.',
  priority: [0, 1, 2],
  skills: [
    {
      name: 'Ice Shard',
      info: 'Hurl a spear of ice that deals {dmg} magic damage and slows by 20%–36% for 1.5s, shattering through enemies behind the first target hit.',
      castMs: 250,
      projectile: 2200,
      cooldown: [8, 7, 6, 5, 4],
      cost: [55, 60, 65, 70, 75],
      range: 725,
      radius: 75,
      shape: 'line',
      dmgType: 'magic',
      base: [80, 115, 150, 185, 220],
      apRatio: 0.85,
    },
    {
      name: 'Ring of Frost',
      info: 'Instantly freeze nearby enemies for {dmg} magic damage, rooting them for 1.25s–1.65s.',
      castMs: 0,
      cooldown: [10, 9.5, 9, 8.5, 8],
      cost: [40, 40, 40, 40, 40],
      range: 0,
      radius: 450,
      shape: 'self',
      dmgType: 'magic',
      base: [70, 105, 140, 175, 210],
      apRatio: 0.7,
    },
    {
      name: 'Glacial Path',
      info: 'Send a slow ice claw through terrain dealing {dmg} magic damage. Recast while active to blink to the claw.',
      castMs: 250,
      projectile: 850,
      cooldown: [24, 21, 18, 15, 12],
      cost: [80, 85, 90, 95, 100],
      range: 1050,
      radius: 125,
      shape: 'line',
      dmgType: 'magic',
      base: [70, 105, 140, 175, 210],
      apRatio: 0.6,
    },
    {
      name: 'Frozen Tomb',
      info: 'Enemy cast: Stun a target champion for 1.5s. Self-cast (aim near self): Enter invulnerable Stasis for 2.5s and heal 100–200 (+55% AP, up to 2× missing HP). Both erupt a blizzard for {dmg} magic damage and 30%–75% slow.',
      castMs: 375,
      cooldown: [120, 100, 80],
      cost: [100, 100, 100],
      range: 550,
      radius: 550,
      shape: 'target',
      dmgType: 'magic',
      base: [150, 250, 350],
      apRatio: 0.75,
      selfCastable: true,
    },
  ],
};

const gunner: Kit = {
  kit: 'archer',
  icon: 'bow',
  role: 'Marksman',
  defaultLane: 2,
  resource: 'mana',
  hp: 640,
  hpGrowth: 102,
  hp5: 4.0,
  hp5Growth: 0.5,
  mana: 300,
  manaGrowth: 32,
  mp5: 7.2,
  mp5Growth: 0.45,
  ad: 60,
  adGrowth: 2.5,
  armor: 30,
  armorGrowth: 4.0,
  mr: 28,
  mrGrowth: 1.3,
  baseAS: 0.656,
  asRatio: 0.679,
  asGrowth: 1.5,
  windupPct: 0.148,
  windupMod: 1.0,
  range: 550,
  ms: 325,
  projectile: 2250,
  radius: 65,
  contact: 0.74,
  passive: 'Draw a Bead',
  trait:
    'Basic attacks, Explosive Charge, and Buster Shot gain +7 range per level (+0 to +119, reaching 669 range at level 18).',
  priority: [2, 0, 1],
  skills: [
    {
      name: 'Rapid Fire',
      info: 'Unleash rapid slingshot volleys, gaining +{val}% Attack Speed for 7s.',
      castMs: 0,
      movableCast: true,
      cooldown: [20, 19, 18, 17, 16],
      cost: [50, 50, 50, 50, 50],
      range: 0,
      radius: 220,
      shape: 'self',
      dmgType: 'none',
      base: [60, 75, 90, 105, 120],
    },
    {
      name: 'Rocket Jump',
      info: 'Leap to a target location, dealing {dmg} magic damage and slowing nearby enemies by 60% for 1s–3s. Champion takedowns and 4-stack Explosive Charge detonations on champions reset this cooldown.',
      castMs: 250,
      cooldown: [22, 20, 18, 16, 14],
      cost: [50, 50, 50, 50, 50],
      range: 900,
      radius: 350,
      shape: 'dash',
      dmgType: 'magic',
      base: [70, 105, 140, 175, 210],
      bonusAdRatio: 0.75,
      apRatio: 0.5,
    },
    {
      name: 'Explosive Charge',
      info: 'Passive: Basic attack kills explode for 45–105 (+25% AP) magic damage. Active: Plant a 4s bomb on an enemy or turret that deals {dmg} physical damage (+30% per stack up to 4 attacks/spells, amplified by Crit Chance).',
      castMs: 200,
      projectile: 2400,
      cooldown: [16, 15.5, 15, 14.5, 14],
      cost: [50, 55, 60, 65, 70],
      range: 550,
      radius: 300,
      shape: 'target',
      dmgType: 'physical',
      base: [60, 70, 80, 90, 100],
      bonusAdRatio: [1.0, 1.1, 1.2, 1.3, 1.4],
      apRatio: 0.5,
      turretTargetable: true,
    },
    {
      name: 'Buster Shot',
      info: 'Blast an enemy with a massive stone for {dmg} magic damage, stunning for 0.4s/0.55s/0.7s and knocking the target and nearby enemies back 600/800/1000 units.',
      castMs: 250,
      projectile: 2000,
      cooldown: [100, 100, 100],
      cost: [100, 100, 100],
      range: 550,
      radius: 200,
      shape: 'target',
      dmgType: 'magic',
      base: [275, 325, 375],
      bonusAdRatio: 0.7,
      apRatio: 1.0,
    },
  ],
};

const forgemaster: Kit = {
  kit: 'knight',
  icon: 'shield',
  role: 'Vanguard',
  defaultLane: 0,
  resource: 'mana',
  hp: 660,
  hpGrowth: 109,
  hp5: 9.0,
  hp5Growth: 0.9,
  mana: 341,
  manaGrowth: 65,
  mp5: 8.0,
  mp5Growth: 0.6,
  ad: 69,
  adGrowth: 3.5,
  armor: 33,
  armorGrowth: 5.2,
  mr: 32,
  mrGrowth: 2.05,
  baseAS: 0.625,
  asRatio: 0.625,
  asGrowth: 2.0,
  windupPct: 0.29,
  windupMod: 1.0,
  range: 175,
  ms: 335,
  projectile: 0,
  radius: 65,
  contact: 0.48,
  passive: 'Living Forge',
  trait:
    'Forge non-consumable items anywhere out of combat. Gain +10% bonus Health, Armor, and MR (+4% per level from 13–17 via Masterwork). Brittle targets take 10%–18% max Health magic damage and +30% longer immobilizes when struck.',
  priority: [1, 0, 2],
  skills: [
    {
      name: 'Volcanic Rupture',
      info: 'Slam the ground to send a fissure dealing {dmg} physical damage and slowing by 40% for 2s. After 1.125s a magma pillar erupts for 4s.',
      castMs: 250,
      projectile: 1800,
      cooldown: [9, 8.5, 8, 7.5, 7],
      cost: [45, 45, 45, 45, 45],
      range: 800,
      radius: 65,
      shape: 'line',
      dmgType: 'physical',
      base: [20, 45, 70, 95, 120],
      adRatio: 1.1,
    },
    {
      name: 'Bellows Breath',
      info: 'March forward Unstoppable for 0.75s, breathing molten flames in a cone for {val}% of targets’ max Health magic damage and applying Brittle for 3s.',
      castMs: 0,
      cooldown: [12, 11.5, 11, 10.5, 10],
      cost: [45, 50, 55, 60, 65],
      range: 500,
      radius: 240,
      shape: 'cone',
      dmgType: 'magic',
      base: [12, 13, 14, 15, 16],
    },
    {
      name: 'Searing Charge',
      info: 'Charge forward dealing {dmg} physical damage (+40% bonus Armor & MR). Colliding with terrain, structures, or your magma pillar creates a shockwave knocking enemies up for 1.25s.',
      castMs: 350,
      cooldown: [14, 13.5, 13, 12.5, 12],
      cost: [35, 40, 45, 50, 55],
      range: 650,
      radius: 360,
      shape: 'dash',
      dmgType: 'physical',
      base: [80, 125, 170, 215, 260],
      armorMrRatio: 0.4,
    },
    {
      name: 'Call of the Forge God',
      info: 'R1: Summon a magma ram from afar dealing {dmg} magic damage, slowing 40%–60%, and applying Brittle. R2: Recast to headbutt the ram forward, knocking enemies up for 1s and reapplying damage and Brittle.',
      castMs: 500,
      projectile: 1250,
      cooldown: [140, 120, 100],
      cost: [100, 100, 100],
      range: 2550,
      radius: 170,
      shape: 'line',
      dmgType: 'magic',
      base: [125, 175, 225],
      apRatio: 0.2,
    },
  ],
};

const chronokeeper: Kit = {
  kit: 'support',
  icon: 'wing',
  role: 'Support',
  defaultLane: 2,
  resource: 'mana',
  hp: 574,
  hpGrowth: 96,
  hp5: 5.5,
  hp5Growth: 0.5,
  mana: 452,
  manaGrowth: 50,
  mp5: 11.35,
  mp5Growth: 0.8,
  ad: 52,
  adGrowth: 3.0,
  armor: 24,
  armorGrowth: 5.0,
  mr: 30,
  mrGrowth: 1.3,
  baseAS: 0.658,
  asRatio: 0.625,
  asGrowth: 2.13,
  windupPct: 0.18,
  windupMod: 1.0,
  range: 550,
  ms: 335,
  projectile: 1500,
  radius: 65,
  contact: 0.5,
  passive: 'Time in a Bottle',
  trait:
    'Passively store 2–12 XP every 5s. Out of combat near a teammate whose next level fits in your bottle, impart the XP to level them up and gain the same XP yourself (120s cooldown).',
  priority: [0, 2, 1],
  skills: [
    {
      name: 'Time Bomb',
      info: 'Lob a time bomb that sticks to a unit and explodes after 3s for {dmg} magic damage in an area. Landing a second bomb on the same target detonates the first immediately and stuns for 1.1s–1.5s.',
      castMs: 250,
      projectile: 2000,
      cooldown: [10, 9.5, 9, 8.5, 8],
      cost: [60, 65, 70, 75, 80],
      range: 900,
      radius: 350,
      shape: 'circle',
      dmgType: 'magic',
      base: [75, 115, 165, 230, 300],
      apRatio: 0.9,
    },
    {
      name: 'Rewind',
      info: 'Instantly turn back the clock, reducing the remaining cooldowns of Time Bomb and Time Warp by 10s.',
      castMs: 0,
      movableCast: true,
      cooldown: [14, 12, 10, 8, 6],
      cost: [35, 35, 35, 35, 35],
      range: 0,
      radius: 220,
      shape: 'self',
      dmgType: 'none',
    },
    {
      name: 'Time Warp',
      info: 'Bend time around a champion for 2.5s, granting an ally (or self) +40%–99% Move Speed or slowing an enemy by 40%–99%.',
      castMs: 0,
      cooldown: [15, 15, 15, 15, 15],
      cost: [50, 50, 50, 50, 50],
      range: 550,
      radius: 150,
      shape: 'target',
      dmgType: 'none',
      base: [40, 55, 70, 85, 99],
      selfCastable: true,
      allyCastable: true,
    },
    {
      name: 'Chronoshift',
      info: 'Place a 5s protective rune on yourself or an allied champion. If they take lethal damage, they enter 2s Stasis and revive with {val} Health.',
      castMs: 0,
      cooldown: [120, 90, 60],
      cost: [125, 150, 175],
      range: 900,
      radius: 150,
      shape: 'target',
      dmgType: 'none',
      base: [600, 850, 1100],
      apRatio: 2.0,
      selfCastable: true,
      allyOnly: true,
    },
  ],
};

const berserker: Kit = {
  kit: 'assassin',
  icon: 'swords',
  role: 'Fighter',
  defaultLane: 3,
  resource: 'mana',
  hp: 645,
  hpGrowth: 119,
  hp5: 6.5,
  hp5Growth: 0.6,
  mana: 316,
  manaGrowth: 50,
  mp5: 7.5,
  mp5Growth: 0.6,
  ad: 68,
  adGrowth: 4.7,
  armor: 35,
  armorGrowth: 4.2,
  mr: 32,
  mrGrowth: 2.05,
  baseAS: 0.694,
  asRatio: 0.694,
  asGrowth: 2.7,
  windupPct: 0.2344,
  windupMod: 1.0,
  range: 125,
  ms: 350,
  projectile: 0,
  radius: 65,
  contact: 0.57,
  passive: 'Berserker Rage',
  trait:
    'Gain up to +50%–100% Attack Speed and +8%–25% Life Steal based on your missing Health (maximum at 30% Health).',
  priority: [0, 2, 1],
  skills: [
    {
      name: 'Undertow',
      info: 'Throw an axe through enemies for {dmg} physical damage, slowing by 25%–45% and shredding 20% Armor for 4s. Picking up the fallen axe reduces Undertow’s cooldown to 2.5s.',
      castMs: 250,
      projectile: 1600,
      cooldown: [9, 9, 9, 9, 9],
      cost: [50, 55, 60, 65, 70],
      range: 1000,
      radius: 90,
      shape: 'line',
      dmgType: 'physical',
      base: [60, 110, 160, 210, 260],
      bonusAdRatio: 1.0,
    },
    {
      name: 'Tough It Out',
      info: 'Reset your attack timer, gain +50%–90% Attack Speed for 5s, and gain a {val} (+17.5% missing Health) shield for 2.5s.',
      castMs: 0,
      movableCast: true,
      cooldown: [16, 14.5, 13, 11.5, 10],
      cost: [50, 50, 50, 50, 50],
      range: 0,
      radius: 220,
      shape: 'self',
      dmgType: 'none',
      base: [10, 40, 70, 100, 130],
    },
    {
      name: 'Reckless Swing',
      info: 'Cleave a target for {dmg} true damage, costing 30% of the damage as Health (refunded on kill). Basic attacks reduce this cooldown by 1s (2s vs monsters).',
      castMs: 250,
      cooldown: [11, 10, 9, 8, 7],
      cost: [0, 0, 0, 0, 0],
      range: 325,
      radius: 140,
      shape: 'target',
      dmgType: 'true',
      base: [70, 115, 160, 205, 250],
      adRatio: 0.5,
    },
    {
      name: 'Ragnarok',
      info: 'Passive: +10/20/30 Armor and MR. Active (usable while CC’d): Cleanse all crowd control, become Unstoppable for 3s, gain +10/20/30 (+30% AD) AD and Move Speed. Hitting champions extends duration up to 2.5s.',
      castMs: 0,
      movableCast: true,
      cooldown: [100, 90, 80],
      cost: [100, 100, 100],
      range: 0,
      radius: 260,
      shape: 'self',
      dmgType: 'none',
      base: [10, 20, 30],
    },
  ],
};

const stormmage: Kit = {
  kit: 'mage',
  icon: 'gem',
  role: 'Mage',
  defaultLane: 1,
  resource: 'mana',
  hp: 596,
  hpGrowth: 106,
  hp5: 5.5,
  hp5Growth: 0.55,
  mana: 459,
  manaGrowth: 22,
  mp5: 6.85,
  mp5Growth: 0.8,
  ad: 55,
  adGrowth: 3.0,
  armor: 22,
  armorGrowth: 4.7,
  mr: 30,
  mrGrowth: 1.3,
  baseAS: 0.658,
  asRatio: 0.625,
  asGrowth: 1.36,
  windupPct: 0.2,
  windupMod: 1.0,
  range: 525,
  ms: 340,
  projectile: 2000,
  radius: 65,
  contact: 0.48,
  passive: 'Mana Surge',
  trait:
    'Every 16s (-2.5s per unit kill), your next basic attack restores 30–195 Mana (doubled against enemy champions).',
  priority: [0, 1, 2],
  skills: [
    {
      name: 'Arcanopulse',
      info: 'Q1: Charge lightning for up to 1.5s to extend range from 735 to 1450 while slowed. Q2: After 0.528s, fire a piercing beam dealing {dmg} magic damage.',
      castMs: 528,
      cooldown: [9, 8, 7, 6, 5],
      cost: [80, 90, 100, 110, 120],
      range: 1450,
      radius: 100,
      shape: 'line',
      dmgType: 'magic',
      base: [70, 110, 150, 190, 230],
      apRatio: 0.85,
    },
    {
      name: 'Eye of Destruction',
      info: 'Call down a bolt of lightning after 0.528s dealing {dmg} magic damage and slowing by 25% for 2.5s. Enemies in the center take +66.7% damage and a 60%–80% slow.',
      castMs: 250,
      cooldown: [14, 13, 12, 11, 10],
      cost: [80, 90, 100, 110, 120],
      range: 1000,
      radius: 275,
      shape: 'circle',
      dmgType: 'magic',
      base: [60, 95, 130, 165, 200],
      apRatio: 0.6,
    },
    {
      name: 'Shocking Orb',
      info: 'Launch a sphere of lightning dealing {dmg} magic damage to the first enemy hit and stunning for 0.75s–2.25s based on distance traveled.',
      castMs: 250,
      projectile: 1400,
      cooldown: [13, 12.5, 12, 11.5, 11],
      cost: [60, 65, 70, 75, 80],
      range: 1125,
      radius: 60,
      shape: 'line',
      dmgType: 'magic',
      base: [70, 100, 130, 160, 190],
      apRatio: 0.45,
    },
    {
      name: 'Rite of the Arcane',
      info: 'R1: Anchor in place for 10s, gaining 4/5/6 Arcane Barrages within 5000 range. R2: Recast to call lightning strikes (0.627s delay) for {dmg} magic damage (+20/25/30 +5% AP per champion hit).',
      castMs: 0,
      cooldown: [130, 115, 100],
      cost: [100, 100, 100],
      range: 5000,
      radius: 200,
      shape: 'circle',
      dmgType: 'magic',
      base: [180, 230, 280],
      apRatio: 0.4,
    },
  ],
};

export const heroes = {
  fee: {
    ...archer,
    name: 'Fee',
    title: 'The Wild Arrow',
    bio: 'A woodland frost archer who slows targets with every shot, scouts across the map, and initiates fights with a global crystal arrow.',
  },
  lancelot: {
    ...knight,
    name: 'Lancelot',
    title: 'The Dawn Guard',
    bio: 'A relentless armored juggernaut who shrugs off slows, spins through the front line to shred armor, and executes wounded champions with true damage.',
  },
  azura: {
    ...support,
    name: 'Azura',
    title: 'The Lotus Keeper',
    bio: 'A radiant enchanter who echoes every third spell to shield, heal, root, and charm entire teams with extending waves.',
  },
  masamune: {
    ...assassin,
    name: 'Masamune',
    title: 'The Scarlet Shadow',
    bio: 'An energy-powered ninja assassin who vanishes inside Twilight Shroud, flips onto marked targets, and executes foes below 30% health.',
  },
  efrigid: {
    ...mage,
    name: 'Efrigid',
    title: 'The Winter Star',
    bio: 'A frost battle mage who shatters waves with ice spears, blinks in with Glacial Path, locks foes in Frozen Tomb, and raises Frozen Thralls.',
  },
  connie: {
    ...gunner,
    name: 'Connie',
    title: 'The Glade Slinger',
    bio: 'A nimble woodland marksman whose range grows with level, leaping into fights with resetting Rocket Jumps and detonating Explosive Charges on enemies and turrets.',
  },
  leif: {
    ...forgemaster,
    name: 'Leif',
    title: 'The Forge Warden',
    bio: 'A fiery dwarf vanguard who forges gear on the battlefield, raises magma pillars for Searing Charge knockups, and calls down a charging forge ram.',
  },
  yan: {
    ...chronokeeper,
    name: 'Yan',
    title: 'The Chronomancer',
    bio: 'A timeless support mage who chains double Time Bomb stuns with Rewind, bends ally and enemy speed with Time Warp, and defies death with Chronoshift.',
  },
  hogan: {
    ...berserker,
    name: 'Hogan',
    title: 'The Wild Axe',
    bio: 'A relentless berserker fighter who fights faster and drains more health as he falls low, retrieves thrown Undertow axes, cleaves with true damage, and charges Unstoppable through Ragnarok.',
  },
  bolton: {
    ...stormmage,
    name: 'Bolton',
    title: 'The Storm Caller',
    bio: 'A long-range lightning artillery mage who charges piercing Arcanopulse beams, blasts foes from afar with Eye of Destruction, and rains down Rite of the Arcane barrages.',
  },
};

export const heroIds = Object.keys(heroes) as HeroId[];
export const keys = ['Q', 'W', 'E', 'R'];

// Exact League of Legends leveling & rank gates (Levels 1-18, Q/W/E max 5, R at 6/11/16)
export const LEVEL_CAP = 18;
export const rankLimit = (i: number) => (i === 3 ? 3 : 5);
export const unlockLevel = (i: number, current: number) =>
  i === 3 ? 6 + current * 5 : 1 + current * 2;

// Keep fractional damage until after per-target modifiers (e.g. Judgment's nearest foe).
export function skillDamage(
  s: Skill,
  rank: number,
  level: number,
  ad: number,
  bonusAd = 0,
  ap = 0,
  bonusResists = 0,
) {
  const r = Math.max(0, Math.min((s.base?.length ?? 1) - 1, rank - 1));
  const ratio = Array.isArray(s.adRatio) ? s.adRatio[r] : (s.adRatio ?? 0);
  const bonusRatio = Array.isArray(s.bonusAdRatio) ? s.bonusAdRatio[r] : (s.bonusAdRatio ?? 0);
  return (
    (s.base?.[r] ?? 0) +
    ((level - 1) * (s.levelBonus ?? 0)) / (LEVEL_CAP - 1) +
    ratio * ad +
    bonusRatio * bonusAd +
    (s.apRatio ?? 0) * ap +
    (s.armorMrRatio ?? 0) * bonusResists
  );
}

export function skillText(
  s: Skill,
  rank = 1,
  stats?: {
    level?: number;
    ad: number;
    bonusAd: number;
    ap: number;
    bonusHp: number;
    aid: number;
    bonusResists?: number;
  },
) {
  const r = Math.max(0, Math.min((s.base?.length ?? 1) - 1, Math.max(1, rank) - 1));
  const base = s.base?.[r] ?? 0;
  const ad = stats?.ad ?? 0;
  const bonusAd = stats?.bonusAd ?? 0;
  const ap = stats?.ap ?? 0;
  const bonusHp = stats?.bonusHp ?? 0;
  const aid = stats?.aid ?? 0;
  const bonusResists = stats?.bonusResists ?? 0;
  const dmg = Math.round(skillDamage(s, rank, stats?.level ?? 1, ad, bonusAd, ap, bonusResists));
  const shield = Math.round(base + (s.apRatio ?? 0) * ap + (s.bonusHpRatio ?? 0) * bonusHp);
  const val =
    s.dmgType === 'none' && (s.apRatio || s.bonusHpRatio)
      ? Math.round(shield * (1 + aid / 100))
      : base;
  return s.info.replace(/\{dmg\}/g, String(dmg)).replace(/\{val\}/g, String(val));
}
