import bankUrl from '../../assets/audio/battle.mp3';
import type { SoundId, PlaySound, Travel } from './combatSound';
import { readPreference, savePreference } from './preferences';
import { regions, sampleRate } from './soundBank';

export let muted = readPreference('veilfall-muted') === 'true';
let context: AudioContext | undefined;
let mixer: Mixer | undefined;
let loading: Promise<void> | undefined;
let pending: (() => void) | undefined;

// One download and one decode. Cues share a buffer. Separate short envelopes
// let one voice fade without cutting off simultaneous effects.
type Voice = {
  source: AudioBufferSourceNode;
  volume: GainNode;
  gain: number;
  start: number;
  end: number;
  id: SoundId;
};
export class Mixer {
  private bus: DynamicsCompressorNode;
  private voices = new Set<Voice>();
  constructor(
    private ctx: BaseAudioContext,
    private bank: AudioBuffer,
  ) {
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
    v.volume.gain.cancelScheduledValues(now);
    v.volume.gain.setTargetAtTime(0, now, 0.008);
    v.source.stop(now + 0.04);
    this.voices.delete(v);
  }

  clear() {
    for (const v of this.voices) this.fade(v, this.ctx.currentTime);
  }

  play(id: SoundId, gain = 1, pan = 0, pitch = 1, at = this.ctx.currentTime, travel?: Travel) {
    const ctx = this.ctx;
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
    source.buffer = this.bank;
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

// Delay AudioContext creation until a gesture. Never hold up match startup
// for a missing audio device, failed download, or browser autoplay policy.
export function unlock() {
  if (muted || !window.AudioContext) return;
  try {
    context ??= new AudioContext({ latencyHint: 'interactive' });
    if (context.state === 'suspended') void context.resume().catch(() => {});
    if (!loading) {
      const ctx = context;
      loading = fetch(bankUrl)
        .then(async (response) => {
          if (!response.ok) throw Error('Sound bank unavailable');
          const bank = await ctx.decodeAudioData(await response.arrayBuffer());
          mixer = new Mixer(ctx, bank);
          const play = pending;
          pending = undefined;
          play?.();
        })
        .catch(() => {
          pending = undefined;
          loading = undefined;
        });
    }
  } catch {
    // A browser can refuse to create a context even after a gesture.
  }
}

export function stopSounds() {
  pending = undefined;
  mixer?.clear();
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
  if (!muted && !document.hidden && context?.state === 'running')
    mixer?.play(id, gain, pan, pitch, context.currentTime, travel);
};
export function cue(id: SoundId, gain = 1) {
  if (muted || document.hidden) return;
  const run = () => mixer?.play(id, gain, 0, id === 'click' ? 0.94 + 0.1 * Math.random() : 1);
  if (mixer) run();
  else if (loading) pending = run;
}
