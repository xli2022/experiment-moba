import { HZ } from '../game/commands';
import type { Game, Unit } from '../game/game';
import { heroes, type HeroId } from '../game/heroes';
import { clamp, near, type Point } from '../game/map';
import type { regions } from './soundBank';
import type { VoiceCue } from './heroVoice';
import type { Animation } from '../render/impacts';

export type SoundId = keyof typeof regions;
export type Travel = { pan: number; seconds: number };
// Keep each release addressable by the same index as its key on the hotbar.
export const abilities = {
  fee: ['focus', 'volley', 'hawk', 'arrow'],
  lancelot: ['draw', 'guard', 'whirl', 'justice'],
  azura: ['note', 'lotus', 'beat', 'encore'],
  masamune: ['knives', 'shroud', 'star', 'dash'],
  efrigid: ['shard', 'ring', 'claw', 'tomb'],
  connie: ['focus', 'dash', 'star', 'arrow'],
  leif: ['claw', 'shroud', 'whirl', 'tomb'],
  yan: ['note', 'blink', 'lotus', 'summon'],
  hogan: ['star', 'guard', 'justice', 'execute'],
  bolton: ['charge', 'rise', 'shard', 'arrow'],
} as const satisfies Record<HeroId, readonly [SoundId, SoundId, SoundId, SoundId]>;
const attacks: Record<HeroId, SoundId> = {
  fee: 'bow',
  lancelot: 'steel',
  azura: 'spark',
  masamune: 'slice',
  efrigid: 'icicle',
  connie: 'bow',
  leif: 'steel',
  yan: 'spark',
  hogan: 'slice',
  bolton: 'icicle',
};
export type PlaySound = (
  id: SoundId,
  gain: number,
  pan: number,
  pitch: number,
  travel?: Travel,
) => void;

function release(g: Game, e: Animation, hero: HeroId): SoundId {
  if (e.landing) {
    if (hero === 'azura') return 'flower';
    if (hero === 'bolton') return 'smite';
    if (hero === 'connie') return e.value === 1 ? 'hit' : 'sunder';
    if (hero === 'leif') return 'sunder';
    if (hero === 'yan') return 'flower';
  }
  if (hero === 'bolton' && e.value === 0 && !e.primaryCast) return 'smite';
  if (hero === 'bolton' && e.value === 3 && !e.primaryCast) return 'charge';
  if (hero === 'masamune') {
    if (e.value === 2 && e.to !== e.from) return 'return';
    if (e.value === 3 && !g.get(e.from)?.r2Until) return 'execute';
  }
  if (hero === 'efrigid' && e.value === 2 && near(e.a, e.b, 1)) return 'blink';
  return abilities[hero][e.value];
}

// Match feedback follows simulation ticks, including between rendered frames.
// Keep the listener with the camera, but always acknowledge the player's inputs.
export class CombatSound {
  private danger = false;
  private recalling = false;
  private lastImpact = -10;
  private moving = false;
  private nextLine = 0;
  private nextMove = 0;
  private nextCast = 0;

