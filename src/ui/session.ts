import { Game, Unit, xpToNext, shutdown, smiteDamage } from '../game/game';
import { STEP, HZ } from '../game/commands';
import { SMITE_CD, SMITE_RECHARGE } from '../game/jungle';
import { gear, SLOTS, recommended, purchase } from '../game/items';
import { Shop, itemIcon } from './shop';
import { heroes, keys, LEVEL_CAP } from '../game/heroes';
import { heroArt } from '../render/heroArt';
import { clamp, pt, mapName, laneNames, teamNames, MAP_SPAN, LIMIT, brushAt } from '../game/map';
import type { Lockstep } from '../net/lockstep';
import type { BattleView } from '../render/battle';
import {
  dialog,
  el,
  skillBar,
  tip,
  modal,
  skillTip,
  heroTip,
  notice,
  dismiss,
  controls,
  clock,
} from './common';
import { icon } from './icons';
import { cue, muted, pauseMatchAudio, playCombat, setMusic, speak } from './sound';
import { CombatSound } from './combatSound';
import { kills, observationGame, who } from './narration';
import { Observer, observerControls, observerHud } from './observer';

const instructions =
  'Break Outer, Inner, and Inhibitor turrets to destroy an Inhibitor, then take the Nexus Turrets and Nexus.';
const width = (n: string, v: number) =>
  (el(n).style.width = Math.max(0, Math.min(100, v * 100)) + '%');
const text = (n: string, t: string | number) => {
  const a = el(n);
  if (a.textContent !== String(t)) a.textContent = String(t);
};
// Cooldowns count up to readiness clockwise. Use tenths in the final second.
function cooldown(button: HTMLElement, ticks: number, max: number, label: string) {
  const cooling = ticks > 0;
  if (cooling)
    button.style.setProperty('--remaining', Math.min(100, (100 * ticks) / Math.max(max, 1)) + '%');
  const wasCooling = button.classList.contains('cooling');
  button.classList.toggle('cooling', cooling);
  if (cooling || wasCooling)
    button.classList.toggle(
      'refreshed',
      wasCooling && !cooling && !button.classList.contains('unavailable'),
    );
  const value = !cooling
    ? label
    : ticks < HZ
      ? (Math.ceil((ticks * 10) / HZ) / 10).toFixed(1)
      : String(Math.ceil(ticks / HZ));
  const counter = button.querySelector('span')!;
  if (counter.textContent !== value) counter.textContent = value;
}
const arena = el('#arena');

export class Session {
  readonly g: Game;
  readonly hero?: Unit;
  readonly observer?: Observer;
  private readonly match?: Lockstep;
  readonly solo: boolean;
  private abort = new AbortController();
  private keySet = new Set<string>();
  private hold = -1;
  private pan = false;
  private x = innerWidth / 2;
  private y = innerHeight / 2;
  private prev = performance.now();
  private accumulator = 0;
  private worker?: Worker;
  private state: 'playing' | 'menu' | 'controls' | 'shop' | 'leave' | 'end' = 'playing';
  private ended = false;
  private inputButtons: HTMLButtonElement[] = [];
  private store?: Shop;
  private inventory = '-';
  private attackMove = false;
  private audio = new CombatSound();

