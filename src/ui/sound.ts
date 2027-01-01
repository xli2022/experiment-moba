import bankUrl from '../../assets/audio/battle.mp3';
import voiceUrl from '../../assets/audio/hero-voices.mp3';
import mapUrl from '../../assets/audio/world1-map.mp3';
import battleUrl from '../../assets/audio/world1-battle.mp3';
import type { HeroId } from '../game/heroes';
import type { SoundId, PlaySound, Travel } from './combatSound';
import { nextLine, type VoiceCue } from './heroVoice';
import { readPreference, savePreference } from './preferences';
import { regions, sampleRate } from './soundBank';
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
export class Mixer {
  readonly bus: DynamicsCompressorNode;
  private voices = new Set<Voice>();
  private line?: Playback;
  constructor(private ctx: BaseAudioContext) {
    this.bus = ctx.createDynamicsCompressor();
    this.bus.threshold.value = -15;
    this.bus.knee.value = 9;
    this.bus.ratio.value = 5;
    this.bus.attack.value = 0.004;
    this.bus.release.value = 0.17;
    const output = ctx.createGain();
    output.gain.value = 0.82;
    this.bus.connect(output).connect(ctx.destination);
  }

  private fade(v: Voice, now: number) {
    fadeOut(v, now);
    this.voices.delete(v);
  }

  clear() {
    for (const v of this.voices) this.fade(v, this.ctx.currentTime);
    if (this.line) fadeOut(this.line, this.ctx.currentTime);
    this.line = undefined;
  }

  // Reserve one channel for the local hero, independent of the combat voice limit.
  speak(bank: AudioBuffer, hero: HeroId, cue: VoiceCue) {
    const ctx = this.ctx;
    if (this.line) fadeOut(this.line, ctx.currentTime);
    const [start, length] = nextLine(hero, cue);
    const source = ctx.createBufferSource();
    source.buffer = bank;
    const volume = ctx.createGain();
    volume.gain.value = 0.8;
    source.connect(volume).connect(this.bus);
    this.line = { source, volume };
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      if (this.line?.source === source) this.line = undefined;
    };
    source.start(ctx.currentTime, start / voiceRate, length / voiceRate);
  }

  play(bank: AudioBuffer, id: SoundId, gain = 1, pan = 0, pitch = 1, travel?: Travel) {
    const ctx = this.ctx;
    const at = ctx.currentTime;
    // Keep the loudest instance when a whole wave lands in the same frame.
    let count = 0;
    let quiet: Voice | undefined;
    for (const v of this.voices) {
      if (v.end <= ctx.currentTime) {
        this.voices.delete(v);
        continue;
      }
      if (v.id === id && Math.abs(at - v.start) < 0.055) {
        if (v.gain >= gain) return;
        this.fade(v, at);
      } else if (v.end > at) {
        count++;
        if (!quiet || v.gain < quiet.gain) quiet = v;
      }
    }
    if (count >= 16 && quiet) {
      if (quiet.gain > gain) return;
      this.fade(quiet, at);
    }
    const [offset, length] = regions[id];
    const source = ctx.createBufferSource();
    source.buffer = bank;
    source.playbackRate.value = pitch;
    const volume = ctx.createGain();
    volume.gain.value = gain * 0.68;
    const stereo = ctx.createStereoPanner();
    stereo.pan.setValueAtTime(pan, at);
    if (travel) stereo.pan.linearRampToValueAtTime(travel.pan, at + travel.seconds);
    source.connect(volume).connect(stereo).connect(this.bus);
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

export const playCombat: PlaySound = (id, gain, pan, pitch, travel) => {
  if (!muted && !document.hidden && effects.buffer && context?.state === 'running')
    mixer?.play(effects.buffer, id, gain, pan, pitch, travel);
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
