import type { HeroId } from './heroes';

export const SLOTS = 6;
// Exact League of Legends Summoner's Rift gold economy:
// 500 starting gold, 20.4 gold per 10 seconds (204 tenths / 10s) starting at 1:50 (110s).
export const START_GOLD = 500;
export const PASSIVE_GOLD_START = 110; // seconds (1:50)
export const PASSIVE_GOLD_PER_10S = 204; // in tenths of gold (20.4g / 10s)

const statLabels = {
  ad: 'Attack Damage',
  ap: 'Ability Power',
  hp: 'Health',
  mana: 'Mana',
  armor: 'Armor',
  mr: 'Magic Resist',
  as: '% Attack Speed',
  crit: '% Crit Chance',
  critDmg: '% Crit Damage',
  ms: 'Move Speed',
  msPct: '% Move Speed',
  haste: 'Ability Haste',
  ultHaste: 'Ultimate Haste',
  lifesteal: '% Life Steal',
  hp5: 'Base Health Regen',
  hp5Pct: '% Base Health Regen',
  mp5Pct: '% Base Mana Regen',
  healShield: '% Heal & Shield Power',
  armorPen: '% Armor Penetration',
  magicPen: 'Magic Penetration',
  magicPenPct: '% Magic Penetration',
  tenacity: '% Tenacity',
  gp10: 'Gold per 10s',
} as const;

export type StatKey = keyof typeof statLabels;
export type ItemStats = Record<StatKey, number>;
export type ItemTier = 'consumable' | 'starter' | 'basic' | 'epic' | 'boots' | 'legendary';
export type ItemPassive =
  | 'doransRing'
  | 'doransShield'
  | 'worldAtlas'
  | 'junglePet'
  | 'recurve'
  | 'phage'
  | 'lostChapter'
  | 'revved'
  | 'steelcaps'
  | 'kraken'
  | 'phantomDancer'
  | 'bloodthirster'
  | 'stridebreaker'
  | 'cleaver'
  | 'deadmans'
  | 'thornmail'
  | 'visage'
  | 'moonstone'
  | 'flowingWater'
  | 'ardent'
  | 'malignance'
  | 'spellblade'
  | 'cinderbloom'
  | 'deathcap';
export type ItemActive = 'potion' | 'stridebreaker' | 'zhonyas';

export interface Item {
  key: string;
  name: string;
  tier: ItemTier;
  price: number;
  stats: Partial<ItemStats>;
  parts?: number[];
  boots?: boolean;
  passive?: ItemPassive;
  passiveText?: string;
  active?: ItemActive;
  activeCd?: number; // seconds
  activeText?: string;
  sheet: 'base' | 'extra';
  cell: number;
  tint?: string;
}

// Indices in `gear` are wire item IDs. Ordered cleanly by tier.
export const ITEM = {
  HEALTH_POTION: 0,
  DORANS_BLADE: 1,
  DORANS_RING: 2,
  DORANS_SHIELD: 3,
  WORLD_ATLAS: 4,
  BOOTS: 5,
  LONG_SWORD: 6,
  PICKAXE: 7,
  BF_SWORD: 8,
  DAGGER: 9,
  CLOAK_OF_AGILITY: 10,
  AMP_TOME: 11,
  BLASTING_WAND: 12,
  LARGE_ROD: 13,
  RUBY_CRYSTAL: 14,
  SAPPHIRE_CRYSTAL: 15,
  CLOTH_ARMOR: 16,
  NULL_MAGIC_MANTLE: 17,
  FAERIE_CHARM: 18,
  GLOWING_MOTE: 19,
  VAMPIRIC_SCEPTER: 20,
  RECURVE_BOW: 21,
  ZEAL: 22,
  PHAGE: 23,
  KINDLEGEM: 24,
  CHAIN_VEST: 25,
  LOST_CHAPTER: 26,
  FIENDISH_CODEX: 27,
  HEXTECH_ALTERNATOR: 28,
  FORBIDDEN_IDOL: 29,
  BANDLEGLASS_MIRROR: 30,
  BERSERKERS_GREAVES: 31,
  PLATED_STEELCAPS: 32,
  SORCERERS_SHOES: 33,
  IONIAN_BOOTS: 34,
  MERCURYS_TREADS: 35,
  KRAKEN_SLAYER: 36,
  PHANTOM_DANCER: 37,
  INFINITY_EDGE: 38,
  BLOODTHIRSTER: 39,
  LORD_DOMINIKS: 40,
  STRIDEBREAKER: 41,
  BLACK_CLEAVER: 42,
  DEAD_MANS_PLATE: 43,
  THORNMAIL: 44,
  SPIRIT_VISAGE: 45,
  MOONSTONE_RENEWER: 46,
  STAFF_OF_FLOWING_WATER: 47,
  ARDENT_CENSER: 48,
  MALIGNANCE: 49,
  LICH_BANE: 50,
  SHADOWFLAME: 51,
  ZHONYAS_HOURGLASS: 52,
  VOID_STAFF: 53,
  RABADONS_DEATHCAP: 54,
  SCORCHCLAW_PUP: 55,
} as const;

