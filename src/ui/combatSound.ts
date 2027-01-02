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
  connie: ['rapidFire', 'rocket', 'fuse', 'buster'],
  leif: ['fissure', 'bellows', 'searingCharge', 'forgeHorn'],
  yan: ['timeBomb', 'rewind', 'warp', 'chronoshift'],
  hogan: ['undertow', 'brace', 'cleave', 'ragnarok'],
  bolton: ['pulseCharge', 'eye', 'orb', 'artillery'],
} as const satisfies Record<HeroId, readonly [SoundId, SoundId, SoundId, SoundId]>;
export const attacks: Record<HeroId, SoundId> = {
  fee: 'bow',
  lancelot: 'steel',
  azura: 'spark',
  masamune: 'slice',
  efrigid: 'icicle',
  connie: 'cannon',
  leif: 'hammer',
  yan: 'pendulum',
  hogan: 'chop',
  bolton: 'bolt',
};
export type PlaySound = (
  id: SoundId,
  gain: number,
  pan: number,
  pitch: number,
  travel?: Travel,
  distance?: number,
) => void;

function release(g: Game, e: Animation, hero: HeroId): SoundId {
  if (e.landing) {
    if (hero === 'azura') return 'flower';
    if (hero === 'bolton') return 'lightning';
    if (hero === 'connie') return e.value === 1 ? 'touchdown' : 'detonate';
    if (hero === 'leif') return 'ramCrash';
    if (hero === 'yan') return 'timeBurst';
  }
  if (hero === 'bolton' && e.value === 0 && !e.primaryCast) return 'pulseBeam';
  if (hero === 'bolton' && e.value === 3 && !e.primaryCast) return 'barrage';
  if (hero === 'leif' && e.value === 3 && !e.primaryCast) return 'searingCharge';
  if (hero === 'masamune') {
    if (e.value === 2 && e.to !== e.from) return 'return';
    if (e.value === 3 && !g.get(e.from)?.r2Until) return 'execute';
  }
  if (hero === 'efrigid' && e.value === 2 && near(e.a, e.b, 1)) return 'blink';
  if (hero === 'efrigid' && e.value === 1 && !e.primaryCast) return 'iceBreak';
  return abilities[hero][e.value];
}

type Contact = 'dealt' | 'received' | 'nearby';
type Impact = { id: SoundId; at: Point; gain: number; pitch: number; distance: number };
const contacts: Contact[] = ['dealt', 'received', 'nearby'];
const pitchFor = (tick: number, source: number) =>
  1 + 0.035 * Math.sin(tick * 2.37 + source * 6.34);
const distanceTo = (p: Point, center: Point) =>
  Math.hypot((p.x - center.x) / 1500, (p.z - center.z) / 1300);
const attenuation = (d: number) => Math.max(0, 1 - d * 0.59) ** 1.4;

// Follow the horizontal component of the flight, limiting global shots to
// their first stretch. The forge ram travels *towards* Leif until redirected.
function castTravel(e: Animation, id: SoundId, center: Point): Travel | undefined {
  if (!e.hero || id === 'return') return;
  const ram = e.hero === 'leif' && e.value === 3;
  if (e.landing !== ram) return;
  const speed = ram ? 1650 : heroes[e.hero].skills[e.value].projectile;
  if (!speed) return;
  const dx = e.b.x - e.a.x;
  const distance = Math.hypot(dx, e.b.z - e.a.z);
  if (!distance) return;
  const seconds = Math.min(0.62, distance / speed);
  const x = e.a.x + (dx * seconds * speed) / distance;
  return { seconds, pan: clamp((x - center.x) / 1500, 0.78) };
}

