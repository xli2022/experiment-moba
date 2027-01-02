import bankUrl from '../../assets/audio/battle.mp3';
import voiceUrl from '../../assets/audio/hero-voices.mp3';
import commentaryUrl from '../../assets/audio/commentary.mp3';
import analystUrl from '../../assets/audio/commentary-analyst.mp3';
import playsUrl from '../../assets/audio/commentary-plays.mp3';
import liveUrl from '../../assets/audio/commentary-live.mp3';
import type { Track, RecordedCall } from './spoken';
import mapUrl from '../../assets/audio/world1-map.mp3';
import battleUrl from '../../assets/audio/world1-battle.mp3';
import type { HeroId } from '../game/heroes';
import type { SoundId, PlaySound, Travel } from './combatSound';
import { nextLine, type VoiceCue } from './heroVoice';
import { readPreference, savePreference } from './preferences';
import { regions, sampleRate, variations } from './soundBank';
import { voiceRate } from './voiceBank';

export let muted = readPreference('veilfall-muted') === 'true';
let context: AudioContext | undefined;
let mixer: Mixer | undefined;

// Load independently. A late download can only play the most recent request
// for that bank, and clearing it on a scene change cancels that request too.
class Bank {
  buffer?: AudioBuffer;
  private loading?: AbortController;
  private pending?: (buffer: AudioBuffer) => void;
  constructor(private url: string) {}

  get loadingOrReady() {
    return !!this.loading || !!this.buffer;
  }

  async load(ctx: BaseAudioContext) {
    if (this.loading || this.buffer) return;
    this.loading = new AbortController();
    try {
      const response = await fetch(this.url, { signal: this.loading.signal });
      if (!response.ok) return;
      this.buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      this.pending?.(this.buffer);
    } catch {
      // The other banks still work. Retry this one on the next gesture.
    } finally {
      this.pending = undefined;
      this.loading = undefined;
    }
  }

  play(run: (buffer: AudioBuffer) => void) {
    if (this.buffer) run(this.buffer);
    else if (this.loading) this.pending = run;
  }

  clear() {
    this.pending = undefined;
  }

  dispose() {
    this.clear();
    this.loading?.abort();
  }
}

const effects = new Bank(bankUrl);
const speech = new Bank(voiceUrl);
const themes = { map: mapUrl, battle: battleUrl };
let paused = false;
type Music = {
  bank: Bank;
  level: number;
  offset: number;
  playing?: Playback & { start: number; duration: number };
};
let music: Music | undefined;

type Playback = { source: AudioBufferSourceNode; volume: GainNode };
function fadeOut({ source, volume }: Playback, now: number) {
  volume.gain.cancelScheduledValues(now);
  volume.gain.setTargetAtTime(0, now, 0.008);
  source.stop(now + 0.04);
}

type Voice = Playback & {
  gain: number;
  start: number;
  end: number;
  id: SoundId;
};
// These communicate a match result or an immediate threat. They stay
// intelligible even when a whole team casts at once.
const foreground = new Set<SoundId>([
  'alarm',
  'death',
  'kill',
  'revive',
  'dragon',
  'void',
  'victory',
  'defeat',
]);
type Region = readonly [number, number];
const takes: Partial<Record<SoundId, readonly Region[]>> = variations;

export class Mixer {
  readonly bus: DynamicsCompressorNode;
  private output: GainNode;
  private field: GainNode;
  private distant: BiquadFilterNode;
  private nextTake = new Map<SoundId, number>();
  private voices = new Set<Voice>();
  private line?: Playback;
  constructor(private ctx: BaseAudioContext) {
    this.bus = ctx.createDynamicsCompressor();
    this.bus.threshold.value = -15;
    this.bus.knee.value = 9;
    this.bus.ratio.value = 5;
    this.bus.attack.value = 0.004;
    this.bus.release.value = 0.17;
    this.output = ctx.createGain();
    this.output.gain.value = 0.82;
    this.bus.connect(this.output).connect(ctx.destination);

    // Compress the battlefield independently so a burst of overlapping
    // attacks doesn't pull the hero voice or music down with it.
    const battle = ctx.createDynamicsCompressor();
    battle.threshold.value = -20;
    battle.knee.value = 8;
    battle.ratio.value = 3;
    battle.attack.value = 0.009;
    battle.release.value = 0.135;
    this.field = ctx.createGain();
    this.field.connect(battle).connect(this.bus);
    // One shared high-frequency roll-off for sounds near the screen edge.
    this.distant = ctx.createBiquadFilter();
    this.distant.type = 'highshelf';
    this.distant.frequency.value = 2400;
    this.distant.gain.value = -6;
    this.distant.connect(this.field);
  }

