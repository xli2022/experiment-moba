import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/luckiest-guy/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-700.css';
import './ui/style.css';
import './ui/game.css';
import './ui/shop.css';
import './ui/kingdom.css';
import './ui/gallery.css';
import './ui/observer.css';
import * as T from 'three';
import { loadHeroes } from './render/actors';
import { selectScreen } from './ui/select';
import { playIntro } from './ui/intro';
import { el, modal, controls, dismiss, fullscreen } from './ui/common';
import { cue, muted, toggleSound, unlock, setMusic, soundVisibilityChanged } from './ui/sound';
import { icon } from './ui/icons';
import type { BattleView } from './render/battle';
import { Lobby } from './ui/lobby';
import { soloMatch } from './net/room';
import { heroIds } from './game/heroes';
import type { Lockstep } from './net/lockstep';

async function init() {
  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('visibilitychange', soundVisibilityChanged);
  const intro = playIntro();
  const renderer = new T.WebGLRenderer({
    canvas: el<HTMLCanvasElement>('#view'),
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  // Choose once so rotating a phone never switches to desktop textures.
  const compact =
    matchMedia('(pointer: coarse)').matches || renderer.capabilities.maxTextureSize <= 4096;
  // Fetch the match interface and both scenes in parallel with the hero models.
  const [battle, { Gallery }, { Session }] = await Promise.all([
    import('./render/battle'),
    import('./render/gallery'),
    import('./ui/session'),
    loadHeroes((loaded, total) => {
      el('#loader small').textContent = `Loading heroes… ${loaded} / ${total}`;
    }, compact),
  ]);
  await intro;
  const gallery = new Gallery(renderer, compact);
  const choose = selectScreen(gallery);
  setMusic('map');
  let session: InstanceType<typeof Session> | undefined;
  let view: BattleView | undefined;
  const lobby = new Lobby(play);
  function play(match: Lockstep | 'observe') {
    setMusic('battle');
    dismiss();
    el('#notice').hidden = true;
    el('#selection').hidden = true;
    gallery.releasePreview();
    view ??= new battle.BattleView(renderer, compact);
    session = new Session(match, view, quit);
  }
  function quit(again = false) {
    const replay = again && session?.solo ? (session.hero?.hero ?? 'observe') : undefined;
    session?.destroy();
    session = undefined;
    lobby.close();
    if (replay) play(replay === 'observe' ? replay : soloMatch(replay));
    else {
      el('#selection').hidden = false;
      setMusic('map');
    }
  }
  window.addEventListener('pagehide', () => lobby.close());
  // Supersample small 1x displays, especially fine weapons and gold inlays.
  // Fall back to native resolution if the device can't sustain the extra work.
  let supersample = !compact;
  let slowFrames = 0;
  function resize() {
    const extra = supersample ? Math.min(1.5, Math.sqrt(2400000 / (innerWidth * innerHeight))) : 1;
    const ratio = compact
      ? Math.min(2, devicePixelRatio, Math.sqrt(1200000 / (innerWidth * innerHeight)))
      : Math.min(2, Math.max(devicePixelRatio, extra));
    renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio);
    if (session) view?.resize();
  }
  window.addEventListener('resize', resize);
  resize();
  let last = performance.now();
  function draw(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (supersample && renderer.getPixelRatio() > devicePixelRatio && !document.hidden) {
      slowFrames = dt > 1 / 36 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 30) {
        supersample = false;
        resize();
      }
    }
    if (session) session.draw(now, dt);
    else gallery.draw(dt);
  }
  renderer.setAnimationLoop(draw);
  el('#loader').hidden = true;
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b && b.dataset.do !== 'sound' && b.dataset.skill === undefined && !b.dataset.hero)
      cue('click', 0.39);
    const action = e.target === modal ? 'close' : b?.dataset.do;
    if (!action) return;
    if (session && action !== 'sound' && action !== 'fullscreen') {
      session.action(action);
      return;
    }
    switch (action) {
      case 'sound':
        toggleSound();
        session?.observer?.soundChanged();
        document
          .querySelectorAll('.sound')
          .forEach((n) => (n.innerHTML = icon(muted ? 'mute' : 'sound')));
        break;
      case 'controls':
        controls();
        break;
      case 'fullscreen':
        fullscreen();
        break;
      case 'close':
        lobby.close();
        break;
      case 'rooms':
        lobby.open(gallery.selected);
        break;
      case 'play':
        play(soloMatch(gallery.selected));
        break;
      case 'observe':
        play('observe');
        break;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (session) return;
    if (e.key === 'Escape') {
      lobby.close();
    } else if (modal.hidden && !e.metaKey && !e.altKey && !e.ctrlKey) {
      if (!e.key.startsWith('Arrow')) return;
      const direction = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      choose(
        heroIds[(heroIds.indexOf(gallery.selected) + direction + heroIds.length) % heroIds.length],
      );
    }
  });
}
init().catch((error) => {
  console.error(error);
  el('#loader small').textContent = 'Could not load the game. Check WebGL and refresh.';
});
