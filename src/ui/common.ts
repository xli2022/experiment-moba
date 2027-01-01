import { HZ } from '../game/commands';
import type { Unit } from '../game/units';
import { heroes, keys, skillText, rankLimit, unlockLevel, type HeroId } from '../game/heroes';
import { icon } from './icons';

export const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!;
export { clock } from './matchTime';
export const modal = el('#modal');
export const tip = el('#tip');
export const close = `<button class="plain close" aria-label="Close" data-do="close">${icon('close')}</button>`;
let opener: HTMLElement | null = null;
export function dialog(body: string, cls = '') {
  tip.hidden = true;
  if (modal.hidden) opener = document.activeElement as HTMLElement | null;
  el('#selection').inert = el('#arena').inert = true;
  modal.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="dialogTitle" tabindex="-1" class="panel ${cls}">${close}${body}</div>`;
  const title = modal.querySelector('h2');
  if (title) title.id = 'dialogTitle';
  modal.hidden = false;
  el('#modal .panel').focus({ preventScroll: true });
}
export function dismiss() {
  modal.hidden = true;
  modal.textContent = '';
  el('#selection').inert = el('#arena').inert = false;
  opener?.focus({ preventScroll: true });
  opener = null;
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
const skillRows: Record<HeroId, [sheet: 'base' | 'extra' | 'more' | 'storm', offset: number]> = {
  fee: ['base', 0],
  lancelot: ['base', 100],
  azura: ['extra', 0],
  masamune: ['extra', 50],
  efrigid: ['extra', 100],
  connie: ['more', 0],
  leif: ['more', 50],
  yan: ['more', 100],
  hogan: ['storm', 0],
  bolton: ['storm', 100],
};

export function skillBar(id: HeroId, match = false) {
  const [sheet, offset] = skillRows[id];
  return heroes[id].skills
    .map((s, i) => {
      const button = `<button aria-label="${keys[i]} · ${s.name}" data-skill="${i}" class="ability ${sheet}" style="--sx:${(i * 100) / 3}%;--sy:${offset}%"><i></i><span></span><kbd>${keys[i]}</kbd></button>`;
      if (!match) return button;
      return `<div class="skillSlot">${button}<button data-learn="${i}" aria-label="Upgrade ${s.name}" title="Upgrade ${keys[i]} · Shift + ${keys[i]}">${icon('plus')}</button>
          <div class="ranks">${'<i></i>'.repeat(rankLimit(i))}</div></div>`;
    })
    .join('');
}

export function skillTip(id: HeroId, i: number, box: HTMLElement, u?: Unit) {
  const h = heroes[id];
  const s = h.skills[i];
  const rank = u?.ranks[i] ?? 0;
  const cd = u ? Number((u.cooldown(i) / HZ).toFixed(1)) : s.cooldown[0];
  const cost = u ? u.skillCost(i) : s.cost[0];
  const resName = h.resource === 'energy' ? 'Energy' : h.resource === 'mana' ? 'Mana' : 'No cost';
  const costLabel = cost > 0 ? `${cost} ${resName}` : 'No cost';
  const cdLabel = s.recharge
    ? `${u ? Number((u.rechargeTicks(i) / HZ).toFixed(1)) : s.recharge[0]}s recharge`
    : cd > 0
      ? `${cd}s cooldown`
      : '4 Focus stacks';
  const dmgLabel =
    s.dmgType === 'physical'
      ? ' · Physical'
      : s.dmgType === 'magic'
        ? ' · Magic'
        : s.dmgType === 'true'
          ? ' · True damage'
          : '';
  const hint = u?.canLearn(i)
    ? rank
      ? 'Shift + ' + keys[i] + ' to upgrade'
      : 'Cast to learn or press Shift + ' + keys[i]
    : u && !rank && u.level >= unlockLevel(i, rank)
      ? 'Requires a skill point'
      : i === 3 && !rank
        ? 'Unlocks at level ' + unlockLevel(i, rank)
        : '';
  const liveStats = u
    ? {
        level: u.level,
        ad: u.power,
        bonusAd: u.bonusAd,
        ap: u.ap,
        bonusHp: u.stats.hp,
        aid: u.stats.healShield,
        bonusResists: u.bonusArmor + u.bonusMr,
      }
    : { ad: h.ad, bonusAd: 0, ap: 0, bonusHp: 0, aid: 0, bonusResists: 0 };
  const range = id === 'connie' && (i === 2 || i === 3) && u ? u.effectiveRange : s.range;
  tip.innerHTML = `<strong>${s.name}${rank ? ' · Rank ' + rank : ''}</strong>
      <small>${cdLabel} &nbsp; • &nbsp; ${costLabel}</small>
      <div>${skillText(s, Math.max(1, rank), liveStats)}</div>
      <small>${s.castMs ? s.castMs / 1000 + 's cast' : 'Instant'}${range ? (range >= 9000 ? ' · Global' : ' · ' + range + ' range') : ''}${dmgLabel}</small>
      ${hint ? `<div class="hint">${hint}</div>` : ''}`;
  positionTip(box);
}

export function heroTip(id: HeroId, box: HTMLElement, u?: Unit) {
  const h = heroes[id];
  const ad = u?.power ?? h.ad;
  const ap = u?.ap ?? 0;
  const as = u ? u.as.toFixed(2) : h.baseAS.toFixed(2);
  const windup = u ? u.windupMs : Math.round((1000 / h.baseAS) * h.windupPct);
  const ms = u ? Math.round(u.moveSpeed) : h.ms;
  const arm = u?.armor ?? h.armor;
  const mr = u?.ward ?? h.mr;
  const range = u?.effectiveRange ?? h.range;
  tip.innerHTML = `<strong>${h.passive}</strong>
      <small>Passive &nbsp; • &nbsp; ${h.role}</small>
      <div>${h.trait}</div>
      <small>${ad} AD · ${ap} AP · ${as} AS (${windup}ms windup, ${Math.round(h.windupPct * 100)}%)<br>
      ${range} range · ${ms} MS · ${arm} Armor · ${mr} MR${u?.critChance ? ' · ' + u.critChance + '% Crit' : ''}</small>`;
  positionTip(box);
}

function positionTip(box: HTMLElement) {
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
    ['Attack / attack-move', 'Click an enemy / A + click'],
    ['Learn or upgrade', 'Click + or Shift + Q W E R'],
    ['Aim, release to cast', 'Q W E R (Recast on E2/R2)'],
    ['Use active / potion', '1–6 or click HUD item'],
    ['Show attack range', 'Shift'],
    ['Smite monster (600–1200 true)', 'F'],
    ['Recall to base (8s / 4s Baron)', 'B'],
    ['Hold fire', 'S or X'],
    ['Item shop (at base)', 'P'],
    ['Scoreboard', 'Hold Tab'],
    ['Pan camera', 'Middle-drag or minimap'],
    ['Zoom', 'Mouse wheel'],
    ['Follow hero', 'Space'],
    ['Match menu', 'Esc'],
  ];
  dialog(`<h2>Controls</h2><p>Break Outer, Inner, and Inhibitor turrets to destroy an Inhibitor and unleash Super Minions. Take both Nexus Turrets and the enemy Nexus to win. Ultimate unlocks at level 6 and upgrades at 11 and 16. Use Smite on monsters. Drakes appear at 5:00, Herald at 14:00 and Baron at 20:00.</p>
 <div class="rows">${rows.map((r) => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div>
 <button class="gold" data-do="close">Got it</button>`);
}

export function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => notice('Fullscreen unavailable'));
}
