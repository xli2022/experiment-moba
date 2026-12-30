export type HeroId = keyof typeof heroes;
export type Shape = 'line' | 'circle' | 'dash' | 'self' | 'leap';
export interface Skill {
  name: string;
  info: string;
  cooldown: number;
  mana: number;
  range: number;
  radius: number;
  shape: Shape;
  damage?: number;
  // Durations are in seconds. Healing and buffs default to the caster.
  slow?: number;
  stun?: number;
  heal?: number;
  shield?: number;
  boost?: number;
  allies?: boolean;
  finisher?: number;
}
interface Kit {
  kit: 'archer' | 'knight' | 'support' | 'assassin' | 'mage';
  icon: 'bow' | 'shield' | 'wing' | 'swords' | 'gem';
  role: string;
  health: number;
  speed: number;
  range: number;
  power: number;
  interval: number;
  skills: Skill[];
}
const archer: Kit = {
  kit: 'archer',
  icon: 'bow',
  role: 'Marksman',
  health: 810,
  speed: 6.2,
  range: 7.8,
  power: 65,
  interval: 16,
  skills: [
    {
      name: 'Piercing Shot',
      damage: 170,
      info: 'Fire through all enemies in a line for 170 damage.',
      cooldown: 4,
      mana: 30,
      range: 14,
      radius: 0.85,
      shape: 'line',
    },
    {
      name: 'Arrow Rain',
      damage: 145,
      slow: 2,
      info: 'Rain arrows on a circle for 145 damage and slow enemies for 2 seconds.',
      cooldown: 8,
      mana: 45,
      range: 11,
      radius: 4.2,
      shape: 'circle',
    },
    {
      name: 'Windstep',
      boost: 2,
      info: 'Dash toward the cursor and gain movement speed for 2 seconds.',
      cooldown: 7,
      mana: 25,
      range: 5.6,
      radius: 0.5,
      shape: 'dash',
    },
    {
      name: 'Sunstrike',
      damage: 410,
      info: 'Launch a blazing arrow through a wide line for 410 damage. Unlocks at level 3.',
      cooldown: 28,
      mana: 80,
      range: 22,
      radius: 1.9,
      shape: 'line',
    },
  ],
};
const knight: Kit = {
  kit: 'knight',
  icon: 'shield',
  role: 'Vanguard',
  health: 1110,
  speed: 6.6,
  range: 2.35,
  power: 86,
  interval: 17,
  skills: [
    {
      name: 'Crescent Blade',
      damage: 195,
      info: 'Sweep your sword in a circle for 195 damage to nearby enemies.',
      cooldown: 4,
      mana: 25,
      range: 0,
      radius: 4,
      shape: 'self',
    },
    {
      name: 'Oathkeeper',
      shield: 320,
      heal: 120,
      info: 'Gain a 320-point shield for 4 seconds and heal for 120 health.',
      cooldown: 11,
      mana: 40,
      range: 0,
      radius: 2,
      shape: 'self',
    },
    {
      name: 'Valiant Charge',
      damage: 140,
      slow: 2,
      info: 'Dash forward, dealing 140 damage and slowing enemies in your path.',
      cooldown: 7,
      mana: 35,
      range: 6.6,
      radius: 1.6,
      shape: 'dash',
    },
    {
      name: 'Daybreak',
      damage: 375,
      stun: 1.5,
      info: 'Leap and slam the ground for 375 damage, stunning enemies for 1.5 seconds. Unlocks at level 3.',
      cooldown: 28,
      mana: 75,
      range: 8,
      radius: 4.7,
      shape: 'leap',
    },
  ],
};
const support: Kit = {
  kit: 'support',
  icon: 'wing',
  role: 'Support',
  health: 860,
  speed: 6.3,
  range: 6.9,
  power: 53,
  interval: 17,
  skills: [
    {
      name: 'Heartseeker',
      info: 'Send a pulse through enemies for 135 damage and slow them for 2 seconds.',
      cooldown: 4,
      mana: 25,
      range: 12,
      radius: 1,
      shape: 'line',
      damage: 135,
      slow: 2,
    },
    {
      name: 'Lotus Bloom',
      info: 'Restore 180 health to each allied hero in the circle, including yourself.',
      cooldown: 7,
      mana: 45,
      range: 10,
      radius: 3.8,
      shape: 'circle',
      allies: true,
      heal: 180,
    },
    {
      name: 'Silk Wings',
      info: 'Give yourself and nearby allied heroes a 150-point shield for 4 seconds and a burst of speed for 2 seconds.',
      cooldown: 11,
      mana: 45,
      range: 0,
      radius: 5.5,
      shape: 'self',
      allies: true,
      shield: 150,
      boost: 2,
    },
    {
      name: 'First Light',
      info: 'Heal allied heroes for 310 and deal 235 damage to enemies in the same circle. Unlocks at level 3.',
      cooldown: 32,
      mana: 85,
      range: 10.5,
      radius: 5.2,
      shape: 'circle',
      allies: true,
      heal: 310,
      damage: 235,
    },
  ],
};
const assassin: Kit = {
  kit: 'assassin',
  icon: 'swords',
  role: 'Assassin',
  health: 910,
  speed: 7,
  range: 2.2,
  power: 78,
  interval: 14,
  skills: [
    {
      name: 'Scarlet Cut',
      info: 'Dash through foes, cutting every enemy in your path for 165 damage.',
      cooldown: 5,
      mana: 30,
      range: 6.8,
      radius: 1.3,
      shape: 'dash',
      damage: 165,
    },
    {
      name: 'Violet Mist',
      info: 'Wrap yourself in a 190-point shield for 4 seconds and gain movement speed for 3 seconds.',
      cooldown: 10,
      mana: 35,
      range: 0,
      radius: 1.8,
      shape: 'self',
      shield: 190,
      boost: 3,
    },
    {
      name: 'Ember Star',
      info: 'Throw a spinning blade that deals 125 damage and slows enemies for 2 seconds.',
      cooldown: 7,
      mana: 30,
      range: 11.5,
      radius: 0.95,
      shape: 'line',
      damage: 125,
      slow: 2,
    },
    {
      name: 'Final Crossing',
      info: 'Leap into a flurry of strikes for 290 damage. Deal 180 extra damage to foes below half health. Unlocks at level 3.',
      cooldown: 26,
      mana: 75,
      range: 8,
      radius: 3.2,
      shape: 'leap',
      damage: 290,
      finisher: 180,
    },
  ],
};
const mage: Kit = {
  kit: 'mage',
  icon: 'gem',
  role: 'Mage',
  health: 780,
  speed: 6,
  range: 7.2,
  power: 59,
  interval: 18,
  skills: [
    {
      name: 'Ice Lance',
      info: 'Pierce enemies with ice for 155 damage and slow them for 2 seconds.',
      cooldown: 4,
      mana: 30,
      range: 13,
      radius: 0.95,
      shape: 'line',
      damage: 155,
      slow: 2,
    },
    {
      name: 'Glacial Spires',
      info: 'Raise ice shards that deal 135 damage and freeze enemies in place for 1 second.',
      cooldown: 9,
      mana: 45,
      range: 10,
      radius: 3.4,
      shape: 'circle',
      damage: 135,
      stun: 1,
    },
    {
      name: 'Frost Mantle',
      info: 'Shield yourself for 230 damage for 4 seconds and slow nearby enemies for 3 seconds.',
      cooldown: 12,
      mana: 40,
      range: 0,
      radius: 4,
      shape: 'self',
      shield: 230,
      slow: 3,
    },
    {
      name: "Winter's Eye",
      info: 'Unleash a blizzard for 350 damage. Freeze enemies for 1.5 seconds and slow them for 4 seconds. Unlocks at level 3.',
      cooldown: 30,
      mana: 85,
      range: 11,
      radius: 5,
      shape: 'circle',
      damage: 350,
      stun: 1.5,
      slow: 4,
    },
  ],
};
export const heroes = {
  fee: {
    ...archer,
    name: 'Fee',
    title: 'The Wild Arrow',
    bio: 'A nimble woodland archer who strikes from afar, weaving through battle with swift volleys and precise shots.',
  },
  lancelot: {
    ...knight,
    name: 'Lancelot',
    title: 'The Dawn Guard',
    bio: 'A steadfast knight who charges into the fray, shielding himself and breaking enemy ranks with sweeping strikes.',
  },
  azura: {
    ...support,
    name: 'Azura',
    title: 'The Lotus Keeper',
    bio: 'A guardian who mends wounds with lotus blossoms and carries her allies to safety on shimmering wings.',
  },
  masamune: {
    ...assassin,
    name: 'Masamune',
    title: 'The Scarlet Shadow',
    bio: 'A swift duelist who slips through the front line and hunts wounded foes under a veil of violet mist.',
  },
  efrigid: {
    ...mage,
    name: 'Efrigid',
    title: 'The Winter Star',
    bio: 'A frost mage who locks enemies in ice and calls down a blizzard to turn a crowded fight in her favor.',
  },
};
export const heroIds = Object.keys(heroes) as HeroId[];
export const keys = ['Q', 'W', 'E', 'R'];
export const gear = [
  {
    name: 'Starsteel Blade',
    description: '+22 attack damage and stronger skills',
    price: 320,
    icon: 'sword',
  },
  { name: 'Heartwood Plate', description: '+260 maximum health', price: 300, icon: 'shield' },
  { name: 'Windrunner Boots', description: '+12% movement speed', price: 230, icon: 'wing' },
  {
    name: 'Moon Prism',
    description: '15% shorter cooldowns and +2 mana per second',
    price: 340,
    icon: 'gem',
  },
];