export const gear: Item[] = [
  // Starter & Consumables (0..4)
  {
    key: 'potion',
    name: 'Health Potion',
    tier: 'consumable',
    price: 50,
    stats: {},
    active: 'potion',
    activeText: 'Consume to restore 120 Health over 15 seconds.',
    sheet: 'extra',
    cell: 0,
  },
  {
    key: 'dorans_blade',
    name: "Doran's Blade",
    tier: 'starter',
    price: 450,
    stats: { ad: 10, hp: 80, lifesteal: 3 },
    sheet: 'base',
    cell: 0,
    tint: 'hue-rotate(-145deg) saturate(1.3)',
  },
  {
    key: 'dorans_ring',
    name: "Doran's Ring",
    tier: 'starter',
    price: 400,
    stats: { ap: 18, hp: 90 },
    passive: 'doransRing',
    passiveText:
      'Drain: Restore 1.25 Mana/s (or 0.55 HP/s without Mana). Basic attacks deal +5 damage to minions.',
    sheet: 'extra',
    cell: 1,
  },
  {
    key: 'dorans_shield',
    name: "Doran's Shield",
    tier: 'starter',
    price: 450,
    stats: { hp: 110, hp5: 4 },
    passive: 'doransShield',
    passiveText:
      'Enduring Focus: Regenerate up to 40 HP over 8s after taking champion damage. +5 attack damage to minions.',
    sheet: 'base',
    cell: 1,
  },
  {
    key: 'world_atlas',
    name: 'World Atlas',
    tier: 'starter',
    price: 400,
    stats: { hp: 30, hp5Pct: 25, mp5Pct: 25, gp10: 3 },
    passive: 'worldAtlas',
    passiveText:
      'Quest: Gain a charge every 20s (max 3). Damaging champions/towers or assisting nearby minion kills grants bonus gold. Upgrades at 400g and 800g earned.',
    sheet: 'base',
    cell: 8,
    tint: 'hue-rotate(140deg) saturate(1.1)',
  },

  // Basic Components (5..19)
  {
    key: 'boots',
    name: 'Boots',
    tier: 'boots',
    price: 300,
    stats: { ms: 25 },
    boots: true,
    sheet: 'base',
    cell: 2,
  },
  {
    key: 'long_sword',
    name: 'Long Sword',
    tier: 'basic',
    price: 350,
    stats: { ad: 10 },
    sheet: 'base',
    cell: 0,
  },
  {
    key: 'pickaxe',
    name: 'Pickaxe',
    tier: 'basic',
    price: 875,
    stats: { ad: 25 },
    sheet: 'extra',
    cell: 5,
  },
  {
    key: 'bf_sword',
    name: 'B. F. Sword',
    tier: 'basic',
    price: 1300,
    stats: { ad: 40 },
    sheet: 'extra',
    cell: 4,
  },
  {
    key: 'dagger',
    name: 'Dagger',
    tier: 'basic',
    price: 250,
    stats: { as: 10 },
    sheet: 'base',
    cell: 4,
  },
  {
    key: 'cloak',
    name: 'Cloak of Agility',
    tier: 'basic',
    price: 600,
    stats: { crit: 15 },
    sheet: 'extra',
    cell: 6,
  },
  {
    key: 'amp_tome',
    name: 'Amplifying Tome',
    tier: 'basic',
    price: 400,
    stats: { ap: 20 },
    sheet: 'extra',
    cell: 7,
  },
  {
    key: 'blasting_wand',
    name: 'Blasting Wand',
    tier: 'basic',
    price: 850,
    stats: { ap: 45 },
    sheet: 'base',
    cell: 10,
    tint: 'hue-rotate(95deg) saturate(1.2)',
  },
  {
    key: 'large_rod',
    name: 'Needlessly Large Rod',
    tier: 'basic',
    price: 1200,
    stats: { ap: 65 },
    sheet: 'base',
    cell: 10,
    tint: 'hue-rotate(65deg) brightness(1.15)',
  },
  {
    key: 'ruby',
    name: 'Ruby Crystal',
    tier: 'basic',
    price: 400,
    stats: { hp: 150 },
    sheet: 'extra',
    cell: 2,
  },
  {
    key: 'sapphire',
    name: 'Sapphire Crystal',
    tier: 'basic',
    price: 300,
    stats: { mana: 300 },
    sheet: 'extra',
    cell: 3,
  },
  {
    key: 'cloth_armor',
    name: 'Cloth Armor',
    tier: 'basic',
    price: 300,
    stats: { armor: 15 },
    sheet: 'base',
    cell: 1,
    tint: 'saturate(0.35) brightness(1.1)',
  },
  {
    key: 'null_magic',
    name: 'Null-Magic Mantle',
    tier: 'basic',
    price: 400,
    stats: { mr: 20 },
    sheet: 'extra',
    cell: 9,
  },
  {
    key: 'faerie_charm',
    name: 'Faerie Charm',
    tier: 'basic',
    price: 200,
    stats: { mp5Pct: 50 },
    sheet: 'base',
    cell: 3,
    tint: 'hue-rotate(-55deg) brightness(1.15)',
  },
  {
    key: 'glowing_mote',
    name: 'Glowing Mote',
    tier: 'basic',
    price: 250,
    stats: { haste: 5 },
    sheet: 'base',
    cell: 5,
    tint: 'hue-rotate(15deg) brightness(1.1)',
  },

  // Epic Components (20..30)
  {
    key: 'vamp_scepter',
    name: 'Vampiric Scepter',
    tier: 'epic',
    price: 900,
    parts: [ITEM.LONG_SWORD],
    stats: { ad: 15, lifesteal: 7 },
    sheet: 'base',
    cell: 9,
  },
  {
    key: 'recurve_bow',
    name: 'Recurve Bow',
    tier: 'epic',
    price: 700,
    parts: [ITEM.DAGGER],
    stats: { as: 15 },
    passive: 'recurve',
    passiveText: 'Steeltipped: Basic attacks deal 15 bonus magic damage on-hit.',
    sheet: 'base',
    cell: 6,
  },
  {
    key: 'zeal',
    name: 'Zeal',
    tier: 'epic',
    price: 1200,
    parts: [ITEM.DAGGER, ITEM.CLOAK_OF_AGILITY],
    stats: { as: 15, crit: 15, msPct: 4 },
    sheet: 'base',
    cell: 4,
    tint: 'hue-rotate(30deg) saturate(1.4)',
  },
  {
    key: 'phage',
    name: 'Phage',
    tier: 'epic',
    price: 1100,
    parts: [ITEM.LONG_SWORD, ITEM.RUBY_CRYSTAL],
    stats: { ad: 15, hp: 200 },
    passive: 'phage',
    passiveText: 'Rage: Basic attacks grant +20 Move Speed (10 ranged) for 2 seconds.',
    sheet: 'extra',
    cell: 5,
    tint: 'hue-rotate(-35deg) saturate(1.4)',
  },
  {
    key: 'kindlegem',
    name: 'Kindlegem',
    tier: 'epic',
    price: 800,
    parts: [ITEM.RUBY_CRYSTAL, ITEM.GLOWING_MOTE],
    stats: { hp: 200, haste: 10 },
    sheet: 'base',
    cell: 5,
    tint: 'hue-rotate(-25deg) saturate(1.3)',
  },
  {
    key: 'chain_vest',
    name: 'Chain Vest',
    tier: 'epic',
    price: 800,
    parts: [ITEM.CLOTH_ARMOR],
    stats: { armor: 40 },
    sheet: 'extra',
    cell: 8,
  },
  {
    key: 'lost_chapter',
    name: 'Lost Chapter',
    tier: 'epic',
    price: 1200,
    parts: [ITEM.AMP_TOME, ITEM.SAPPHIRE_CRYSTAL, ITEM.GLOWING_MOTE],
    stats: { ap: 40, mana: 300, haste: 10 },
    passive: 'lostChapter',
    passiveText: 'Enlighten: Leveling up restores 20% of your maximum Mana.',
    sheet: 'base',
    cell: 14,
    tint: 'hue-rotate(-40deg) brightness(1.1)',
  },
  {
    key: 'fiendish_codex',
    name: 'Fiendish Codex',
    tier: 'epic',
    price: 850,
    parts: [ITEM.AMP_TOME, ITEM.GLOWING_MOTE],
    stats: { ap: 25, haste: 10 },
    sheet: 'base',
    cell: 14,
    tint: 'hue-rotate(50deg)',
  },
  {
    key: 'hextech_alternator',
    name: 'Hextech Alternator',
    tier: 'epic',
    price: 1100,
    parts: [ITEM.AMP_TOME, ITEM.AMP_TOME],
    stats: { ap: 45 },
    passive: 'revved',
    passiveText: 'Revved: Damaging an enemy champion deals 65 bonus magic damage (40s CD).',
    sheet: 'base',
    cell: 3,
    tint: 'hue-rotate(-90deg) saturate(1.5)',
  },
  {
    key: 'forbidden_idol',
    name: 'Forbidden Idol',
    tier: 'epic',
    price: 600,
    parts: [ITEM.FAERIE_CHARM],
    stats: { mp5Pct: 50, healShield: 8 },
    sheet: 'base',
    cell: 8,
    tint: 'hue-rotate(85deg) saturate(1.2)',
  },
  {
    key: 'bandleglass',
    name: 'Bandleglass Mirror',
    tier: 'epic',
    price: 900,
    parts: [ITEM.AMP_TOME, ITEM.FAERIE_CHARM, ITEM.GLOWING_MOTE],
    stats: { ap: 20, mp5Pct: 100, haste: 10 },
    sheet: 'base',
    cell: 3,
    tint: 'hue-rotate(15deg) brightness(1.15)',
  },

  // Tier-2 Boots (31..35)
  {
    key: 'berserkers',
    name: "Berserker's Greaves",
    tier: 'boots',
    price: 1100,
    parts: [ITEM.BOOTS, ITEM.DAGGER, ITEM.DAGGER],
    stats: { ms: 45, as: 25 },
    boots: true,
    sheet: 'base',
    cell: 12,
    tint: 'hue-rotate(-80deg) saturate(1.3)',
  },
  {
    key: 'steelcaps',
    name: 'Plated Steelcaps',
    tier: 'boots',
    price: 1200,
    parts: [ITEM.BOOTS, ITEM.CLOTH_ARMOR],
    stats: { ms: 45, armor: 25 },
    boots: true,
    passive: 'steelcaps',
    passiveText: 'Plating: Reduces incoming damage from basic attacks by 10%.',
    sheet: 'base',
    cell: 11,
  },
  {
    key: 'sorcerers',
    name: "Sorcerer's Shoes",
    tier: 'boots',
    price: 1100,
    parts: [ITEM.BOOTS],
    stats: { ms: 45, magicPen: 12 },
    boots: true,
    sheet: 'extra',
    cell: 14,
  },
  {
    key: 'ionian',
    name: 'Ionian Boots of Lucidity',
    tier: 'boots',
    price: 900,
    parts: [ITEM.BOOTS, ITEM.GLOWING_MOTE],
    stats: { ms: 45, haste: 10 },
    boots: true,
    sheet: 'base',
    cell: 12,
  },
  {
    key: 'mercurys',
    name: "Mercury's Treads",
    tier: 'boots',
    price: 1300,
    parts: [ITEM.BOOTS, ITEM.NULL_MAGIC_MANTLE],
    stats: { ms: 45, mr: 20, tenacity: 30 },
    boots: true,
    sheet: 'extra',
    cell: 15,
  },

  // Legendary Items (36..54)
  {
    key: 'kraken',
    name: 'Kraken Slayer',
    tier: 'legendary',
    price: 3000,
    parts: [ITEM.PICKAXE, ITEM.RECURVE_BOW, ITEM.DAGGER],
    stats: { ad: 45, as: 40, msPct: 4 },
    passive: 'kraken',
    passiveText:
      'Bring It Down: Every 3rd basic attack deals 150–200 bonus physical damage (+up to 50% by missing HP).',
    sheet: 'base',
    cell: 6,
    tint: 'hue-rotate(155deg) saturate(1.4)',
  },
  {
    key: 'phantom_dancer',
    name: 'Phantom Dancer',
    tier: 'legendary',
    price: 2650,
    parts: [ITEM.ZEAL, ITEM.DAGGER, ITEM.DAGGER],
    stats: { as: 65, crit: 25, msPct: 10 },
    passive: 'phantomDancer',
    passiveText: 'Spectral Waltz: Permanently Ghosted (ignore unit collision).',
    sheet: 'base',
    cell: 9,
    tint: 'hue-rotate(180deg) saturate(1.2)',
  },
  {
    key: 'infinity_edge',
    name: 'Infinity Edge',
    tier: 'legendary',
    price: 3500,
    parts: [ITEM.BF_SWORD, ITEM.PICKAXE, ITEM.CLOAK_OF_AGILITY],
    stats: { ad: 75, crit: 25, critDmg: 40 },
    sheet: 'base',
    cell: 13,
  },
  {
    key: 'bloodthirster',
    name: 'Bloodthirster',
    tier: 'legendary',
    price: 3400,
    parts: [ITEM.BF_SWORD, ITEM.PICKAXE, ITEM.VAMPIRIC_SCEPTER],
    stats: { ad: 80, lifesteal: 15 },
    passive: 'bloodthirster',
    passiveText: 'Ichorshield: Excess life steal healing converts into a shield up to 50–165 HP.',
    sheet: 'base',
    cell: 9,
    tint: 'saturate(1.6) brightness(1.05)',
  },
  {
    key: 'ldr',
    name: "Lord Dominik's Regards",
    tier: 'legendary',
    price: 3100,
    parts: [ITEM.PICKAXE, ITEM.CLOAK_OF_AGILITY],
    stats: { ad: 35, crit: 25, armorPen: 40 },
    sheet: 'base',
    cell: 6,
    tint: 'hue-rotate(55deg) brightness(1.15)',
  },
  {
    key: 'stridebreaker',
    name: 'Stridebreaker',
    tier: 'legendary',
    price: 3300,
    parts: [ITEM.PHAGE, ITEM.PICKAXE, ITEM.DAGGER],
    stats: { ad: 40, as: 25, hp: 450 },
    passive: 'stridebreaker',
    passiveText: 'Cleave & Temper: Attacks cleave nearby foes for 40% AD and grant +20 MS.',
    active: 'stridebreaker',
    activeCd: 15,
    activeText:
      'Breaking Shockwave (15s CD): Deal 80% AD physical AoE damage (450 radius) and slow 35% for 3s.',
    sheet: 'base',
    cell: 13,
    tint: 'hue-rotate(175deg) saturate(1.2)',
  },
  {
    key: 'black_cleaver',
    name: 'Black Cleaver',
    tier: 'legendary',
    price: 3000,
    parts: [ITEM.PHAGE, ITEM.KINDLEGEM, ITEM.PICKAXE],
    stats: { ad: 45, hp: 400, haste: 20 },
    passive: 'cleaver',
    passiveText:
      'Carve & Fervor: Physical damage reduces Armor by 6% per stack (max 30%) for 6s and grants +20 MS.',
    sheet: 'extra',
    cell: 12,
  },
  {
    key: 'dead_mans',
    name: "Dead Man's Plate",
    tier: 'legendary',
    price: 2900,
    parts: [ITEM.CHAIN_VEST, ITEM.RUBY_CRYSTAL],
    stats: { hp: 350, armor: 55, msPct: 4 },
    passive: 'deadmans',
    passiveText:
      'Shipwrecker: Moving builds momentum up to +20 MS; next attack deals up to 40 + 100% base AD bonus physical damage.',
    sheet: 'base',
    cell: 7,
  },
  {
    key: 'thornmail',
    name: 'Thornmail',
    tier: 'legendary',
    price: 2450,
    parts: [ITEM.CHAIN_VEST, ITEM.RUBY_CRYSTAL],
    stats: { hp: 150, armor: 75 },
    passive: 'thornmail',
    passiveText:
      'Thorns: When struck by a basic attack, reflect 20 + 10% bonus Armor magic damage and apply 40% Grievous Wounds for 3s.',
    sheet: 'base',
    cell: 15,
  },
  {
    key: 'spirit_visage',
    name: 'Spirit Visage',
    tier: 'legendary',
    price: 2700,
    parts: [ITEM.KINDLEGEM, ITEM.NULL_MAGIC_MANTLE, ITEM.RUBY_CRYSTAL],
    stats: { hp: 400, mr: 50, haste: 10, hp5Pct: 100 },
    passive: 'visage',
    passiveText: 'Boundless Vitality: Increases all healing and shielding received by 25%.',
    sheet: 'extra',
    cell: 13,
  },
  {
    key: 'moonstone',
    name: 'Moonstone Renewer',
    tier: 'legendary',
    price: 2200,
    parts: [ITEM.KINDLEGEM, ITEM.BANDLEGLASS_MIRROR],
    stats: { ap: 25, hp: 200, haste: 20, mp5Pct: 125 },
    passive: 'moonstone',
    passiveText:
      'Starlit Grace: Healing or shielding an ally chains 30% of the heal or 35% of the shield to the nearest other ally.',
    sheet: 'base',
    cell: 8,
  },
  {
    key: 'flowing_water',
    name: 'Staff of Flowing Water',
    tier: 'legendary',
    price: 2250,
    parts: [ITEM.FIENDISH_CODEX, ITEM.FORBIDDEN_IDOL],
    stats: { ap: 35, healShield: 10, mp5Pct: 125, haste: 10 },
    passive: 'flowingWater',
    passiveText: 'Rapids: Healing or shielding an ally grants both +45 AP for 6 seconds.',
    sheet: 'base',
    cell: 10,
  },
  {
    key: 'ardent',
    name: 'Ardent Censer',
    tier: 'legendary',
    price: 2200,
    parts: [ITEM.AMP_TOME, ITEM.FORBIDDEN_IDOL],
    stats: { ap: 45, healShield: 10, mp5Pct: 125, msPct: 4 },
    passive: 'ardent',
    passiveText:
      'Sanctify: Healing or shielding an ally grants both +25% AS and 20 bonus magic damage on-hit for 6s.',
    sheet: 'base',
    cell: 8,
    tint: 'hue-rotate(-70deg) brightness(1.12)',
  },
  {
    key: 'malignance',
    name: 'Malignance',
    tier: 'legendary',
    price: 2700,
    parts: [ITEM.LOST_CHAPTER, ITEM.BLASTING_WAND],
    stats: { ap: 90, mana: 600, haste: 15, ultHaste: 20 },
    passive: 'malignance',
    passiveText:
      'Hatefog: Ultimate damage scorches the ground for 3s, dealing 60 (+5% AP)/s magic damage and reducing MR by 10.',
    sheet: 'base',
    cell: 14,
  },
  {
    key: 'lich_bane',
    name: 'Lich Bane',
    tier: 'legendary',
    price: 2900,
    parts: [ITEM.BLASTING_WAND, ITEM.FIENDISH_CODEX],
    stats: { ap: 100, haste: 10, msPct: 6 },
    passive: 'spellblade',
    passiveText:
      'Spellblade (1.5s CD): After casting an ability, next basic attack deals +75% base AD + 40% AP bonus magic damage.',
    sheet: 'base',
    cell: 0,
    tint: 'hue-rotate(105deg) saturate(1.5)',
  },
  {
    key: 'shadowflame',
    name: 'Shadowflame',
    tier: 'legendary',
    price: 3200,
    parts: [ITEM.HEXTECH_ALTERNATOR, ITEM.LARGE_ROD],
    stats: { ap: 110, magicPen: 15 },
    passive: 'cinderbloom',
    passiveText:
      'Cinderbloom: Magic and true damage critically strikes enemies below 40% HP for +20% bonus damage.',
    sheet: 'base',
    cell: 14,
    tint: 'hue-rotate(85deg) saturate(1.5)',
  },
  {
    key: 'zhonyas',
    name: "Zhonya's Hourglass",
    tier: 'legendary',
    price: 3250,
    parts: [ITEM.LARGE_ROD, ITEM.CHAIN_VEST],
    stats: { ap: 105, armor: 50 },
    active: 'zhonyas',
    activeCd: 120,
    activeText:
      'Time Stop (120s CD): Enter Stasis for 2.5s, becoming untargetable and invulnerable.',
    sheet: 'extra',
    cell: 10,
  },
  {
    key: 'void_staff',
    name: 'Void Staff',
    tier: 'legendary',
    price: 3000,
    parts: [ITEM.BLASTING_WAND, ITEM.AMP_TOME],
    stats: { ap: 95, magicPenPct: 40 },
    sheet: 'base',
    cell: 10,
    tint: 'hue-rotate(75deg) saturate(1.4)',
  },
  {
    key: 'deathcap',
    name: "Rabadon's Deathcap",
    tier: 'legendary',
    price: 3500,
    parts: [ITEM.LARGE_ROD, ITEM.LARGE_ROD],
    stats: { ap: 130 },
    passive: 'deathcap',
    passiveText: 'Magical Opus: Increases your total Ability Power by 30%.',
    sheet: 'extra',
    cell: 11,
  },
  {
    key: 'scorchclaw_pup',
    name: 'Scorchclaw Pup',
    tier: 'starter',
    price: 450,
    stats: {},
    passive: 'junglePet',
    passiveText:
      'Jungle Companion grants +25% damage and 12% Omnivamp against monsters. Gain 165 bonus XP on your first large monster and 75 thereafter. Regenerate Mana or Energy faster in the jungle.',
    sheet: 'extra',
    cell: 14,
  },
];

