import { heroes, keys, type HeroId } from '../game/heroes';
import { icon } from './icons';

export const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
export const modal = el('#modal');
export const tip = el('#tip');
export const close = `<button class="plain close" aria-label="Close" data-do="close">${icon('close')}</button>`;
export function dialog(body: string, cls = '') {
  tip.hidden = true;
  modal.innerHTML = `<div role="dialog" aria-modal="true" class="panel ${cls}">${close}${body}</div>`;
  modal.hidden = false;
}
export function dismiss() {
  modal.hidden = true;
  modal.textContent = '';
  tip.hidden = true;
}
let noticeTimer: number;
export function notice(msg: string) {
  const box = el('#notice');
  box.textContent = msg;
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (box.hidden = true), 2850);
}
// Each sprite sheet has four columns, one row per hero.
const skillRows: Record<HeroId, [sheet: 'base' | 'extra', offset: number]> = {
  fee: ['base', 0],
  lancelot: ['base', 100],
  azura: ['extra', 0],
  masamune: ['extra', 50],
  efrigid: ['extra', 100],
};
export function skillBar(id: HeroId) {
  const [sheet, offset] = skillRows[id];
  return heroes[id].skills
    .map(
      (s, i) =>
        `<button aria-label="${keys[i]} · ${s.name}" data-skill="${i}" class="ability ${sheet}" style="--sx:${(i * 100) / 3}%;--sy:${offset}%"><i></i><span></span><kbd>${keys[i]}</kbd></button>`,
    )
    .join('');
}
export function skillTip(id: HeroId, i: number, box: HTMLElement) {
  const s = heroes[id].skills[i];
  tip.innerHTML = `<strong>${s.name}</strong><small>${s.cooldown}s cooldown &nbsp; • &nbsp; ${s.mana} mana</small><div>${s.info}</div>`;
  tip.hidden = false;
  const rect = box.getBoundingClientRect();
  tip.style.left =
    Math.min(
      innerWidth - tip.offsetWidth - 10,
      Math.max(10, rect.left + rect.width / 2 - tip.offsetWidth / 2),
    ) + 'px';
  tip.style.top = Math.max(8, rect.top - tip.offsetHeight - 17) + 'px';
}
export function controls() {
  const rows = [
    ['Move', 'Click or arrow keys'],
    ['Attack', 'Click an enemy'],
    ['Aim, release to cast', 'Q W E R'],
    ['Show attack range', 'Shift'],
    ['Recall to base', 'B'],
    ['Stop', 'X'],
    ['Item shop', 'P'],
    ['Scoreboard', 'Hold Tab'],
    ['Pan camera', 'Middle-drag or minimap'],
    ['Zoom', 'Mouse wheel'],
    ['Follow hero', 'Space'],
    ['Match menu', 'Esc'],
  ];
  dialog(`<h2>Controls</h2><p>Break both towers in one lane, then destroy the enemy Core. Fight near minion waves to gain gold and experience. Return to your Core to heal.</p>
 <div class="rows">${rows.map((r) => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div>
 <button class="gold" data-do="close">Got it</button>`);
}
export function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => notice('Fullscreen unavailable'));
}