function contactSound(e: Animation, incoming: boolean): SoundId {
  if (e.visibleSource && e.source === 'minion' && e.victim === 'hero') return 'pierce';
  if (incoming) return 'hurt';
  if (e.victim === 'tower' || e.victim === 'inhibitor' || e.victim === 'core') return 'stoneHit';
  if (e.crit) return 'critical';
  if (e.visibleSource && (e.hero === 'efrigid' || (e.hero === 'fee' && e.dmgType === 'magic')))
    return 'iceBreak';
  if (e.visibleSource && e.hero === 'fee') return 'pierce';
  return e.dmgType === 'magic' ? 'magicHit' : 'hit';
}

function contactGain(e: Animation, key: Contact, observer: boolean) {
  const strength = 0.18 + Math.min(0.5, e.value / 500);
  const weight = e.source === 'minion' ? 0.42 : e.crit ? 1.34 : e.victim === 'minion' ? 0.5 : 1;
  return strength * weight * (key !== 'nearby' ? 1 : observer ? 0.86 : 0.5);
}

// Match feedback follows simulation ticks, including between rendered frames.
// Keep the listener with the camera, but always acknowledge the player's inputs.
export class CombatSound {
  private danger = false;
  private restrained = false;
  private recalling = false;
  private nextContact = { dealt: 0, received: 0, nearby: 0 };
  private nextTroop = 0;
  private nextMonster = 0;
  private nextCoin = 0;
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
      const d = mine ? 0 : distanceTo(where, center);
      const gain = volume * attenuation(d);
      if (gain < 0.032) return false;
      play(id, gain, clamp(dx, 0.86) * (mine ? 0.56 : 1), pitch, travel, d);
      return true;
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
    const impacts: Partial<Record<Contact, Impact>> = {};
    let troop: Animation | undefined;
    let troopDistance = 1;
    for (const e of events) {
      if (e.start !== g.tick) continue;
      const mine = e.from === player?.id,
        incoming = e.to === player?.id;
      const gain = !player ? 0.71 : mine ? 1 : e.ally ? 0.42 : 0.67;
      const pitch = pitchFor(g.tick, e.from);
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
        const travel = castTravel(e, id, center);
        const echo = e.hero === 'azura' && !e.landing && !e.primaryCast;
        const accent = echo ? 0.74 : e.value === 3 && e.primaryCast ? 1.13 : 1;
        emit(id, at, gain * accent, mine, pitch * (echo ? 1.08 : 1), travel);
      } else if (e.kind === 'attack') {
        const travel =
          e.value && e.visibleTarget
            ? { seconds: e.value / HZ, pan: clamp((e.b.x - center.x) / 1500, 0.8) }
            : undefined;
        if (e.hero)
          emit(e.flurry ? 'flurry' : attacks[e.hero], e.a, gain * 0.62, mine, pitch, travel);
        else if (e.source === 'tower' && (!player || g.hasVision(player.team, e.a)))
          emit('tower', e.a, incoming ? 0.78 : 0.46, false, pitch, travel);
        else if (e.monster && g.tick >= this.nextMonster) {
          const drake = e.monster === 'drake' || e.monster === 'elder';
          const id = drake ? 'dragonFire' : e.monster === 'baron' ? 'acid' : 'maul';
          const heavy = e.monster === 'herald' || e.monster === 'blue' || e.monster === 'red';
          if (
            emit(id, e.a, id === 'maul' ? 0.34 : 0.66, false, heavy ? pitch * 0.8 : pitch, travel)
          )
            this.nextMonster = g.tick + 4;
        } else if (e.source === 'minion' && g.tick >= this.nextTroop) {
          const d = distanceTo(e.a, center);
          if (d < troopDistance) {
            troopDistance = d;
            troop = e;
          }
        }
      } else if (e.kind === 'hit' && e.value > 0 && e.visibleTarget) {
        // Resolve simultaneous contacts together. A splash hitting a wave
        // mustn't bury a hero crit, or silence a return hit on the player.
        const key = incoming ? 'received' : mine ? 'dealt' : 'nearby';
        if (key === 'nearby' && !e.hero && e.victim !== 'hero') continue;
        if (g.tick < this.nextContact[key] && !e.crit && e.value < 150) continue;
        const distance = key === 'nearby' ? distanceTo(e.b, center) : 0;
        const loudness = contactGain(e, key, !player) * attenuation(distance);
        if (loudness < 0.04 || loudness <= (impacts[key]?.gain ?? 0)) continue;
        impacts[key] = {
          id: contactSound(e, incoming),
          at: e.b,
          gain: loudness,
          pitch: e.source === 'minion' ? pitch * 1.14 : pitch,
          distance,
        };
      } else if (
        e.kind === 'gold' &&
        mine &&
        (e.victim === 'minion' || e.victim === 'monster') &&
        g.tick >= this.nextCoin
      ) {
        play('coin', 0.32, 0, e.value >= 60 ? 1.08 : 1);
        this.nextCoin = g.tick + 4;
      } else if (e.kind === 'plate' || e.kind === 'heraldCharge') {
        emit(e.kind === 'heraldCharge' ? 'ramCrash' : 'plate', e.b, 0.67, mine, pitch);
      } else if (e.kind === 'stasis' && e.visibleTarget) {
        const tomb =
          e.hero === 'efrigid' &&
          events.some(
            (c) => c.start === g.tick && c.kind === 'cast' && c.from === e.to && c.value === 3,
          );
        if (!tomb) emit('stasis', e.b, 0.58, incoming);
      } else if (e.kind === 'heal' && e.visibleTarget) {
        if (e.revive) emit('revive', e.b, 0.91, incoming);
        else if (e.value > 40 && (incoming || mine || e.value >= 120))
          emit('restore', e.b, incoming ? 0.43 : 0.29, incoming, pitch);
      } else if (e.kind === 'smite') emit('smite', e.b, gain, mine);
      else if (e.kind === 'fall') {
        if (e.victim === 'hero' && (mine || incoming)) {
          play(incoming ? 'death' : 'kill', 1, 0, 1);
          if (incoming) line = 'death';
          else if (player?.alive && quiet) line = 'kill';
        } else if (e.victim === 'hero' && e.visibleTarget)
          emit('fallen', e.b, player ? 0.55 : 0.83, false, pitch);
        else if (e.victim === 'tower' || e.victim === 'core' || e.victim === 'inhibitor')
          emit('sunder', e.b, 0.9, mine);
      } else if (mine && (e.kind === 'spawn' || e.kind === 'recall')) {
        play(e.kind === 'spawn' ? 'summon' : 'arrive', 0.78, 0, 1);
        if (e.kind === 'spawn') line = 'select';
      }
    }
    if (troop) {
      const heavy = g.get(troop.from)?.troop === 'siege';
      const pitch = pitchFor(g.tick, troop.from);
      emit(
        troop.value ? 'dart' : 'clash',
        troop.a,
        heavy ? 0.18 : 0.105,
        false,
        heavy ? pitch * 0.68 : pitch,
      );
      this.nextTroop = g.tick + 4 + (troop.from % 3);
    }
    for (const key of contacts) {
      const hit = impacts[key];
      if (!hit) continue;
      this.nextContact[key] = g.tick + (key === 'nearby' ? 3 : 2);
      const pan = clamp((hit.at.x - center.x) / 1500, key === 'nearby' ? 0.86 : 0.48);
      play(hit.id, hit.gain, pan, hit.pitch, undefined, hit.distance);
    }
    // Judgment pulses are separate damage ticks. Cancelling stops the next sweep.
    for (const e of g.effects) {
      if (e.kind !== 'spin') continue;
      const u = g.get(e.from);
      if (u && (!player || g.visible(player.team, u)))
        emit('spin', u, u === player ? 0.6 : 0.29, u === player, 1 + 0.07 * Math.sin(g.tick));
    }
    if (!player) return;
    const restrained = player.alive && !!(player.stun || player.root || player.charm);
    if (restrained && !this.restrained) play('bind', 0.52, 0, 1);
    this.restrained = restrained;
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
