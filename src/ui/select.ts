import { heroIds, heroes, type HeroId } from '../game/heroes';
import { heroArt } from '../render/heroArt';
import type { Gallery } from '../render/gallery';
import { el, skillBar, skillTip, heroTip, tip } from './common';
import { icon } from './icons';
import { cue, muted, speak } from './sound';

// Keep the parchment brief. Detailed numbers stay in the skill and passive tips.
const story: Record<HeroId, string> = {
  fee: 'Slow enemies with frost arrows, scout with your hawk and stun a distant foe with a crystal shot.',
  lancelot:
    'Lead the charge, spin through enemy ranks and bring down a golden blade to finish a wounded foe.',
  azura:
    'Shield your allies and charm enemies with waves of light. Every third spell casts an echo.',
  masamune:
    'Vanish in smoke, mark your prey with a shuriken and dash through them for the finishing blow.',
  efrigid:
    'Carve a path through the fight with claws of ice and trap your foes in a sudden blizzard.',
  connie:
    'Leap into the fray, plant an explosive charge on foes or turrets and blast challengers back with your cannon.',
  leif: 'Forge gear anywhere, raise a pillar of magma to slam into and headbutt a fiery ram through the enemy line.',
  yan: 'Link double Time Bombs with Rewind, bend ally and enemy speed and save a fallen hero with Chronoshift.',
  hogan:
    'Retrieve your thrown axe to run down prey, cleave with true damage and charge Unstoppable through any crowd control.',
  bolton:
    'Charge piercing beams of lightning, blast enemies from afar and rain down arcane barrages across the battlefield.',
};
const art = (name: string) =>
  `<img class="actionArt" alt="" src="${import.meta.env.BASE_URL}${name}.svg">`;

export function selectScreen(gallery: Gallery) {
  const root = el('#selection');
  root.innerHTML = `
 <div id="shade"></div>
 <div id="motes">${Array.from({ length: 49 }, (_, i) => `<i style="left:${(i * 47) % 100}%;top:${((i * 97) % 60) + 28}%;animation-delay:-${(i * 11) % 17}s;animation-duration:${7 + (i % 9)}s"></i>`).join('')}</div>
 <div id="shadow"></div>
 <header>
 <div class="brand"><span class="standard"><img src="${import.meta.env.BASE_URL}crest.svg" alt=""></span><b>Pridefall</b></div>
 <nav><button class="plain" data-do="observe" title="Watch a narrated 5v5 AI match">${icon('eye')}Observe</button>
 <button class="plain" aria-label="Controls" data-do="controls">${icon('keyboard')}<span>Controls</span></button>
 <i></i><button class="plain sound" aria-label="Toggle sound" data-do="sound">${icon(muted ? 'mute' : 'sound')}</button>
 <button class="plain" aria-label="Fullscreen" data-do="fullscreen">${icon('fullscreen')}</button></nav>
 </header>
 <div id="heroInfo"></div>
 <div id="rotate" title="Drag to rotate hero"></div>
 <div class="rotateHint">${icon('rotate')}Drag to rotate</div>
 <footer>
 <div id="choices" role="group" aria-label="Select hero"><div class="chooseTitle">Select<br>Hero</div>${heroIds
   .map(
     (id) =>
       `<button class="portrait ${id}" data-hero="${id}" aria-label="Select ${heroes[id].name}" title="${heroes[id].name}"><img src="${heroArt[id].portrait}" alt="${heroes[id].name}"><span aria-hidden="true">${icon('check')}</span><b>${heroes[id].name}</b></button>`,
   )
   .join('')}</div>
 <div class="actions"><button data-do="rooms" class="outlined">${art('alliance')}Multiplayer</button>
 <button data-do="play" class="gold">${art('duel')}Play vs AI</button></div>
 </footer>`;
  function choose(id: HeroId, announce = true) {
    if (announce) {
      cue('select', 0.66);
      speak(id, 'select');
    }
    tip.hidden = true;
    gallery.select(id);
    root.dataset.current = id;
    const h = heroes[id];
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-hero]'))
      b.setAttribute('aria-pressed', String(b.dataset.hero === id));
    el('#heroInfo').innerHTML = `<article>
   <h1>${h.name}</h1>
   <div class="eyebrow">${h.title}</div>
   <div class="traits"><span>${icon(h.icon)}${h.role}</span><span>${icon(h.range > 300 ? 'target' : 'sword')}${h.range > 300 ? 'Ranged' : 'Melee'}</span></div>
   <p>${story[id]}</p>
   <div class="rule">Abilities</div>
   <div class="skills">${skillBar(id)}</div>
   <button class="heroTrait">${icon(h.icon)} Passive · ${h.passive}</button></article>`;
    const trait = el<HTMLButtonElement>('.heroTrait');
    trait.onmouseenter = trait.onfocus = () => heroTip(id, trait);
    trait.onmouseleave = trait.onblur = () => (tip.hidden = true);
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-skill]')) {
      const index = Number(b.dataset.skill);
      b.onmouseenter = b.onfocus = b.onclick = () => skillTip(id, index, b);
      b.onmouseleave = b.onblur = () => (tip.hidden = true);
    }
  }
  choose(gallery.selected, false);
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
