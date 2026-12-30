// Short synthesised interface and combat sounds. Audio starts on the first gesture.
let audio: AudioContext | undefined;
export let muted = localStorage.getItem('veilfall-muted') === 'true';
export function unlock() {
  if (!muted && window.AudioContext) {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  }
}
export function toggleSound() {
  muted = !muted;
  localStorage.setItem('veilfall-muted', String(muted));
  unlock();
  cue('click');
}
export function cue(effect: 'click' | 'slash' | 'cast' | 'impact' | 'kill' | 'level' | 'buy') {
  if (!audio || muted || audio.state !== 'running') return;
  const [start, end, seconds, volume] = {
    click: [810, 380, 0.08, 0.035],
    slash: [340, 43, 0.12, 0.035],
    cast: [180, 860, 0.32, 0.035],
    impact: [140, 28, 0.18, 0.09],
    kill: [92, 32, 0.65, 0.14],
    level: [420, 1020, 0.48, 0.045],
    buy: [1750, 1120, 0.19, 0.036],
  }[effect];
  const now = audio.currentTime,
    g = audio.createGain(),
    osc = audio.createOscillator();
  osc.type = effect === 'slash' ? 'sawtooth' : 'sine';
  osc.frequency.setValueAtTime(start, now);
  osc.frequency.exponentialRampToValueAtTime(end, now + seconds);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(volume, now + 0.009);
  g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  osc.connect(g).connect(audio.destination);
  osc.start();
  osc.stop(now + seconds);
}