// Full 6-item League of Legends recommended build paths (starter first, replaced by 6th item late).
export const starters: Record<HeroId, number[]> = {
  fee: [ITEM.DORANS_BLADE, ITEM.HEALTH_POTION],
  lancelot: [ITEM.DORANS_SHIELD, ITEM.HEALTH_POTION],
  azura: [ITEM.WORLD_ATLAS, ITEM.HEALTH_POTION, ITEM.HEALTH_POTION],
  masamune: [ITEM.DORANS_RING, ITEM.HEALTH_POTION, ITEM.HEALTH_POTION],
  efrigid: [ITEM.DORANS_RING, ITEM.HEALTH_POTION, ITEM.HEALTH_POTION],
  connie: [ITEM.DORANS_BLADE, ITEM.HEALTH_POTION],
  leif: [ITEM.DORANS_SHIELD, ITEM.HEALTH_POTION],
  yan: [ITEM.WORLD_ATLAS, ITEM.HEALTH_POTION, ITEM.HEALTH_POTION],
  hogan: [ITEM.DORANS_BLADE, ITEM.HEALTH_POTION],
  bolton: [ITEM.DORANS_RING, ITEM.HEALTH_POTION, ITEM.HEALTH_POTION],
};

const jungleStart = [ITEM.SCORCHCLAW_PUP, ITEM.HEALTH_POTION];
export function openingItems(hero: HeroId, isJungler: boolean) {
  return isJungler ? jungleStart : starters[hero];
}