  tick(
    g: Game,
    player: Unit | undefined,
    events: readonly Animation[],
    center: Point,
    play: PlaySound,
  ) {
    // Acknowledge a new route or key press once, ignoring displacement by other units.
    const moving = !!(
      player?.alive &&
      (player.path.length || player.walk.x || player.walk.z) &&
      (player.vx || player.vz)
    );
    const quiet = g.tick >= this.nextLine;
    let line: VoiceCue | undefined;
    if (moving && !this.moving && quiet && g.tick >= this.nextMove) line = 'move';
    this.moving = moving;
    const emit = (
      id: SoundId,
      where: Point,
      volume: number,
      mine: boolean,
      pitch = 1,
      travel?: Travel,
    ) => {
      const dx = (where.x - center.x) / 1500;
      const d = Math.hypot(dx, (where.z - center.z) / 1300);
      const fade = mine ? 1 : Math.max(0, 1 - d * 0.59) ** 1.4;
      if (fade < 0.05) return;
      play(id, volume * fade, clamp(dx, 0.86) * (mine ? 0.56 : 1), pitch, travel);
    };
    // Windup is intentionally short and quiet. The real release only plays if
    // the cast succeeds. No wall-clock timers survive an interrupt or pause.
    for (const u of g.heroes) {
      if (u.attackAt !== g.tick || u.casting?.index !== 3 || (player && !g.visible(player.team, u)))
        continue;
      const id =
        u.hero === 'lancelot' || u.hero === 'leif'
          ? 'charge'
          : u.hero === 'efrigid'
            ? 'freeze'
            : u.hero === 'azura'
              ? 'rise'
              : undefined;
      if (id) emit(id, u, u === player ? 0.56 : 0.31, u === player);
    }
    for (const e of events) {
      if (e.start !== g.tick) continue;
      const mine = e.from === player?.id,
        incoming = e.to === player?.id;
      const gain = !player ? 0.48 : mine ? 1 : e.ally ? 0.37 : 0.61;
      const pitch = 1 + 0.035 * Math.sin(g.tick * 2.37 + e.from * 6.34);
      if (e.kind === 'cast' && e.hero) {
        const at =
          (e.landing && !(e.hero === 'leif' && e.value === 3)) ||
          (e.value === 3 && (e.hero === 'lancelot' || e.hero === 'efrigid'))
            ? e.b
            : e.a;
        const id = release(g, e, e.hero);
        // Ultimates can interrupt routine lines. Echoes and recasts keep their effects.
        if (
          mine &&
          player?.alive &&
          e.primaryCast &&
          (e.value === 3 || (quiet && g.tick >= this.nextCast))
        )
          line = 'cast';
        // Follow the horizontal component of the actual flight. Limit the
        // stereo movement of global shots to the first part of their path.
        const speed = heroes[e.hero].skills[e.value].projectile;
        const dx = e.b.x - e.a.x,
          dz = e.b.z - e.a.z;
        const distance = Math.hypot(dx, dz);
        let travel: Travel | undefined;
        if (speed && distance > 0 && !e.landing && id !== 'return') {
          const seconds = Math.min(0.62, distance / speed);
          const x = e.a.x + (dx * seconds * speed) / distance;
          travel = { seconds, pan: clamp((x - center.x) / 1500, 0.78) };
        }
        emit(id, at, gain, mine, pitch, travel);
      } else if (e.kind === 'attack') {
        if (e.hero) emit(e.flurry ? 'flurry' : attacks[e.hero], e.a, gain * 0.63, mine, pitch);
        else if (e.source === 'tower' && (!player || g.hasVision(player.team, e.a)))
          emit('tower', e.a, incoming ? 0.59 : 0.3, false, pitch);
      } else if (e.kind === 'hit' && (incoming || mine) && g.tick - this.lastImpact >= 2) {
        this.lastImpact = g.tick;
        const id = incoming
          ? 'hurt'
          : e.crit
            ? 'critical'
            : e.hero === 'efrigid' || (e.hero === 'fee' && e.dmgType === 'magic')
              ? 'iceBreak'
              : 'hit';
        emit(id, e.b, 0.24 + Math.min(0.39, e.value / 580), true, pitch);
      } else if (e.kind === 'heal' && incoming && e.value > 40) emit('restore', e.b, 0.37, true);
      else if (e.kind === 'smite') emit('smite', e.b, gain, mine);
      else if (e.kind === 'fall') {
        if (e.victim === 'hero' && (mine || incoming)) {
          play(incoming ? 'death' : 'kill', 1, 0, 1);
          if (incoming) line = 'death';
          else if (player?.alive && quiet) line = 'kill';
        } else if (e.victim === 'tower' || e.victim === 'core' || e.victim === 'inhibitor')
          emit('sunder', e.b, 0.9, mine);
      } else if (mine && (e.kind === 'spawn' || e.kind === 'recall')) {
        play(e.kind === 'spawn' ? 'summon' : 'arrive', 0.78, 0, 1);
        if (e.kind === 'spawn') line = 'select';
      }
    }
    // Judgment pulses are separate damage ticks. Cancelling stops the next sweep.
    for (const e of g.effects) {
      if (e.kind !== 'spin') continue;
      const u = g.get(e.from);
      if (u && (!player || g.visible(player.team, u)))
        emit('spin', u, u === player ? 0.6 : 0.29, u === player, 1 + 0.07 * Math.sin(g.tick));
    }
    if (!player) return;
    const danger = g.towers.some((t) => t.targeting(player));
    if (danger && !this.danger) play('alarm', 0.83, 0, 1);
    this.danger = danger;
    if (player.recall && (!this.recalling || player.recall % HZ === 0))
      play('recall', 0.42, 0, 1.42 - (0.55 * player.recall) / player.recallDuration);
    this.recalling = player.recall > 0;
    if (line) this.nextLine = g.tick + 4 * HZ;
    if (line === 'move') this.nextMove = g.tick + 24 * HZ;
    if (line === 'cast') this.nextCast = g.tick + 14 * HZ;
    return line;
  }
}
