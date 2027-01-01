import { HZ } from './commands';
import { pt } from './map';
import type { Unit } from './units';

export const NEUTRAL_TEAM = 2;

// Exact League of Legends Summoner's Rift neutral camp timings
export const CAMP_SPAWN_TICK = 90 * HZ; // 1:30 Buffs, Wolves, Raptors, Krugs
export const GROMP_SPAWN_TICK = 102 * HZ; // 1:42 Gromp
export const SCUTTLE_SPAWN_TICK = 210 * HZ; // 3:30 Rift Scuttler
export const DRAGON_SPAWN_TICK = 300 * HZ; // 5:00 First Elemental Drake
export const HERALD_SPAWN_TICK = 14 * 60 * HZ; // 14:00 Rift Herald
export const HERALD_DESPAWN_TICK = (19 * 60 + 45) * HZ; // 19:45 Herald despawns for Baron
export const BARON_SPAWN_TICK = 20 * 60 * HZ; // 20:00 Baron Nashor

export const CAMP_RESPAWN = 135 * HZ; // 2:15 standard camps
export const BUFF_RESPAWN = 300 * HZ; // 5:00 Blue & Red Sentinels
export const SCUTTLE_RESPAWN = 150 * HZ; // 2:30 Rift Scuttler
export const DRAGON_RESPAWN = 300 * HZ; // 5:00 Elemental Drakes
export const ELDER_RESPAWN = 360 * HZ; // 6:00 Elder Dragon
export const BARON_RESPAWN = 360 * HZ; // 6:00 Baron Nashor

export const BLUE_BUFF_TICKS = 120 * HZ; // 2:00 Crest of Insight
export const RED_BUFF_TICKS = 120 * HZ; // 2:00 Crest of Cinders
export const BARON_BUFF_TICKS = 180 * HZ; // 3:00 Hand of Baron
export const ELDER_BUFF_TICKS = 150 * HZ; // 2:30 Aspect of the Dragon
export const SHRINE_DURATION = 90 * HZ; // 1:30 Scuttle Speed Shrine

export const SMITE_RANGE = 500;
export const SMITE_CD = 15 * HZ; // 15s between charges
export const SMITE_RECHARGE = 90 * HZ; // 90s per charge (max 2)

export type DrakeElement = 'infernal' | 'mountain' | 'ocean' | 'cloud';
export const DRAKE_CYCLE: DrakeElement[] = ['infernal', 'mountain', 'ocean', 'cloud'];

export type MonsterKind =
  | 'blue'
  | 'red'
  | 'gromp'
  | 'wolfLarge'
  | 'wolf'
  | 'raptorLarge'
  | 'raptor'
  | 'krugLarge'
  | 'krugMed'
  | 'krugMini'
  | 'scuttle'
  | 'drake'
  | 'elder'
  | 'herald'
  | 'baron';

export interface MonsterSpec {
  name: string;
  hp: number;
  hpPerLvl: number;
  ad: number;
  adPerLvl: number;
  armor: number;
  mr: number;
  range: number;
  as: number;
  ms: number;
  projectile: number;
  radius: number;
  pathRadius: number;
  gold: number;
  xp: number;
  large: boolean;
  epic?: boolean;
  passive?: boolean; // Scuttle Crab flees instead of fighting back
}

