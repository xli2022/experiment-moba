import { heroIds, heroes, type HeroId } from '../game/heroes';
import { mapName } from '../game/map';
import { chart, showMap } from './battleground';
import { heroArt } from '../render/heroArt';
import type { Gallery } from '../render/actors';
import { el, skillBar, skillTip, tip } from './common';
import { icon } from './icons';
import { muted } from './sound';

export function selectScreen(gallery: Gallery) {
  const root = el('#selection');
  root.innerHTML = `
 <div id="shade"></div>
 <div id="motes">${Array.from({ length: 49 }, (_, i) => `<i style="left:${(i * 47) % 100}%;top:${((i * 97) % 60) + 28}%;animation-delay:-${(i * 11) % 17}s;animation-duration:${7 + (i % 9)}s"></i>`).join('')}</div>
 <div id="shadow"></div>
 <header>
 <div class="brand"><span class="standard"><img src="${import.meta.env.BASE_URL}crest.svg" alt=""></span>Pridefall</div>
 <nav><button class="plain" aria-label="Controls" data-do="controls">${icon('keyboard')}<span>Controls</span></button>
 <i></i><button class="plain sound" aria-label="Toggle sound" data-do="sound">${icon(muted ? 'mute' : 'sound')}</button>
 <button class="plain" aria-label="Fullscreen" data-do="fullscreen">${icon('fullscreen')}</button></nav>
 </header>
 <div id="heroInfo"></div>
 <div id="rotate" title="Drag to rotate hero"></div>
 <div class="rotateHint">${icon('rotate')}Drag to rotate</div>
 <div id="choices" role="group" aria-label="Select hero">${heroIds
   .map(
     (id) =>
       `<button class="portrait ${id}" data-hero="${id}" aria-label="Select ${heroes[id].name}" title="${heroes[id].name}"><img src="${heroArt[id].portrait}" alt="${heroes[id].name}"><span aria-hidden="true"></span></button>`,
   )
   .join('')}</div>
 <footer>
 <button id="mapPreview" aria-label="Explore ${mapName}" title="Explore the lanes">
   <span class="mapSeal">${chart(true)}</span>
   <span><small>5v5 &nbsp; · &nbsp; Three lanes</small><strong>${mapName}</strong></span>
   ${icon('back')}
 </button>
 <div class="actions"><button data-do="rooms" class="outlined">${icon('group')}Multiplayer</button>
 <button data-do="play" class="gold">${icon('swords')}Play vs AI</button></div>
 </footer>`;
  el('#mapPreview').onclick = showMap;
  function choose(id: HeroId) {
    tip.hidden = true;
    gallery.select(id);
    root.dataset.current = id;
    const h = heroes[id];
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-hero]'))
      b.setAttribute('aria-pressed', String(b.dataset.hero === id));
    el('#heroInfo').innerHTML =
      `<article class="${h.name.length > 5 ? 'longName' : h.name.length > 3 ? 'mediumName' : ''}">
   <div class="eyebrow"><i></i>${h.title}<i></i></div>
   <h1>${h.name}</h1>
   <div class="traits">${icon(h.icon)}${h.role}<i></i>${icon(h.range > 3 ? 'target' : 'sword')}${h.range > 3 ? 'Ranged' : 'Melee'}</div>
   <p>${h.bio}</p>
   <div class="rule">Abilities</div>
   <div class="skills">${skillBar(id)}</div></article>`;
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-skill]')) {
      const show = () => skillTip(id, Number(b.dataset.skill), b);
      b.onmouseenter = b.onfocus = show;
      b.onmouseleave = b.onblur = () => (tip.hidden = true);
    }
  }
  choose(gallery.selected);
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-hero]'))
    b.onclick = () => choose(b.dataset.hero as HeroId);
  const rot = el('#rotate');
  let start = 0,
    angle = 0;
  rot.onpointerdown = (e) => {
    start = e.clientX;
    angle = gallery.rotation;
    rot.setPointerCapture(e.pointerId);
  };
  rot.onpointermove = (e) => {
    if (rot.hasPointerCapture(e.pointerId)) gallery.rotation = angle + (e.clientX - start) * 0.014;
  };
  return choose;
}