export const builds: Record<HeroId, number[]> = {
  fee: [
    ITEM.BERSERKERS_GREAVES,
    ITEM.KRAKEN_SLAYER,
    ITEM.PHANTOM_DANCER,
    ITEM.INFINITY_EDGE,
    ITEM.LORD_DOMINIKS,
    ITEM.BLOODTHIRSTER,
  ],
  lancelot: [
    ITEM.BERSERKERS_GREAVES,
    ITEM.STRIDEBREAKER,
    ITEM.PHANTOM_DANCER,
    ITEM.DEAD_MANS_PLATE,
    ITEM.BLACK_CLEAVER,
    ITEM.SPIRIT_VISAGE,
  ],
  azura: [
    ITEM.IONIAN_BOOTS,
    ITEM.MOONSTONE_RENEWER,
    ITEM.STAFF_OF_FLOWING_WATER,
    ITEM.ARDENT_CENSER,
    ITEM.MALIGNANCE,
    ITEM.RABADONS_DEATHCAP,
  ],
  masamune: [
    ITEM.SORCERERS_SHOES,
    ITEM.LICH_BANE,
    ITEM.SHADOWFLAME,
    ITEM.ZHONYAS_HOURGLASS,
    ITEM.RABADONS_DEATHCAP,
    ITEM.VOID_STAFF,
  ],
  efrigid: [
    ITEM.SORCERERS_SHOES,
    ITEM.MALIGNANCE,
    ITEM.SHADOWFLAME,
    ITEM.ZHONYAS_HOURGLASS,
    ITEM.RABADONS_DEATHCAP,
    ITEM.VOID_STAFF,
  ],
  connie: [
    ITEM.BERSERKERS_GREAVES,
    ITEM.KRAKEN_SLAYER,
    ITEM.PHANTOM_DANCER,
    ITEM.INFINITY_EDGE,
    ITEM.LORD_DOMINIKS,
    ITEM.BLOODTHIRSTER,
  ],
  leif: [
    ITEM.PLATED_STEELCAPS,
    ITEM.THORNMAIL,
    ITEM.DEAD_MANS_PLATE,
    ITEM.SPIRIT_VISAGE,
    ITEM.BLACK_CLEAVER,
    ITEM.STRIDEBREAKER,
  ],
  yan: [
    ITEM.IONIAN_BOOTS,
    ITEM.MOONSTONE_RENEWER,
    ITEM.STAFF_OF_FLOWING_WATER,
    ITEM.MALIGNANCE,
    ITEM.ZHONYAS_HOURGLASS,
    ITEM.RABADONS_DEATHCAP,
  ],
  hogan: [
    ITEM.PLATED_STEELCAPS,
    ITEM.STRIDEBREAKER,
    ITEM.BLACK_CLEAVER,
    ITEM.DEAD_MANS_PLATE,
    ITEM.SPIRIT_VISAGE,
    ITEM.BLOODTHIRSTER,
  ],
  bolton: [
    ITEM.SORCERERS_SHOES,
    ITEM.MALIGNANCE,
    ITEM.SHADOWFLAME,
    ITEM.RABADONS_DEATHCAP,
    ITEM.VOID_STAFF,
    ITEM.ZHONYAS_HOURGLASS,
  ],
};