export const monsters: Record<MonsterKind, MonsterSpec> = {
  blue: {
    name: 'Blue Sentinel',
    hp: 2300,
    hpPerLvl: 180,
    ad: 66,
    adPerLvl: 8,
    armor: 20,
    mr: 20,
    range: 175,
    as: 0.493,
    ms: 300,
    projectile: 0,
    radius: 85,
    pathRadius: 46,
    gold: 90,
    xp: 115,
    large: true,
  },
  red: {
    name: 'Red Brambleback',
    hp: 2300,
    hpPerLvl: 180,
    ad: 66,
    adPerLvl: 8,
    armor: 20,
    mr: 20,
    range: 175,
    as: 0.6,
    ms: 300,
    projectile: 0,
    radius: 85,
    pathRadius: 46,
    gold: 90,
    xp: 115,
    large: true,
  },
  gromp: {
    name: 'Gromp',
    hp: 2050,
    hpPerLvl: 165,
    ad: 70,
    adPerLvl: 7,
    armor: 20,
    mr: 20,
    range: 275,
    as: 0.625,
    ms: 330,
    projectile: 1100,
    radius: 76,
    pathRadius: 42,
    gold: 80,
    xp: 135,
    large: true,
  },
  wolfLarge: {
    name: 'Greater Murk Wolf',
    hp: 1600,
    hpPerLvl: 125,
    ad: 30,
    adPerLvl: 4,
    armor: 20,
    mr: 20,
    range: 150,
    as: 0.625,
    ms: 400,
    projectile: 0,
    radius: 66,
    pathRadius: 36,
    gold: 55,
    xp: 65,
    large: true,
  },
  wolf: {
    name: 'Murk Wolf',
    hp: 630,
    hpPerLvl: 55,
    ad: 16,
    adPerLvl: 2,
    armor: 10,
    mr: 10,
    range: 135,
    as: 0.625,
    ms: 400,
    projectile: 0,
    radius: 44,
    pathRadius: 24,
    gold: 15,
    xp: 25,
    large: false,
  },
  raptorLarge: {
    name: 'Crimson Raptor',
    hp: 1200,
    hpPerLvl: 105,
    ad: 17,
    adPerLvl: 3,
    armor: 20,
    mr: 20,
    range: 160,
    as: 0.667,
    ms: 400,
    projectile: 0,
    radius: 62,
    pathRadius: 34,
    gold: 35,
    xp: 45,
    large: true,
  },
  raptor: {
    name: 'Raptor',
    hp: 500,
    hpPerLvl: 45,
    ad: 13,
    adPerLvl: 2,
    armor: 10,
    mr: 10,
    range: 135,
    as: 0.667,
    ms: 400,
    projectile: 0,
    radius: 40,
    pathRadius: 22,
    gold: 10,
    xp: 14,
    large: false,
  },
  krugLarge: {
    name: 'Ancient Krug',
    hp: 1350,
    hpPerLvl: 110,
    ad: 57,
    adPerLvl: 6,
    armor: 20,
    mr: 20,
    range: 150,
    as: 0.613,
    ms: 285,
    projectile: 0,
    radius: 70,
    pathRadius: 38,
    gold: 45,
    xp: 60,
    large: true,
  },
  krugMed: {
    name: 'Krug',
    hp: 650,
    hpPerLvl: 55,
    ad: 20,
    adPerLvl: 3,
    armor: 15,
    mr: 15,
    range: 135,
    as: 0.625,
    ms: 300,
    projectile: 0,
    radius: 48,
    pathRadius: 26,
    gold: 30,
    xp: 35,
    large: false,
  },
  krugMini: {
    name: 'Mini Krug',
    hp: 180,
    hpPerLvl: 18,
    ad: 10,
    adPerLvl: 1,
    armor: 10,
    mr: 10,
    range: 120,
    as: 0.625,
    ms: 335,
    projectile: 0,
    radius: 34,
    pathRadius: 20,
    gold: 14,
    xp: 18,
    large: false,
  },
  scuttle: {
    name: 'Rift Scuttler',
    hp: 1550,
    hpPerLvl: 120,
    ad: 0,
    adPerLvl: 0,
    armor: 20,
    mr: 20,
    range: 0,
    as: 0.5,
    ms: 270,
    projectile: 0,
    radius: 56,
    pathRadius: 32,
    gold: 55,
    xp: 115,
    large: true,
    passive: true,
  },
  drake: {
    name: 'Elemental Drake',
    hp: 5730,
    hpPerLvl: 240,
    ad: 100,
    adPerLvl: 9,
    armor: 21,
    mr: 30,
    range: 500,
    as: 0.5,
    ms: 330,
    projectile: 1300,
    radius: 115,
    pathRadius: 56,
    gold: 25,
    xp: 150,
    large: true,
    epic: true,
  },
  elder: {
    name: 'Elder Dragon',
    hp: 13650,
    hpPerLvl: 320,
    ad: 150,
    adPerLvl: 12,
    armor: 120,
    mr: 70,
    range: 500,
    as: 0.5,
    ms: 330,
    projectile: 1400,
    radius: 130,
    pathRadius: 62,
    gold: 100,
    xp: 350,
    large: true,
    epic: true,
  },
  herald: {
    name: 'Rift Herald',
    hp: 7125,
    hpPerLvl: 260,
    ad: 100,
    adPerLvl: 9,
    armor: 60,
    mr: 50,
    range: 220,
    as: 0.5,
    ms: 325,
    projectile: 0,
    radius: 110,
    pathRadius: 56,
    gold: 200,
    xp: 200,
    large: true,
    epic: true,
  },
  baron: {
    name: 'Baron Nashor',
    hp: 11400,
    hpPerLvl: 340,
    ad: 175,
    adPerLvl: 12,
    armor: 120,
    mr: 70,
    range: 950,
    as: 0.625,
    ms: 0, // Immobile boss anchored inside Baron Pit!
    projectile: 1500,
    radius: 135,
    pathRadius: 68,
    gold: 300,
    xp: 600,
    large: true,
    epic: true,
  },
};

export type CampType =
  'blue' | 'red' | 'gromp' | 'wolves' | 'raptors' | 'krugs' | 'scuttle' | 'dragon' | 'baron';

export interface CampDef {
  id: number;
  type: CampType;
  side: 0 | 1 | 2; // 0=Blue jungle, 1=Red jungle, 2=River/Epic
  x: number;
  z: number;
  leash: number;
  firstSpawn: number;
  respawn: number;
  epic: boolean;
  buff: boolean;
  pack: [MonsterKind, number, number][];
}