  constructor(
    match: Lockstep | 'observe',
    private view: BattleView,
    private quit: (again?: boolean) => void,
  ) {
    this.match = match === 'observe' ? undefined : match;
    this.hero = this.match?.hero;
    this.g = this.match?.game ?? observationGame();
    this.solo = !this.match || this.match.link.mode === 'solo';
    arena.hidden = false;
    arena.classList.toggle('observing', !this.hero);
    arena.innerHTML = `<canvas id="fx"></canvas>
    <div class="score"><b id="friendly">0</b><img class="battleCrest" src="${import.meta.env.BASE_URL}crest.svg" alt=""><b id="enemy">0</b><time id="time">00:00</time><div class="coreBar"><i id="ourCore"></i><i id="theirCore"></i></div></div>
    <div class="utilities"><button data-do="scoreboard" class="plain" title="Scoreboard (Tab)" aria-label="Scoreboard">${icon('list')}</button><button class="plain sound" data-do="sound" aria-label="Toggle sound">${icon(muted ? 'mute' : 'sound')}</button><button data-do="pause" class="plain" title="Menu (Esc)" aria-label="Match menu">${icon('pause')}</button></div>
    ${this.hero ? this.playerHud(this.hero) : observerHud}
    <div id="feed"></div>
    <canvas width="540" height="540" id="mini" aria-label="${mapName} minimap" title="${mapName}"></canvas>
    <div id="board" hidden></div>`;
    this.inputButtons = Array.from(arena.querySelectorAll<HTMLButtonElement>('[data-skill]'));
    view.start(this.g, this.hero, el('#fx'), el('#mini'));
    if (!this.hero) this.observer = new Observer(this.g, this.abort.signal);
    this.bind();
    this.hud();
    this.prev = performance.now();
    if (!this.solo) {
      this.worker = new Worker(new URL('../net/pulse.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = () => this.advance(performance.now());
    }
  }

  private playerHud(p: Unit) {
    const resClass = heroes[p.hero].resource;
    return `<button id="recenter" class="outlined" data-do="follow" hidden>Follow hero</button>
    <div class="teamBar">${this.g.heroes
      .filter((a) => a.team === p.team && a !== p)
      .map(
        (u) =>
          `<button data-ally="${u.id}" title="View ${u.name}"><img alt="${u.name}" src="${heroArt[u.hero].portrait}"><time id="revive${u.id}"></time><span><i id="hp${u.id}"></i></span></button>`,
      )
      .join('')}</div>
    <div id="objective"><strong>${mapName}</strong><div>${p.lane === 3 ? 'Jungle · Buy Scorchclaw Pup' : laneNames[p.lane] + ' lane · Spend your starting gold'} <kbd>P</kbd> Shop</div><small>First wave 0:30 &nbsp; ◆ &nbsp; Jungle 1:30 &nbsp; ◆ &nbsp; Drake 5:00</small></div><div id="status" hidden></div>
    <div class="hud">
     <button class="identity" data-do="follow" title="Center camera (Space)"><img src="${heroArt[p.hero].portrait}" alt="${heroes[p.hero].name}"><b id="level">1</b></button>
     <div class="vitals"><div><strong>${heroes[p.hero].name}</strong><span id="passiveBadge"></span><span id="kda"></span></div>
      <div class="meter"><i id="hpTrail"></i><i id="hp"></i><i id="barrier"></i><span id="hpText"></span></div>
      <div class="meter mp ${resClass}"><i id="mp"></i><span id="mpText"></span></div>
      <div class="xp"><i id="xp"></i></div>
     </div>
     <div class="skills">${skillBar(p.hero, true)}<button class="ability smite" id="smiteBtn" title="Smite neutral monster · 600–1200 True Damage (F)" aria-label="Smite" data-do="smite"><i></i><b id="smiteVal">600</b><span id="smiteCd"></span><kbd>F</kbd></button><button class="ability recall" title="Recall to base · 8s / 4s Baron (B)" aria-label="Recall" data-do="recall"><kbd>B</kbd></button></div>
     <div class="shopBox">
      <button class="shopOpen" data-do="shop" title="Item shop (P)"><span>${icon('coin')}<b id="gold"></b></span>Shop <kbd>P</kbd></button>
      <div id="equipped"></div>
     </div>
    </div>`;
  }

  private get paused() {
    return this.solo && this.state !== 'playing';
  }
  private walk() {
    const down = (s: string) => Number(this.keySet.has(s));
    this.match?.issue({
      type: 'walk',
      x: down('ArrowRight') - down('ArrowLeft'),
      z: down('ArrowDown') - down('ArrowUp'),
    });
  }
  private stopInput() {
    if (this.keySet.size) {
      this.keySet.clear();
      this.walk();
    }
    this.pan = false;
    this.hold = -1;
    this.view.aim = -1;
    this.attackMove = this.view.range = false;
    tip.hidden = true;
    el('#board').hidden = true;
  }

  private cast(index: number) {
    if (!this.match) return;
    const p = this.match.hero,
      h = heroes[p.hero];
    this.hold = this.view.aim = -1;
    tip.hidden = true;
    if (!p.alive) return;
    if (p.isRecastReady(index, this.g.tick)) {
      this.match.issue({ type: 'cast', index, ...this.view.cursor });
      return;
    }
    if (index === 3 && p.level < 6) {
      notice('Ultimate unlocks at level 6');
      return;
    }
    if (!p.ranks[index] && !p.canLearn(index)) {
      notice('You need a skill point');
      return;
    }
    if (p.cooldowns[index]) return;
    if (p.hero === 'fee' && index === 0 && p.focusStacks < 4) {
      notice('Requires 4 Focus stacks from basic attacks');
      return;
    }
    if (p.hero === 'yan' && index === 1 && p.cooldowns[0] <= 0 && p.cooldowns[2] <= 0) {
      notice('Requires Time Bomb or Time Warp on cooldown');
      return;
    }
    if (h.skills[index].maxCharges && p.ranks[index] > 0 && p.eCharges <= 0) {
      notice('Hawkshot is recharging');
      return;
    }
    if (h.resource !== 'none' && p.mana < p.skillCost(index)) {
      notice(h.resource === 'energy' ? 'Not enough Energy' : 'Not enough Mana');
      return;
    }
    this.match.issue({ type: 'cast', index, ...this.view.cursor });
  }

  private bind() {
    const opts = { signal: this.abort.signal };
    const match = this.match;
    const view = this.view,
      screen = el('#view');
    const point = (e: PointerEvent) => {
      this.x = e.clientX;
      this.y = e.clientY;
      view.pointer(this.x, this.y);
    };
    screen.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    screen.addEventListener(
      'pointermove',
      (e) => {
        if (this.pan) view.pan(e.clientX - this.x, e.clientY - this.y);
        point(e);
      },
      opts,
    );
    screen.addEventListener(
      'pointerdown',
      (e) => {
        if (!modal.hidden) return;
        point(e);
        el('#board').hidden = true;
        tip.hidden = true;
        if (!match || e.button === 1) {
          this.pan = true;
          screen.setPointerCapture(e.pointerId);
          e.preventDefault();
          return;
        }
        if (this.attackMove) {
          this.attackMove = view.range = false;
          if (e.button === 0 && match.hero.alive) {
            if (view.hover >= 0) match.issue({ type: 'attack', id: view.hover });
            else {
              match.issue({ type: 'attackMove', ...view.cursor });
              view.moveMark(view.cursor);
            }
          }
          return;
        }
        if (view.aim >= 0) {
          if (e.button === 2) {
            view.aim = this.hold = -1;
            return;
          }
          this.cast(view.aim);
          return;
        }
        if (!match.hero.alive) return;
        if (view.hover >= 0) match.issue({ type: 'attack', id: view.hover });
        else {
          match.issue({ type: 'move', ...view.cursor });
          view.moveMark(view.cursor);
        }
      },
      opts,
    );
    const release = () => (this.pan = false);
    window.addEventListener('pointerup', release, opts);
    window.addEventListener('pointercancel', release, opts);
    screen.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const steps =
          e.deltaMode === WheelEvent.DOM_DELTA_PIXEL
            ? clamp(e.deltaY / 78, 1)
            : Math.sign(e.deltaY);
        view.zoomBy(steps * 1.75);
      },
      { ...opts, passive: false },
    );
    window.addEventListener('blur', () => this.stopInput(), opts);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey) return;
        const k = e.key.toUpperCase();
        if (this.ended) {
          if (k === 'ESCAPE' && !e.repeat) this.quit();
          return;
        }
        if (e.ctrlKey || (e.shiftKey && keys.includes(k))) {
          const index = keys.indexOf(k);
          if (match && index !== -1 && modal.hidden) {
            e.preventDefault();
            if (!e.repeat && match.hero.canLearn(index)) match.issue({ type: 'learn', index });
          }
          return;
        }
        if (modal.hidden && (k === 'TAB' || k === ' ')) e.preventDefault();
        if (e.repeat) return;
        if (k === 'ESCAPE') {
          if (this.attackMove || view.aim !== -1 || !el('#board').hidden) this.stopInput();
          else this.state === 'playing' ? this.menu() : this.action('close');
          return;
        }
        if (modal.hidden && k === ' ') this.action('follow');
        if (modal.hidden && k === 'TAB') this.board(true);
        if (!match) return;
        if (k === 'P' && (this.state === 'shop' || this.state === 'playing')) {
          this.state === 'shop' ? this.resume() : this.shop();
          return;
        }
        if (!modal.hidden) return;
        // Hotkeys 1..6 activate item slots (Health Potion, Stridebreaker, Zhonya's Hourglass)
        if (e.key >= '1' && e.key <= '6') {
          match.issue({ type: 'useItem', index: Number(e.key) - 1 });
          return;
        }
        const i = keys.indexOf(k);
        if (k === 'A') {
          this.hold = view.aim = -1;
          this.attackMove = view.range = true;
        }
        if (i >= 0) {
          if (this.attackMove) this.attackMove = view.range = false;
          this.hold = view.aim = i;
          view.pointer(this.x, this.y);
        }
        if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          this.keySet.add(e.key);
          this.walk();
        }
        if (k === 'SHIFT') view.range = true;
        if (k === 'F') this.action('smite');
        if (k === 'B') this.action('recall');
        if (k === 'X' || k === 'S') {
          this.stopInput();
          match.issue({ type: 'stop' });
        }
      },
      opts,
    );
    window.addEventListener(
      'keyup',
      (e) => {
        const k = e.key.toUpperCase();
        if (this.keySet.delete(e.key)) this.walk();
        if (k === 'TAB') this.board(false);
        if (k === 'SHIFT' && !this.attackMove) view.range = false;
        const i = keys.indexOf(k);
        if (i >= 0 && this.hold === i && this.state === 'playing') this.cast(i);
      },
      opts,
    );

    const map = el('#mini');
    const mapPos = (e: PointerEvent) => {
      const rect = map.getBoundingClientRect();
      return pt(
        clamp(
          Math.round(((e.clientX - rect.left - map.clientLeft) / map.clientWidth - 0.5) * MAP_SPAN),
          LIMIT,
        ),
        clamp(
          Math.round(((e.clientY - rect.top - map.clientTop) / map.clientHeight - 0.5) * MAP_SPAN),
          LIMIT,
        ),
      );
    };
    map.oncontextmenu = (e) => e.preventDefault();
    map.onpointerdown = (e) => {
      const p = mapPos(e);
      if (match && e.button === 2) {
        match.issue({ type: 'move', ...p });
        view.moveMark(p);
      } else {
        map.setPointerCapture(e.pointerId);
        view.focus(p);
      }
    };
    map.onpointermove = (e) => {
      if (map.hasPointerCapture(e.pointerId)) view.focus(mapPos(e));
    };
    if (!match) return;
    const portrait = el('.identity');
    portrait.onmouseenter = () => heroTip(match.hero.hero, portrait, match.hero);
    portrait.onmouseleave = () => (tip.hidden = true);

    el('#equipped').onclick = (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-use-slot]');
      if (b) match.issue({ type: 'useItem', index: Number(b.dataset.useSlot) });
    };

    this.inputButtons.forEach((b, i) => {
      const learn = el<HTMLButtonElement>('[data-learn="' + i + '"]');
      learn.onclick = () => match.issue({ type: 'learn', index: i });
      b.onmouseenter = () => skillTip(match.hero.hero, i, b, match.hero);
      b.onmouseleave = () => (tip.hidden = true);
      b.onclick = () => {
        tip.hidden = true;
        if (this.attackMove) this.attackMove = view.range = false;
        if (match.hero.aimShape(i, this.g.tick) === 'self' || !match.hero.canCast(i, this.g.tick))
          this.cast(i);
        else {
          view.aim = view.aim === i ? -1 : i;
          this.hold = -1;
        }
      };
    });

    arena
      .querySelectorAll<HTMLButtonElement>('[data-ally]')
      .forEach((b) => (b.onclick = () => view.focus(this.g.heroes[Number(b.dataset.ally)])));
  }

  private resume() {
    this.state = 'playing';
    if (this.solo) pauseMatchAudio(false);
    this.store = undefined;
    dismiss();
    this.prev = performance.now();
    this.accumulator = 0;
  }
  private menu() {
    this.stopInput();
    if (this.solo) pauseMatchAudio(true);
    this.observer?.stop();
    this.state = 'menu';
    dialog(
      `<div class="overline">${mapName}</div><h2>${this.solo ? 'Paused' : 'Match menu'}</h2><p>${this.observer ? 'Observation paused. Drag to pan and press Space to follow the action.' : this.solo ? instructions : 'The online match keeps running.'}</p>
   <button data-do="close" class="gold">Resume</button>
   <button data-do="controls" class="outlined">Controls</button>
   <button data-do="fullscreen" class="outlined">Fullscreen</button>
   <button data-do="leave" class="plain">Leave match</button>`,
      'menu',
    );
  }
  action(action: string) {
    switch (action) {
      case 'pause':
        this.menu();
        break;
      case 'close':
        if (this.ended) {
          this.quit();
          return;
        }
        if (this.state === 'controls' || this.state === 'leave') this.menu();
        else this.resume();
        break;
      case 'controls':
        this.state = 'controls';
        if (this.observer) observerControls();
        else controls();
        break;
      case 'camera':
        if (this.observer) this.view.follow = !this.view.follow;
        break;
      case 'narration':
        this.observer?.toggleVoice();
        break;
      case 'follow':
        this.view.follow = true;
        break;
      case 'scoreboard':
        this.board(!!el('#board').hidden);
        break;
      case 'recall':
        this.match?.issue({ type: 'recall' });
        break;
      case 'smite': {
        if (!this.match) return;
        const hovered = this.g.get(this.view.hover);
        const id = hovered?.kind === 'monster' && hovered.alive ? hovered.id : -1;
        if (this.match.hero.smiteCharges <= 0) {
          notice('Smite is recharging');
          return;
        }
        if (this.match.hero.smiteCd > 0) return;
        this.match.issue({ type: 'smite', id });
        break;
      }
      case 'shopRecall':
        this.resume();
        this.match?.issue({ type: 'recall' });
        break;
      case 'shop':
        this.shop();
        break;
      case 'leave':
        this.state = 'leave';
        dialog(`<h2>Leave match?</h2><p>${this.solo ? 'This match will end.' : this.match?.hosting ? 'Leaving ends the match for everyone.' : 'A bot will take your place.'}</p>
       <div class="buttons"><button class="outlined" data-do="close">Stay</button><button class="gold" data-do="exit">Leave</button></div>`);
        break;
      case 'exit':
        this.quit();
        break;
      case 'again':
        if (this.ended && this.solo) this.quit(true);
        break;
    }
  }

  private board(visible: boolean) {
    const board = el('#board');
    board.hidden = !visible;
    if (this.hero) el('#objective').hidden = visible || this.g.tick > 140;
    if (!visible) return;
    const row = (u: Unit) => {
      const bounty = shutdown(u.spree);
      return `<div class="stat ${u === this.hero ? 'mine' : ''}"><span><img src="${heroArt[u.hero].portrait}" alt="${heroes[u.hero].name}" title="${heroes[u.hero].name}">${u.name} ${u.bot ? '<small>AI</small>' : ''}${bounty ? `<small class="bounty">+${bounty}g</small>` : ''}</span><b>${u.level}</b><b>${u.kills} / ${u.deaths} / ${u.assists}</b><b>${u.cs}</b><b>${u.earned}</b><span class="loadout">${u.items.map(itemIcon).join('')}</span></div>`;
    };
    board.innerHTML = teamNames
      .map(
        (name, team) =>
          `<div class="stat heading"><strong>${name} · ${this.g.drakes[team]} Drake${this.g.drakes[team] === 1 ? '' : 's'}${this.g.barons[team] ? ` · ${this.g.barons[team]} Baron` : ''}${this.g.soulTeam === team ? ' · Soul' : ''}</strong><span>Lvl</span><span>K / D / A</span><span>CS</span><span>Gold</span><span>Items</span></div>${this.g.heroes
            .filter((u) => u.team === team)
            .map(row)
            .join('')}`,
      )
      .join('');
  }

  private shop() {
    const match = this.match;
    if (!match) return;
    this.stopInput();
    if (this.solo) pauseMatchAudio(true);
    this.state = 'shop';
    this.store = new Shop(
      match.hero,
      (type, index) => {
        if (match.trade(type, index)) {
          this.events();
          this.hud();
        }
      },
      this.g.tick,
    );
  }

  private feed(s: string, killer?: Unit, victim?: Unit) {
    const item = document.createElement('div');
    item.textContent = s;
    for (const u of [killer, victim]) {
      if (u?.kind !== 'hero') continue;
      const portrait = new Image();
      portrait.src = heroArt[u.hero].portrait;
      portrait.alt = heroes[u.hero].name;
      portrait.className = u.team === (this.hero?.team ?? 0) ? 'ally' : 'foe';
      if (u === killer) item.prepend(portrait);
      else item.append(portrait);
    }
    el('#feed').prepend(item);
    window.setTimeout(() => item.remove(), 3800);
  }

  private events() {
    this.observer?.tick();
    for (const e of this.g.effects) {
      const target = this.g.get(e.to),
        from = this.g.get(e.from);
      if (e.kind === 'fall' && target) {
        if (target.kind === 'hero') {
          const killer =
            this.observer && from?.kind === 'hero' ? who(from) : (from?.idLabel ?? 'Minion');
          const victim = this.observer ? who(target) : target === this.hero ? 'you' : target.name;
          this.feed(`${killer} defeated ${victim}`, from, target);
        }
        if (target.kind === 'tower' && this.hero)
          this.feed(
            target.team === this.hero.team
              ? `An allied ${target.idLabel} fell`
              : `Enemy ${target.idLabel} destroyed`,
          );
      }
      if (e.kind === 'inhib' && target && this.hero) {
        this.feed(
          target.team === this.hero.team
            ? `Allied ${laneNames[target.lane]} Inhibitor destroyed!`
            : `Enemy ${laneNames[target.lane]} Inhibitor destroyed — Super Minions deployed!`,
        );
      }
      if (e.kind === 'objective' && from) {
        const teamName = teamNames[from.team];
        const msg =
          e.value === 5
            ? `${teamName} slew Baron Nashor — Hand of Baron!`
            : e.value === 4
              ? `${teamName} slew Rift Herald — Siege Ram deployed!`
              : e.value === 3
                ? `${teamName} slew Elder Dragon — Aspect of the Dragon!`
                : e.value === 2
                  ? `${teamName} claimed the Dragon Soul!`
                  : `${teamName} slew the ${target?.idLabel ?? 'Elemental Drake'}!`;
        this.feed(msg, from);
        cue(e.value <= 3 ? 'dragon' : 'void', 0.84);
      }
      if (this.hero && e.from === this.hero.id) {
        if (e.kind === 'level') {
          cue('level');
          notice(
            'Level ' +
              this.hero.level +
              (this.hero.canLearn(3) ? ' · Ultimate upgrade available' : ' · +1 skill point'),
          );
        }
        if (e.kind === 'blocked')
          notice(target?.kind === 'core' ? instructions : 'Destroy the outer structures first');
        if (e.kind === 'buy' || e.kind === 'sell') {
          cue('buy');
          if (this.state !== 'shop')
            notice(gear[e.value].name + (e.kind === 'buy' ? ' equipped' : ' sold'));
        }
        if (e.kind === 'spawn' || e.kind === 'recall') this.view.follow = true;
      }
    }
  }

  private hud() {
    const p = this.hero,
      g = this.g,
      team = p?.team ?? 0;
    text('#time', clock(g.tick));
    text('#friendly', kills(g, team));
    text('#enemy', kills(g, 1 - team));
    width('#ourCore', g.cores[team].hp / g.cores[team].max);
    width('#theirCore', g.cores[1 - team].hp / g.cores[1 - team].max);
    if (!el('#board').hidden && g.tick % 10 === 0) this.board(true);
    if (!p) return;
    const h = heroes[p.hero];
    width('#hp', p.hp / p.max);
    width('#hpTrail', p.hp / p.max);
    const shield = p.totalShield;
    width('#barrier', shield / p.max);
    text('#hpText', p.hp + ' / ' + p.max + (shield ? '  +' + shield : ''));

    if (h.resource === 'none') {
      width('#mp', p.courageStacks / 120);
      text('#mpText', `Courage ${p.courageStacks} / 120`);
    } else {
      const rMax = Math.max(1, p.resourceMax);
      width('#mp', p.mana / rMax);
      text('#mpText', p.mana + ' / ' + rMax);
    }

    const badge =
      p.hero === 'fee'
        ? p.qActive > 0
          ? 'Flurry'
          : `Focus ${p.focusStacks}/4`
        : p.hero === 'azura'
          ? p.echoCount === 2
            ? 'Echo Ready!'
            : `Echo ${p.echoCount}/2`
          : p.hero === 'masamune'
            ? p.passiveReady > 0
              ? 'Kama Ready'
              : p.invis
                ? 'Shroud'
                : ''
            : p.hero === 'lancelot'
              ? p.qEmpower > 0
                ? 'Strike Ready'
                : ''
              : p.hero === 'efrigid'
                ? p.clawId >= 0
                  ? 'E2 Blink'
                  : ''
                : p.hero === 'connie'
                  ? `Range ${p.effectiveRange}`
                  : p.hero === 'leif'
                    ? p.ramId >= 0 && !p.ramRedirected
                      ? 'R2 Ram'
                      : p.canForge && !p.inBase
                        ? 'Forge Ready'
                        : ''
                    : p.hero === 'yan'
                      ? p.bottleXp >= 10
                        ? `Bottle ${Math.floor(p.bottleXp / 10)} XP`
                        : ''
                      : p.hero === 'hogan'
                        ? p.ragTicks > 0
                          ? 'Ragnarok'
                          : p.berserkerRatio > 0.05
                            ? `+${Math.round((50 + ((p.level - 1) * 50) / 17) * p.berserkerRatio)}% Rage`
                            : ''
                        : p.rBarrageShots > 0
                          ? `${p.rBarrageShots} Barrages`
                          : p.qChargeAt >= 0
                            ? 'Charging Q'
                            : p.manaSurgeCd === 0
                              ? 'Surge Ready'
                              : '';
    const buffs: string[] = [];
    if (p.alive && brushAt(p) >= 0) buffs.push(g.tick < p.brushRevealUntil ? 'Brush (Revealed)' : 'In Brush');
    if (p.blueBuff > 0) buffs.push('Blue');
    if (p.redBuff > 0) buffs.push('Red');
    if (p.baronBuff > 0) buffs.push('Baron');
    if (p.elderBuff > 0) buffs.push('Elder');
    text('#passiveBadge', [badge, ...buffs].filter(Boolean).join(' · '));

    const smiteBtn = el('#smiteBtn');
    const sDmg = smiteDamage(p, g.tick);
    text('#smiteVal', sDmg);
    const empty = p.smiteCharges === 0;
    const smiteWait = Math.max(p.smiteCd, empty ? p.smiteRecharge : 0);
    smiteBtn.classList.toggle('unavailable', empty || p.smiteCd > 0 || !p.alive);
    cooldown(smiteBtn, smiteWait, empty ? SMITE_RECHARGE : SMITE_CD, String(p.smiteCharges));
    el('.hud .recall').classList.toggle('aiming', p.recall > 0);
    smiteBtn.title = `Smite neutral monster (${sDmg} True Damage · ${p.smiteCharges}/2 charges · F)`;

    width('#xp', p.level === LEVEL_CAP ? 1 : p.xp / xpToNext(p.level));
    text('#kda', p.kills + ' / ' + p.deaths + ' / ' + p.assists);
    text('#level', p.level);
    text('#gold', p.gold);

    const invKey = p.items.join(',') + '|' + p.itemCds.map((c) => Math.ceil(c / HZ)).join(',');
    if (invKey !== this.inventory) {
      this.inventory = invKey;
      el('#equipped').innerHTML = Array.from({ length: SLOTS }, (_, slot) => {
        const id = p.items[slot];
        if (id === undefined) return '<i class="emptySlot"></i>';
        const cd = Math.ceil(p.itemCds[slot] / HZ);
        const active = gear[id].active ? ` data-use-slot="${slot}"` : '';
        return `<button class="hudItem"${active} title="${gear[id].name} (${slot + 1})">${itemIcon(id)}<kbd>${slot + 1}</kbd>${cd > 0 ? `<em>${cd}</em>` : ''}</button>`;
      }).join('');
    }

    const next = recommended(p.hero, p.items, p.gold, g.tick, p.lane === 3);
    const forgeBlocked =
      p.hero === 'leif' && p.alive && !p.inBase && next >= 0 && gear[next].tier === 'consumable';
    el('.shopOpen').classList.toggle(
      'affordable',
      p.canShop && !forgeBlocked && next >= 0 && p.gold >= purchase(p.items, next).cost,
    );
    for (const u of g.heroes)
      if (u.team === team && u !== p) {
        width('#hp' + u.id, u.hp / u.max);
        text('#revive' + u.id, u.alive ? '' : Math.ceil(u.respawn / HZ));
      }

    this.inputButtons.forEach((b, i) => {
      const n = p.cooldowns[i],
        locked = i === 3 && p.level < 6;
      const recast = p.isRecastReady(i, g.tick);
      const slot = b.parentElement!;
      slot.querySelector<HTMLButtonElement>('[data-learn]')!.hidden = !p.canLearn(i);
      slot
        .querySelectorAll('.ranks i')
        .forEach((pip, k) => pip.classList.toggle('filled', k < p.ranks[i]));
      b.classList.toggle('unavailable', !p.canCast(i, g.tick));
      b.classList.toggle('aiming', i === this.view.aim || recast);
      const charges = !!h.skills[i].maxCharges && p.ranks[i] > 0;
      const waiting = charges && !p.eCharges;
      const barrageActive = p.hero === 'bolton' && i === 3 && p.rBarrageShots > 0;
      const label = locked
        ? 'Lv 6'
        : barrageActive
          ? String(p.rBarrageShots)
          : recast
            ? keys[i] + '2'
            : charges
              ? String(p.eCharges)
              : '';
      b.classList.toggle('charges', charges || barrageActive);
      cooldown(
        b,
        recast || barrageActive || locked ? 0 : waiting ? p.eRecharge : n,
        waiting ? p.rechargeTicks(i) : p.cooldown(i),
        label,
      );
    });

    const danger = g.towers.some((t) => t.targeting(p));
    const message = this.match?.waiting
      ? 'Waiting for players…'
      : !p.alive
        ? 'Respawn in ' + Math.ceil(p.respawn / HZ) + 's'
        : p.recall
          ? 'Recalling  ·  ' + Math.ceil(p.recall / HZ) + 's'
          : p.chronoReviveAt > 0
            ? 'Chronoshift Reviving'
            : p.stasis
              ? 'Stasis (Invulnerable)'
              : p.unstoppable > 0
                ? 'Unstoppable'
                : p.stun
                  ? 'Stunned'
                  : p.charm
                    ? 'Charmed'
                    : p.root
                      ? 'Rooted'
                      : p.silence
                        ? 'Silenced'
                        : p.rBarrageShots > 0
                          ? `Rite of the Arcane · ${p.rBarrageShots} left`
                          : p.qChargeAt >= 0
                            ? 'Charging Arcanopulse'
                            : danger
                              ? 'Turret Aggro · Leave the red circle'
                              : p.hold
                                ? 'Holding fire'
                                : this.attackMove
                                  ? 'Click to attack-move'
                                  : '';
    const status = el('#status');
    status.hidden = !message;
    status.classList.toggle('threat', danger);
    status.textContent = message;
    if (p.recall)
      status.style.setProperty('--recall', (1 - p.recall / p.recallDuration) * 100 + '%');
    else status.style.setProperty('--recall', '0%');
    el('#objective').hidden = g.tick > 140 || !el('#board').hidden;
    if (this.state === 'shop') this.store?.update(g.tick);
  }

  private finish() {
    this.ended = true;
    this.stopInput();
    this.state = 'end';
    this.worker?.terminate();
    const g = this.g,
      p = this.hero;
    setMusic();
    el('#notice').hidden = true;
    if (!p) {
      cue('victory');
      const closing = this.observer?.narrator.current;
      dialog(
        `<div class="overline">${mapName} · ${clock(g.tick)}</div>
        <h2>${teamNames[g.winner]} wins</h2>
        <div class="resultScore">
          <div>${teamNames[0]} kills<b>${kills(g, 0)}</b></div>
          <div><img class="battleCrest" src="${import.meta.env.BASE_URL}crest.svg" alt=""></div>
          <div>${teamNames[1]} kills<b>${kills(g, 1)}</b></div>
        </div>
        <p>${closing?.text}</p>
        ${closing?.detail ? `<p>${closing.detail}</p>` : ''}
        <div class="buttons"><button class="outlined" data-do="exit">Hero select</button>
        <button class="gold" data-do="again">Watch again</button></div>`,
        'results victory',
      );
      return;
    }
    const win = g.winner === p.team;
    const outcome = this.match?.error ? 'interrupted' : win ? 'victory' : 'defeat';
    if (outcome !== 'interrupted') cue(outcome);
    const result = this.match?.error ? 'Match ended' : win ? 'Victory' : 'Defeat';
    const h = heroes[p.hero];
    const slots = Array.from({ length: SLOTS }, (_, i) =>
      p.items[i] === undefined ? '<i class="emptySlot"></i>' : itemIcon(p.items[i]),
    );
    dialog(
      `<div class="overline">${mapName} · ${clock(g.tick)}</div>
    <h2>${result}</h2>
    <div class="resultScore">
      <div>Allied kills<b>${kills(g, p.team)}</b></div>
      <div class="medal"><img src="${heroArt[p.hero].portrait}" alt="${h.name}"><b>${h.name} · Lv ${p.level}</b></div>
      <div>Enemy kills<b>${kills(g, 1 - p.team)}</b></div>
    </div>
    <p>${this.match?.error || 'The ' + teamNames[1 - g.winner] + ' Nexus has been destroyed.'}</p>
    <div class="resultStats">
      <div>K / D / A<b>${p.kills} / ${p.deaths} / ${p.assists}</b></div>
      <div>Creep score<b>${p.cs}</b></div>
      <div>Gold earned<b>${p.earned}</b></div>
    </div>
    <div class="loadout" aria-label="Final items">${slots.join('')}</div>
    <div class="buttons"><button class="${this.solo ? 'outlined' : 'gold'}" data-do="exit">Hero select</button>
    ${this.solo ? '<button class="gold" data-do="again">Play again</button>' : ''}</div>`,
      'results ' + outcome,
    );
  }

  private advance(now: number) {
    if (this.ended || now < this.prev) return;
    const dt = now - this.prev;
    this.prev = now;
    if (this.paused) return;
    this.accumulator = Math.min(this.accumulator + dt, STEP * 8);
    let changed = false;
    while (this.accumulator >= STEP) {
      if (!this.match) {
        this.g.step({ tick: this.g.tick, orders: [], leavers: [] });
      } else if (!this.match.advance(now)) {
        this.accumulator = Math.min(this.accumulator, STEP * 2);
        break;
      }
      this.events();
      const { events, center } = this.view.sync();
      if (!muted && !document.hidden) {
        // A cut is announced before this frame is drawn. Hear the new
        // location on the same tick, including the hit that caused the cut.
        const listener = this.observer && this.view.follow ? this.observer.narrator.focus : center;
        const line = this.audio.tick(this.g, this.hero, events, listener, playCombat);
        if (line && this.hero) speak(this.hero.hero, line);
      }
      this.accumulator -= STEP;
      changed = true;
      if (this.g.winner !== -1) break;
    }
    if (changed || this.match?.waiting) this.hud();
    if (this.g.winner !== -1 || this.match?.error) this.finish();
  }

  draw(now: number, dt: number) {
    this.advance(now);
    if (!this.pan) this.view.pointer(this.x, this.y);
    if (this.observer) this.observer.camera(this.view.follow);
    else el('#recenter').hidden = this.view.follow;
    this.view.draw(
      this.paused || this.ended ? 0 : dt,
      this.accumulator / STEP,
      this.observer?.narrator.focus,
    );
  }

  destroy() {
    setMusic();
    this.worker?.terminate();
    this.abort.abort();
    this.view.clear();
    el('#view').style.cursor = '';
    arena.hidden = true;
    arena.innerHTML = '';
    el('#notice').hidden = true;
    dismiss();
  }
}