export function describe(i: number) {
  const item = gear[i];
  const parts = Object.entries(item.stats).map(([key, n]) => {
    const label = statLabels[key as StatKey];
    return '+' + n + (label.startsWith('%') ? '' : ' ') + label;
  });
  return parts.join(' · ') || item.activeText || '';
}

export function bonuses(items: number[], supportTier = 0): ItemStats {
  const totals = {} as ItemStats;
  for (const key of Object.keys(statLabels) as StatKey[]) totals[key] = 0;
  for (const id of items) {
    const item = gear[id];
    for (const [k, v] of Object.entries(item.stats)) totals[k as StatKey] += v ?? 0;
    // World Atlas -> Runic Compass (tier 1: 400g) -> Bounty of Worlds (tier 2: 800g)
    if (item.passive === 'worldAtlas') {
      if (supportTier >= 1) {
        totals.hp += 70;
        totals.hp5Pct += 25;
        totals.mp5Pct += 25;
        totals.gp10 += 2;
      }
      if (supportTier >= 2) {
        totals.hp += 100;
        totals.hp5Pct += 25;
        totals.mp5Pct += 25;
      }
    }
  }
  return totals;
}

export function hasPassive(items: number[], p: ItemPassive) {
  return items.some((id) => gear[id].passive === p);
}