  duck(active: boolean) {
    this.output.gain.setTargetAtTime(
      active ? 0.45 : 0.82,
      this.ctx.currentTime,
      active ? 0.035 : 0.18,
    );
  }

  private fade(v: Voice, now: number) {
    if (v.start === now) v.source.stop(now);
    else fadeOut(v, now);
    this.voices.delete(v);
  }

  clear() {
    for (const v of this.voices) this.fade(v, this.ctx.currentTime);
    if (this.line) fadeOut(this.line, this.ctx.currentTime);
    this.line = undefined;
    this.field.gain.setTargetAtTime(1, this.ctx.currentTime, 0.012);
  }

  // Reserve one channel for the local hero, independent of the combat voice limit.
  speak(bank: AudioBuffer, hero: HeroId, cue: VoiceCue) {
    const [start, length] = nextLine(hero, cue);
    const ctx = this.ctx;
    if (this.line) fadeOut(this.line, ctx.currentTime);
    const source = ctx.createBufferSource();
    source.buffer = bank;
    const volume = ctx.createGain();
    volume.gain.value = 0.8;
    source.connect(volume).connect(this.bus);
    this.line = { source, volume };
    this.field.gain.setTargetAtTime(0.76, ctx.currentTime, 0.032);
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      if (this.line?.source === source) {
        this.line = undefined;
        this.field.gain.setTargetAtTime(1, ctx.currentTime, 0.14);
      }
    };
    source.start(ctx.currentTime, start / voiceRate, length / voiceRate);
  }

  private region(id: SoundId) {
    const extra = takes[id];
    if (!extra) return regions[id];
    const i = this.nextTake.get(id) ?? 0;
    this.nextTake.set(id, (i + 1) % (extra.length + 1));
    return i === 0 ? regions[id] : extra[i - 1];
  }

  play(
    bank: AudioBuffer,
    id: SoundId,
    gain = 1,
    pan = 0,
    pitch = 1,
    travel?: Travel,
    distance = 0,
  ) {
    const ctx = this.ctx;
    const at = ctx.currentTime;
    // Keep the loudest instance when a whole wave lands in the same frame.
    let quiet: Voice | undefined;
    let quietLevel = Infinity;
    const important = foreground.has(id);
    for (const v of this.voices) {
      if (v.end <= ctx.currentTime) {
        this.voices.delete(v);
        continue;
      }
      if (v.id === id && Math.abs(at - v.start) < 0.055) {
        if (v.gain >= gain) return;
        this.fade(v, at);
      } else if (!foreground.has(v.id)) {
        // Prefer replacing a dying tail over a fresh onset.
        const level = (v.gain * (v.end - at)) / (v.end - v.start);
        if (level < quietLevel) {
          quietLevel = level;
          quiet = v;
        }
      }
    }
    if (this.voices.size >= 16) {
      if (!quiet || (!important && quietLevel > gain)) return;
      this.fade(quiet, at);
    }
    const [offset, length] = this.region(id);
    const source = ctx.createBufferSource();
    source.buffer = bank;
    source.playbackRate.value = pitch;
    const volume = ctx.createGain();
    volume.gain.value = gain * (important ? 0.69 : 0.75);
    const stereo = ctx.createStereoPanner();
    stereo.pan.setValueAtTime(pan, at);
    if (travel) stereo.pan.linearRampToValueAtTime(travel.pan, at + travel.seconds);
    const route = important ? this.bus : distance >= 0.63 ? this.distant : this.field;
    source.connect(volume).connect(stereo).connect(route);
    const voice = { id, source, volume, gain, start: at, end: at + length / sampleRate / pitch };
    this.voices.add(voice);
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      stereo.disconnect();
      this.voices.delete(voice);
    };
    source.start(at, offset / sampleRate, length / sampleRate);
  }
}