// 16 Summoner's Rift neutral camps (6 Blue jungle + 6 exact 180-deg mirrored Red jungle + 2 Scuttles + Dragon Pit + Baron Pit).
// Matches exact Riot Summoner's Rift coordinates (0..14800 shifted by -7400, Y-flipped to +z = south).
const blueJungle: Omit<CampDef, 'id'>[] = [
  {
    type: 'blue',
    side: 0,
    x: -3530,
    z: -500,
    leash: 650,
    firstSpawn: CAMP_SPAWN_TICK,
    respawn: BUFF_RESPAWN,
    epic: false,
    buff: true,
    pack: [['blue', 0, 0]],
  },
  {
    type: 'gromp',
    side: 0,
    x: -5060,
    z: -1020,
    leash: 620,
    firstSpawn: GROMP_SPAWN_TICK,
    respawn: CAMP_RESPAWN,
    epic: false,
    buff: false,
    pack: [['gromp', 0, 0]],
  },
  {
    type: 'wolves',
    side: 0,
    x: -3620,
    z: 960,
    leash: 650,
    firstSpawn: CAMP_SPAWN_TICK,
    respawn: CAMP_RESPAWN,
    epic: false,
    buff: false,
    pack: [
      ['wolfLarge', 0, 0],
      ['wolf', -105, 85],
      ['wolf', 105, 85],
    ],
  },
  {
    type: 'raptors',
    side: 0,
    x: -400,
    z: 2000,
    leash: 650,
    firstSpawn: CAMP_SPAWN_TICK,
    respawn: CAMP_RESPAWN,
    epic: false,
    buff: false,
    pack: [
      ['raptorLarge', 0, 0],
      ['raptor', -95, -55],
      ['raptor', 95, -55],
      ['raptor', -115, 70],
      ['raptor', 0, 105],
      ['raptor', 115, 70],
    ],
  },
  {
    type: 'red',
    side: 0,
    x: 360,
    z: 3380,
    leash: 650,
    firstSpawn: CAMP_SPAWN_TICK,
    respawn: BUFF_RESPAWN,
    epic: false,
    buff: true,
    pack: [['red', 0, 0]],
  },
  {
    type: 'krugs',
    side: 0,
    x: 960,
    z: 4660,
    leash: 650,
    firstSpawn: CAMP_SPAWN_TICK,
    respawn: CAMP_RESPAWN,
    epic: false,
    buff: false,
    pack: [
      ['krugLarge', -45, 0],
      ['krugMed', 95, 45],
    ],
  },
];

const redJungle: Omit<CampDef, 'id'>[] = blueJungle.map((c) => ({
  ...c,
  side: 1,
  x: -c.x,
  z: -c.z,
  pack: c.pack.map(([kind, ox, oz]) => [kind, -ox, -oz]),
}));

const riverCamps: Omit<CampDef, 'id'>[] = [
  {
    type: 'scuttle',
    side: 2,
    x: -3150,
    z: -2250,
    leash: 1100,
    firstSpawn: SCUTTLE_SPAWN_TICK,
    respawn: SCUTTLE_RESPAWN,
    epic: false,
    buff: false,
    pack: [['scuttle', 0, 0]],
  },
  {
    type: 'scuttle',
    side: 2,
    x: 3150,
    z: 2250,
    leash: 1100,
    firstSpawn: SCUTTLE_SPAWN_TICK,
    respawn: SCUTTLE_RESPAWN,
    epic: false,
    buff: false,
    pack: [['scuttle', 0, 0]],
  },
  {
    type: 'dragon',
    side: 2,
    x: 2460,
    z: 2980,
    leash: 800,
    firstSpawn: DRAGON_SPAWN_TICK,
    respawn: DRAGON_RESPAWN,
    epic: true,
    buff: true,
    pack: [['drake', 0, 0]],
  },
  {
    type: 'baron',
    side: 2,
    x: -2460,
    z: -2980,
    leash: 820,
    firstSpawn: HERALD_SPAWN_TICK,
    respawn: BARON_RESPAWN,
    epic: true,
    buff: true,
    pack: [['herald', 0, 0]],
  },
];

export const campDefs: CampDef[] = [...blueJungle, ...redJungle, ...riverCamps].map((c, id) => ({
  ...c,
  id,
}));

export const DRAGON_PIT = pt(2460, 2980);
export const BARON_PIT = pt(-2460, -2980);

export interface CampState {
  id: number;
  type: CampType;
  side: 0 | 1 | 2;
  x: number;
  z: number;
  leash: number;
  epic: boolean;
  buff: boolean;
  spawned: boolean;
  respawnAt: number;
  aliveIds: number[];
  element: DrakeElement;
  stage: 'herald' | 'baron' | 'drake' | 'elder' | 'standard';
}

export function smiteDamage(u: Unit, tick: number): number {
  if (u.jungleCamps >= 8 || tick >= 18 * 60 * HZ) return 1200;
  if (u.jungleCamps >= 4 || tick >= 10 * 60 * HZ) return 900;
  return 600;
}

export function drakeLabel(el: DrakeElement): string {
  return el === 'infernal'
    ? 'Infernal Drake'
    : el === 'mountain'
      ? 'Mountain Drake'
      : el === 'ocean'
        ? 'Ocean Drake'
        : 'Cloud Drake';
}