// League of Legends sell refunds: 70% standard, 40% starter/consumables.
export function refund(i: number) {
  const item = gear[i];
  const pct = item.tier === 'starter' || item.tier === 'consumable' ? 4 : 7;
  return Math.floor((item.price * pct) / 10);
}

// Recursive LoL recipe consumption: consumes owned components or subcomponents,
// deducting their full price from the combine cost even on a 6/6 bag.
function consumeParts(parts: number[], items: number[], slots: number[]): number {
  let saved = 0;
  for (const part of parts) {
    const direct = slots.findIndex((slot) => items[slot] === part);
    if (direct >= 0) {
      slots.splice(direct, 1);
      saved += gear[part].price;
      continue;
    }
    const sub = gear[part].parts;
    if (sub) saved += consumeParts(sub, items, slots);
  }
  return saved;
}

export function purchase(items: number[], i: number) {
  const item = gear[i];
  const keptSlots = items.map((_, slot) => slot);
  const saved = item.parts ? consumeParts(item.parts, items, keptSlots) : 0;
  const remaining = keptSlots.map((slot) => items[slot]);
  const cost = Math.max(0, item.price - saved);
  const blocked =
    item.tier === 'legendary' && items.includes(i)
      ? 'Already equipped'
      : item.boots && remaining.some((id) => gear[id].boots)
        ? 'One pair of boots'
        : item.tier === 'starter' && remaining.some((id) => gear[id].tier === 'starter')
          ? 'One starter item'
          : remaining.length >= SLOTS
            ? 'Inventory full'
            : '';
  return { cost, blocked, items: [...remaining, i], keptSlots };
}

