import { el } from './common';
import { icon } from './icons';
import { muted } from './sound';

// Opening playback is independent of the GLB downloads. A missing or unsupported
// movie must never prevent the player from reaching hero selection.
export function playIntro() {
  const layer = el('#intro');
  const video = el<HTMLVideoElement>('#intro video');
  const play = el<HTMLButtonElement>('#startIntro');
  const sound = el<HTMLButtonElement>('#introSound');

  return new Promise<void>((resolve) => {
    const events = new AbortController();
    const opts = { signal: events.signal };
    let timer: number;
    function finish() {
      if (events.signal.aborted) return;
      events.abort();
      clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      layer.remove();
      resolve();
    }
    function setMuted(value: boolean) {
      video.muted = value;
      sound.innerHTML = icon(value ? 'mute' : 'sound');
      sound.setAttribute('aria-label', value ? 'Unmute intro' : 'Mute intro');
    }
    // Give a stalled download a way out even without user input.
    function watch() {
      clearTimeout(timer);
      timer = window.setTimeout(finish, 12000);
    }
    async function start() {
      play.hidden = true;
      try {
        await video.play();
      } catch (error) {
        if (events.signal.aborted) return;
        if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') {
          finish();
        } else if (!video.muted) {
          setMuted(true);
          void start();
        } else {
          play.hidden = false;
        }
      }
    }
    el('#skipIntro').addEventListener('click', finish, opts);
    sound.addEventListener(
      'click',
      () => {
        setMuted(!video.muted);
        if (video.paused) void start();
      },
      opts,
    );
    play.addEventListener(
      'click',
      () => {
        setMuted(muted);
        void start();
      },
      opts,
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish();
        }
      },
      opts,
    );
    video.addEventListener('ended', finish, opts);
    video.addEventListener('error', finish, opts);
    video.addEventListener('timeupdate', watch, opts);
    if (video.error) return finish();
    watch();
    setMuted(muted);
    void start();
  });
}
