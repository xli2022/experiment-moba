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
}
interface Kit {
  kit: 'archer' | 'knight';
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
  role: 'Marksman',
  health: 810,
  speed: 6.2,
  range: 7.8,
  power: 65,
  interval: 16,
  skills: [
    {
      name: 'Piercing Shot',
      info: 'Fire through all enemies in a line for 170 damage.',
      cooldown: 4,
      mana: 30,
      range: 14,
      radius: 0.85,
      shape: 'line',
    },
    {
      name: 'Arrow Rain',
      info: 'Rain arrows on a circle for 145 damage and slow enemies for 2 seconds.',
      cooldown: 8,
      mana: 45,
      range: 11,
      radius: 4.2,
      shape: 'circle',
    },
    {
      name: 'Windstep',
      info: 'Dash toward the cursor and gain movement speed for 2 seconds.',
      cooldown: 7,
      mana: 25,
      range: 5.6,
      radius: 0.5,
      shape: 'dash',
    },
    {
      name: 'Sunstrike',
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
  role: 'Vanguard',
  health: 1110,
  speed: 6.6,
  range: 2.35,
  power: 86,
  interval: 17,
  skills: [
    {
      name: 'Crescent Blade',
      info: 'Sweep your sword in a circle for 195 damage to nearby enemies.',
      cooldown: 4,
      mana: 25,
      range: 0,
      radius: 4,
      shape: 'self',
    },
    {
      name: 'Oathkeeper',
      info: 'Gain a 320-point shield for 4 seconds and heal for 120 health.',
      cooldown: 11,
      mana: 40,
      range: 0,
      radius: 2,
      shape: 'self',
    },
    {
      name: 'Valiant Charge',
      info: 'Dash forward, dealing 140 damage and slowing enemies in your path.',
      cooldown: 7,
      mana: 35,
      range: 6.6,
      radius: 1.6,
      shape: 'dash',
    },
    {
      name: 'Daybreak',
      info: 'Leap and slam the ground for 375 damage, stunning enemies for 1.5 seconds. Unlocks at level 3.',
      cooldown: 28,
      mana: 75,
      range: 8,
      radius: 4.7,
      shape: 'leap',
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
