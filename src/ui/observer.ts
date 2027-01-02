import { HZ } from '../game/commands';
import type { Game } from '../game/game';
import { near } from '../game/map';
import { el, clock, dialog } from './common';
import { isAnalyst, forPlayback, secondsFor } from './spoken';
import { icon } from './icons';
import { Narrator, type Call } from './narration';
import { readPreference, savePreference } from './preferences';
import { CommentaryAudio, muted } from './sound';

export const observerHud = `
  <button id="camera" class="outlined" data-do="camera" aria-pressed="true" title="Toggle automatic camera (Space to resume)">
    ${icon('eye')}<span>Auto camera</span>
  </button>
  <div id="commentary">
    <button class="outlined" data-do="narration" aria-label="Narrator voice"></button>
    <div>
      <div class="callHeading"><span>Live</span><strong></strong><time></time><small></small></div>
      <p id="caption" role="status" aria-atomic="true"></p>
      <p id="callDetail"></p>
    </div>
  </div>`;

export function observerControls() {
  dialog(`<h2>Observation</h2><p>Watch ten bots race to destroy the opposing Nexus. The auto camera follows the player or play the casters are discussing.</p>
    <div class="rows">
      <div><span>Pan camera</span><b>Drag the field or minimap</b></div>
      <div><span>Zoom</span><b>Mouse wheel</b></div>
      <div><span>Resume auto camera</span><b>Space or camera button</b></div>
      <div><span>Toggle narrator voice</span><b>Microphone button</b></div>
      <div><span>Scoreboard</span><b>Hold Tab</b></div>
      <div><span>Pause</span><b>Esc</b></div>
    </div>
    <button class="gold" data-do="close">Got it</button>`);
}

// Speech is an optional output for the caption. Its timing and availability
// must never control the match, the camera, or the next call.
export class Observer {
  readonly narrator: Narrator;
  private voice = readPreference('veilfall-narration') !== 'false';
  private button = el<HTMLButtonElement>('[data-do="narration"]');
  private clips = new CommentaryAudio();
  private canSynthesize = !!window.speechSynthesis && !!window.SpeechSynthesisUtterance;
  private supported = !!window.AudioContext || this.canSynthesize;
  private active?: SpeechSynthesisUtterance;
  private failed = false;

  constructor(
    private g: Game,
    signal: AbortSignal,
  ) {
    this.narrator = new Narrator(g);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.stop();
      },
      { signal },
    );
    window.addEventListener('pagehide', () => this.stop(), { signal });
    signal.addEventListener(
      'abort',
      () => {
        this.stop();
        this.clips.dispose();
      },
      { once: true },
    );
    this.soundChanged();
    this.present(this.narrator.current);
  }

  tick() {
    const previous = this.narrator.focus;
    const line = this.narrator.tick();
    // A late decode or a voice still finishing in another lane must never
    // hold up the call for the new shot.
    if (!near(previous, this.narrator.focus, 1500)) this.stop();
    if (line) this.present(line);
  }

  camera(auto: boolean) {
    const button = el('#camera');
    if (button.getAttribute('aria-pressed') === String(auto)) return;
    button.setAttribute('aria-pressed', String(auto));
    el('#camera span').textContent = auto ? 'Auto camera' : 'Free camera';
  }

  private present(line: Call) {
    el('.callHeading strong').textContent = line.title;
    el('.callHeading time').textContent = clock(line.tick);
    el('#caption').textContent = line.text;
    el('#callDetail').textContent = line.detail;
    this.say(line);
  }

  stop() {
    this.clips.stop();
    if (!this.active) return;
    this.active = undefined;
    window.speechSynthesis.cancel();
  }

  soundChanged() {
    const enabled = this.supported && this.voice && !muted && !this.failed;
    if (!enabled) this.stop();
    this.button.disabled = !this.supported || muted;
    this.button.setAttribute('aria-pressed', String(enabled));
    this.button.innerHTML = icon(enabled ? 'mic' : 'micOff');
    this.button.title = !this.supported
      ? 'Narrator voice unavailable'
      : muted
        ? 'Enable game sound for narration'
        : enabled
          ? 'Mute narrator'
          : 'Enable narrator voice';
    el('.callHeading small').textContent = enabled ? '' : 'Captions only';
  }

  toggleVoice() {
    this.voice = this.failed || !this.voice;
    this.failed = false;
    savePreference('veilfall-narration', String(this.voice));
    this.soundChanged();
    const line = this.narrator.current;
    if (this.g.tick - line.tick < secondsFor(line) * HZ) this.say(line);
  }

  private say(call: Call) {
    if (!this.supported || !this.voice || muted || this.failed || document.hidden) return;
    if (this.active) this.stop();
    void this.clips.play(forPlayback(call), () => this.synthesize(call));
  }

  private voiceUnavailable() {
    // A missing clip should not silence other banks, including ones still decoding.
    if (this.clips.hasRecordings) return;
    if (!this.canSynthesize) this.supported = false;
    else this.failed = true;
    this.soundChanged();
  }

  private synthesize(call: Call) {
    if (!this.canSynthesize) return this.voiceUnavailable();
    try {
      const synth = window.speechSynthesis;
      const line = new SpeechSynthesisUtterance(call.text);
      line.lang = 'en-US';
      const voices = synth
        .getVoices()
        .filter((voice) => voice.localService && /^en(-|$)/i.test(voice.lang));
      const analyst = isAnalyst(call);
      const voice = (analyst && voices[1]) || voices[0];
      if (voice) line.voice = voice;
      const intensity = call.intensity ?? 0;
      line.rate = 1.08 + intensity * 0.055;
      line.pitch = (analyst ? 1 : 0.96) + intensity * 0.02;
      line.volume = analyst ? 1 : 0.8 + intensity * 0.04;
      this.active = line;
      line.onend = () => {
        if (this.active === line) this.active = undefined;
      };
      line.onerror = (event) => {
        if (this.active !== line) return;
        this.active = undefined;
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        this.voiceUnavailable();
      };
      synth.speak(line);
    } catch {
      this.active = undefined;
      this.voiceUnavailable();
    }
  }
}