function nextSubcomponent(target: number, items: number[], gold: number): number {
  const choice = purchase(items, target);
  if (!choice.blocked && choice.cost <= gold) return target;
  const item = gear[target];
  if (!item.parts) return target;
  // Walk missing recipe components recursively and pick the most expensive affordable one,
  // or the cheapest missing basic component to show as next goal.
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
    const deeper = nextSubcomponent(part, items, gold);
    const sub = purchase(items, deeper);
    if (!sub.blocked && sub.cost <= gold) return deeper;
  }
  // Return first unblocked missing component as display target
  for (const part of missing) {
    const deeper = nextSubcomponent(part, items, gold);
    if (!purchase(items, deeper).blocked) return deeper;
  }
  return target;
}

export function recommended(
  hero: HeroId,
  items: number[],
  gold: number,
  tick = 0,
  isJungler = false,
) {
  // Opening purchase: starter item (+ potions if at match start and no legendaries yet).
  const hasCore = items.some((id) => gear[id].tier === 'legendary' || gear[id].tier === 'epic');
  const opening = openingItems(hero, isJungler);
  const starter = opening[0];
  if (!hasCore && tick < 20 * 60 && !items.some((id) => gear[id].tier === 'starter')) {
    const c = purchase(items, starter);
    if (!c.blocked) return starter;
  }
  if (!hasCore && tick < 20 * 60 && items.length < 3 && gold >= 50 && gold < 250) {
    const pots = items.filter((id) => id === ITEM.HEALTH_POTION).length;
    const wantPots = opening.length - 1;
    if (pots < wantPots && !purchase(items, ITEM.HEALTH_POTION).blocked) return ITEM.HEALTH_POTION;
  }
  for (const target of builds[hero]) {
    if (items.includes(target)) continue;
    const choice = purchase(items, target);
    if (choice.blocked === 'Already equipped' || choice.blocked === 'One pair of boots') continue;
    if (!choice.blocked && choice.cost <= gold) return target;
    const sub = nextSubcomponent(target, items, gold);
    if (!purchase(items, sub).blocked) return sub;
    if (!choice.blocked) return target;
  }
  return -1;
}