// Look for the first short dip between words, up to 120 ms ahead. If
// the speaker is still talking, use the quietest spot in that window.
function handoffDelay(buffer: AudioBuffer, position: number) {
  const samples = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  const stride = Math.round(0.01 * rate);
  let best = Infinity,
    delay = 0;
  for (let step = 0; step <= 12; step++) {
    const start = Math.max(0, Math.floor(position * rate) + step * stride);
    const end = Math.min(samples.length, start + 2 * stride);
    let energy = 0;
    for (let i = start; i < end; i++) energy += samples[i] * samples[i];
    if (energy < best) {
      best = energy;
      delay = step * 0.01;
      if (energy < 0.0004 * (end - start)) break;
    }
  }
  return delay;
}

// Only observers load these recordings. Its own channel lets the final call finish
// when the results screen stops the battle music and clears combat sounds.
export class CommentaryAudio {
  private banks = {
    original: new Bank(commentaryUrl),
    analyst: new Bank(analystUrl),
    plays: new Bank(playsUrl),
    live: new Bank(liveUrl),
  };
  private loading?: Record<Track, Promise<void>>;
  private current?: Playback & { end: number; offset: number };
  private outgoing?: Playback;
  private request = 0;

  get hasRecordings() {
    return Object.values(this.banks).some((bank) => bank.loadingOrReady);
  }

  private render(ctx: AudioContext, call: RecordedCall) {
    const { parts, duration } = call.speech;
    const first = parts[0];
    const buffer = this.banks[first.track].buffer;
    if (!buffer) return;
    if (parts.length === 1) {
      if (first.start + first.seconds > buffer.duration + 0.02) return;
      return {
        buffer,
        offset: first.start,
        length: first.seconds,
        gain: this.gain(first.analyst, call.intensity ?? 0),
      };
    }
    // Mix only this sentence. A cut stops the whole source, including
    // numbers that would otherwise play over the incoming reaction.
    const rate = buffer.sampleRate;
    const mix = ctx.createBuffer(1, Math.ceil(duration * rate) + parts.length, rate);
    const out = mix.getChannelData(0);
    let at = 0;
    for (const piece of parts) {
      const bank = this.banks[piece.track].buffer;
      if (!bank || bank.sampleRate !== rate || piece.start + piece.seconds > bank.duration + 0.02)
        return;
      const start = Math.round(piece.start * rate);
      const n = Math.round(piece.seconds * rate);
      const src = bank.getChannelData(0).subarray(start, start + n);
      const scale = this.gain(piece.analyst, call.intensity ?? 0);
      const index = Math.round(at * rate);
      for (let i = 0; i < src.length; i++) out[index + i] = src[i] * scale;
      at += piece.seconds + piece.pause;
    }
    return { buffer: mix, offset: 0, length: duration, gain: 1 };
  }

  private gain(analyst: boolean, intensity: number) {
    return analyst ? 0.94 + intensity * 0.02 : 0.8 + intensity * 0.04;
  }

  async play(call: RecordedCall, unavailable: () => void) {
    const ticket = ++this.request;
    const requestedAt = performance.now();
    const ctx = context;
    const mix = mixer;
    if (!ctx || !mix) return unavailable();
    // Decode the mono speech banks at 16 kHz to limit memory use.
    // Begin with the opening take while the other voices load in parallel.
    if (!this.loading) {
      let decoder: BaseAudioContext = ctx;
      try {
        if (window.OfflineAudioContext) decoder = new OfflineAudioContext(1, 1, 16000);
      } catch {
        // A browser may expose the constructor but reject the requested sample rate.
        return unavailable();
      }
      this.loading = {
        original: this.banks.original.load(decoder),
        analyst: this.banks.analyst.load(decoder),
        plays: this.banks.plays.load(decoder),
        live: this.banks.live.load(decoder),
      };
    }
    const loading = this.loading;
    await Promise.all(call.speech.parts.map((p) => loading[p.track]));
    if (ticket !== this.request || performance.now() - requestedAt > 3500) return;
    // The game clock and the audio device can differ by a few frames.
    // Let the last words land, including on the cut to the victory screen.
    const previous = this.current;
    if (
      previous &&
      !call.interrupt &&
      previous.end - ctx.currentTime <= (call.title === 'Victory' ? 2.5 : 1)
    ) {
      await new Promise<void>((resolve) =>
        previous.source.addEventListener('ended', () => resolve(), { once: true }),
      );
    }
    if (ticket !== this.request || muted || paused || document.hidden) return;
    let at = ctx.currentTime;
    if (previous && previous === this.current && call.interrupt) {
      if (previous.source.buffer) at += handoffDelay(previous.source.buffer, at + previous.offset);
      // Leave a trace of the outgoing voice under the new speaker's first
      // syllable. Keep the game mix ducked across the handoff.
      this.outgoing = previous;
      this.current = undefined;
      const fader = previous.volume.gain;
      fader.cancelScheduledValues(at);
      fader.setTargetAtTime(0, at + 0.015, 0.052);
      previous.source.stop(at + 0.21);
    } else this.fade();
    const take = this.render(ctx, call);
    if (!take || ctx.state !== 'running') {
      mix.duck(false);
      return unavailable();
    }
    const { buffer, offset: start, length } = take;
    const source = ctx.createBufferSource();
    const volume = ctx.createGain();
    source.buffer = buffer;
    source.connect(volume).connect(ctx.destination);
    volume.gain.value = take.gain;
    this.current = { source, volume, end: at + length, offset: start - at };
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      if (this.outgoing?.source === source) this.outgoing = undefined;
      if (this.current?.source !== source) return;
      this.current = undefined;
      mix.duck(false);
    };
    mix.duck(true);
    source.start(at, start, length);
  }

  stop() {
    this.request++;
    this.fade();
  }

  private fade() {
    if (this.outgoing) {
      fadeOut(this.outgoing, this.outgoing.source.context.currentTime);
      this.outgoing = undefined;
    }
    if (!this.current) return;
    fadeOut(this.current, this.current.source.context.currentTime);
    this.current = undefined;
    mixer?.duck(false);
  }

  dispose() {
    for (const bank of Object.values(this.banks)) bank.dispose();
  }
}

