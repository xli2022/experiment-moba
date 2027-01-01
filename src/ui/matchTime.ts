import { HZ } from '../game/commands';

export const clock = (tick: number) =>
  [Math.floor(tick / HZ / 60), Math.floor(tick / HZ) % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