// Keep just the current theme decoded. Loop on the audio clock and retain the
// playhead across mute, tab switches and solo pauses.
function playMusic() {
  const track = music;
  const bus = mixer?.bus;
  if (!track || !bus || track.playing || muted || paused || document.hidden) return;
  const ctx = bus.context;
  void track.bank.load(ctx);
  track.bank.play((buffer) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const volume = ctx.createGain();
    const start = ctx.currentTime;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(track.level, start + 0.35);
    source.connect(volume).connect(bus);
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
    };
    track.playing = { source, volume, start, duration: buffer.duration };
    source.start(start, track.offset);
  });
}

export function setMusic(theme?: keyof typeof themes) {
  stopSounds();
  music?.bank.dispose();
  paused = false;
  music = theme && {
    bank: new Bank(themes[theme]),
    level: theme === 'map' ? 0.28 : 0.2,
    offset: 0,
  };
  playMusic();
}

export function pauseMatchAudio(value: boolean) {
  paused = value;
  if (paused) stopSounds();
  else playMusic();
}

export function soundVisibilityChanged() {
  if (document.hidden) stopSounds();
  else playMusic();
}

// Delay AudioContext creation until a gesture. Never hold up match startup
// for a missing audio device, failed download, or browser autoplay policy.
export function unlock() {
  if (muted || !window.AudioContext) return;
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' });
    if (context.state === 'suspended') void context.resume().catch(() => {});
    mixer ??= new Mixer(context);
    void effects.load(context);
    void speech.load(context);
    playMusic();
  } catch {
    // A browser can refuse to create a context even after a gesture.
  }
}

function stopSounds() {
  effects.clear();
  speech.clear();
  mixer?.clear();
  if (!music) return;
  music.bank.clear();
  if (music.playing) {
    const { source, start, duration } = music.playing;
    const now = source.context.currentTime;
    music.offset = (music.offset + now - start) % duration;
    fadeOut(music.playing, now);
    music.playing = undefined;
  }
}

export function toggleSound() {
  muted = !muted;
  savePreference('veilfall-muted', String(muted));
  if (muted) stopSounds();
  else {
    unlock();
    cue('click');
  }
}

export const playCombat: PlaySound = (id, gain, pan, pitch, travel, distance) => {
  if (!muted && !paused && !document.hidden && effects.buffer && context?.state === 'running')
    mixer?.play(effects.buffer, id, gain, pan, pitch, travel, distance);
};
export function cue(id: SoundId, gain = 1) {
  if (muted || document.hidden) return;
  effects.play((bank) =>
    mixer?.play(bank, id, gain, 0, id === 'click' ? 0.94 + 0.1 * Math.random() : 1),
  );
}
export function speak(hero: HeroId, cue: VoiceCue) {
  if (muted || document.hidden || paused) return;
  speech.play((bank) => mixer?.speak(bank, hero, cue));
}
