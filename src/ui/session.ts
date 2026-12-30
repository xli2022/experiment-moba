import { Game, Unit, bounty, MP, RECALL } from '../game/game';
import { STEP, HZ } from '../game/commands';
import { gear, heroes, keys } from '../game/heroes';
import { heroArt } from '../render/heroArt';
import { clamp, pt, mapName } from '../game/map';
import type { Lockstep } from '../net/lockstep';
import type { BattleView } from '../render/battle';
import { dialog, el, skillBar, tip, modal, skillTip, notice, dismiss, controls } from './common';
import { icon } from './icons';
import { cue, muted } from './sound';

const clock = (tick: number) =>
  [Math.floor(tick / HZ / 60), Math.floor(tick / HZ) % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
const instructions = 'Destroy both towers in a lane to expose the enemy Core.';
const width = (n: string, v: number) =>
  (el(n).style.width = Math.max(0, Math.min(100, v * 100)) + '%');
const text = (n: string, t: string | number) => {
  const a = el(n);
  if (a.textContent !== String(t)) a.textContent = String(t);
};
const arena = el('#arena');
export class Session {
  readonly g: Game;
  readonly hero: Unit;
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
  private shopGold = -1;
  constructor(
    private match: Lockstep,
    private view: BattleView,
    private quit: () => void,
  ) {
    this.g = match.game;
    this.hero = match.hero;
    this.solo = match.link.mode === 'solo';
    const p = this.hero;
    arena.hidden = false;
    arena.innerHTML = `<canvas id="fx"></canvas>
    <div class="score"><b id="friendly">0</b><img class="battleCrest" src="${import.meta.env.BASE_URL}crest.svg" alt=""><b id="enemy">0</b><time id="time">00:00</time><div class="coreBar"><i id="ourCore"></i><i id="theirCore"></i></div></div>
    <div class="utilities"><button data-do="scoreboard" class="plain" title="Scoreboard (Tab)" aria-label="Scoreboard">${icon('list')}</button><button class="plain sound" data-do="sound" aria-label="Toggle sound">${icon(muted ? 'mute' : 'sound')}</button><button data-do="pause" class="plain" title="Menu (Esc)" aria-label="Match menu">${icon('pause')}</button></div>
    <div class="teamBar">${this.g.heroes
      .filter((a) => a.team === p.team && a !== p)
      .map(
        (u) =>
          `<button data-ally="${u.id}" title="Follow ${u.name}"><img alt="${u.name}" src="${heroArt[u.hero].portrait}"><span><i id="hp${u.id}"></i></span></button>`,
      )
      .join('')}</div>
    <div id="feed"></div>
    <div id="objective"><strong>${mapName}</strong>${instructions}</div><div id="status" hidden></div>
    <div class="hud">
     <button class="identity" data-do="follow" title="Center camera (Space)"><img src="${heroArt[p.hero].portrait}" alt="${heroes[p.hero].name}"><b id="level">1</b></button>
     <div class="vitals"><div><strong>${heroes[p.hero].name}</strong><span id="kda"></span></div>
      <div class="meter"><i id="hp"></i><span id="hpText"></span></div>
      <div class="meter mp"><i id="mp"></i><span id="mpText"></span></div>
      <div class="xp"><i id="xp"></i></div>
     </div>
     <div class="skills">${skillBar(p.hero)}<button class="ability recall" title="Recall to base (B)" aria-label="Recall" data-do="recall">${icon('home')}<kbd>B</kbd></button></div>
     <button class="shopOpen" data-do="shop" title="Item shop (P)"><span>${icon('coin')}<b id="gold"></b></span>Shop <kbd>P</kbd></button>
    </div>
    <canvas width="360" height="360" id="mini" aria-label="${mapName} minimap" title="${mapName}"></canvas>
    <button id="recenter" class="outlined" data-do="follow" hidden>Follow hero</button>
    <div id="board" hidden></div>`;
    this.inputButtons = Array.from(arena.querySelectorAll<HTMLButtonElement>('[data-skill]'));
    view.start(this.g, match.slot, el('#fx'), el('#mini'));
    this.bind();
    this.hud();
    this.prev = performance.now();
    if (!this.solo) {
      this.worker = new Worker(new URL('../net/pulse.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = () => this.advance(performance.now());
    }
  }
  private get paused() {
    return this.solo && this.state !== 'playing';
  }
  private walk() {
    const down = (s: string) => Number(this.keySet.has(s));
    this.match.issue({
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
    this.view.range = false;
    tip.hidden = true;
    el('#board').hidden = true;
  }
  private cast(index: number) {
    const p = this.hero,
      s = heroes[p.hero].skills[index];
    this.hold = this.view.aim = -1;
    tip.hidden = true;
    if (!p.alive) return;
    if (index === 3 && p.level < 3) {
      notice('Ultimate unlocks at level 3');
      return;
    }
    if (p.cooldowns[index]) return;
    if (p.mana < s.mana) {
      notice('Not enough mana');
      return;
    }
    this.match.issue({ type: 'cast', index, ...this.view.cursor });
  }
  private bind() {
    const opts = { signal: this.abort.signal };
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
        if (this.pan) {
          view.pan(e.clientX - this.x, e.clientY - this.y);
        }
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
        if (e.button === 1) {
          this.pan = true;
          screen.setPointerCapture(e.pointerId);
          e.preventDefault();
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
        if (!this.hero.alive) return;
        if (view.hover >= 0) this.match.issue({ type: 'attack', id: view.hover });
        else {
          this.match.issue({ type: 'move', ...view.cursor });
          view.moveMark(view.cursor);
        }
      },
      opts,
    );
    window.addEventListener('pointerup', () => (this.pan = false), opts);
    screen.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        view.zoom = clamp(view.zoom + Math.sign(e.deltaY) * 1.75, 36, 15);
      },
      { ...opts, passive: false },
    );
    window.addEventListener('blur', () => this.stopInput(), opts);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || this.ended) return;
        const k = e.key.toUpperCase();
        if (k === 'TAB' || k === ' ') e.preventDefault();
        if (e.repeat) return;
        if (k === 'ESCAPE') {
          if (view.aim !== -1 || !el('#board').hidden) this.stopInput();
          else this.state === 'playing' ? this.menu() : this.action('close');
          return;
        }
        if (k === 'P' && (this.state === 'shop' || this.state === 'playing')) {
          this.state === 'shop' ? this.resume() : this.shop();
          return;
        }
        if (!modal.hidden) return;
        const i = keys.indexOf(k);
        if (i >= 0) {
          this.hold = view.aim = i;
          view.pointer(this.x, this.y);
        }
        if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          this.keySet.add(e.key);
          this.walk();
        }
        if (k === ' ') this.action('follow');
        if (k === 'TAB') this.board(true);
        if (k === 'SHIFT') view.range = true;
        if (k === 'B') this.action('recall');
        if (k === 'X') this.match.issue({ type: 'stop' });
      },
      opts,
    );
    window.addEventListener(
      'keyup',
      (e) => {
        const k = e.key.toUpperCase();
        if (this.keySet.delete(e.key)) this.walk();
        if (k === 'TAB') this.board(false);
        if (k === 'SHIFT') view.range = false;
        const i = keys.indexOf(k);
        if (i >= 0 && this.hold === i && this.state === 'playing') this.cast(i);
      },
      opts,
    );
    this.inputButtons.forEach((b, i) => {
      b.onmouseenter = () => skillTip(this.hero.hero, i, b);
      b.onmouseleave = () => (tip.hidden = true);
      b.onclick = () => {
        tip.hidden = true;
        const s = heroes[this.hero.hero].skills[i];
        if (s.shape === 'self' || !this.hero.canCast(i)) this.cast(i);
        else {
          view.aim = view.aim === i ? -1 : i;
          this.hold = -1;
        }
      };
    });
    const map = el('#mini');
    const mapPos = (e: PointerEvent) => {
      const rect = map.getBoundingClientRect();
      return pt(
        clamp(Math.round(((e.clientX - rect.left) / rect.width - 0.5) * 10000), 4640),
        clamp(Math.round(((e.clientY - rect.top) / rect.height - 0.5) * 10000), 4640),
      );
    };
    map.oncontextmenu = (e) => e.preventDefault();
    map.onpointerdown = (e) => {
      const p = mapPos(e);
      if (e.button === 2) {
        this.match.issue({ type: 'move', ...p });
        view.moveMark(p);
      } else {
        map.setPointerCapture(e.pointerId);
        view.focus(p);
      }
    };
    map.onpointermove = (e) => {
      if (map.hasPointerCapture(e.pointerId)) view.focus(mapPos(e));
    };
    arena
      .querySelectorAll<HTMLButtonElement>('[data-ally]')
      .forEach((b) => (b.onclick = () => view.focus(this.g.heroes[Number(b.dataset.ally)])));
  }
  private resume() {
    this.state = 'playing';
    dismiss();
    this.prev = performance.now();
    this.accumulator = 0;
  }
  private menu() {
    this.stopInput();
    this.state = 'menu';
    dialog(
      `<div class="overline">${mapName}</div><h2>${this.solo ? 'Paused' : 'Match menu'}</h2><p>${this.solo ? instructions : 'The online match keeps running.'}</p>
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
        controls();
        break;
      case 'follow':
        this.view.follow = true;
        break;
      case 'scoreboard':
        this.board(!!el('#board').hidden);
        break;
      case 'recall':
        this.match.issue({ type: 'recall' });
        break;
      case 'shop':
        this.shop();
        break;
      case 'leave':
        this.state = 'leave';
        dialog(`<h2>Leave match?</h2><p>${this.solo ? 'This match will end.' : this.match.hosting ? 'Leaving ends the match for everyone.' : 'A bot will take your place.'}</p>
       <div class="buttons"><button class="outlined" data-do="close">Stay</button><button class="gold" data-do="exit">Leave</button></div>`);
        break;
      case 'exit':
        this.quit();
        break;
    }
  }
  private board(visible: boolean) {
    const board = el('#board');
    board.hidden = !visible;
    if (!visible) return;
    const row = (u: Unit) =>
      `<div class="stat ${u === this.hero ? 'mine' : ''}"><span><img src="${heroArt[u.hero].portrait}" alt="${heroes[u.hero].name}" title="${heroes[u.hero].name}">${u.name} ${u.bot ? '<small>AI</small>' : ''}</span><b>${u.level}</b><b>${u.kills} / ${u.deaths} / ${u.assists}</b><b>${u.cs}</b><b>${u.gold}</b></div>`;
    board.innerHTML = [0, 1]
      .map(
        (team) =>
          `<div class="stat heading"><strong>${team === 0 ? 'Azure' : 'Ember'}</strong><span>Lvl</span><span>K / D / A</span><span>CS</span><span>Gold</span></div>${this.g.heroes
            .filter((u) => u.team === team)
            .map(row)
            .join('')}`,
      )
      .join('');
  }
  private shop() {
    this.stopInput();
    this.state = 'shop';
    const u = this.hero;
    this.shopGold = u.gold;
    dialog(
      `<h2>Item shop</h2><p>${icon('coin')} ${u.gold} gold &nbsp;·&nbsp; Upgrade each item up to three times</p>
    <div class="gear">${gear
      .map(
        (
          item,
          i,
        ) => `<button data-item="${i}" ${u.gold < item.price || u.items[i] >= 3 || !u.alive ? 'disabled' : ''}>${icon(item.icon)}
      <span><strong>${item.name} &nbsp; ${u.items[i]}/3</strong>${item.description}</span><b>${u.items[i] >= 3 ? 'Max' : item.price}</b></button>`,
      )
      .join('')}</div>
    <button data-do="close" class="outlined">Back to battle</button>`,
      'store',
    );
    modal.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((b, i) => {
      b.onclick = () => {
        this.match.issue({ type: 'buy', index: i });
        this.resume();
      };
    });
  }
  private feed(s: string, killer?: Unit, victim?: Unit) {
    const item = document.createElement('div');
    item.textContent = s;
    for (const u of [killer, victim]) {
      if (u?.kind !== 'hero') continue;
      const portrait = new Image();
      portrait.src = heroArt[u.hero].portrait;
      portrait.alt = heroes[u.hero].name;
      portrait.className = u.team === this.hero.team ? 'ally' : 'foe';
      if (u === killer) item.prepend(portrait);
      else item.append(portrait);
    }
    el('#feed').prepend(item);
    window.setTimeout(() => item.remove(), 3600);
  }
  private events() {
    for (const e of this.g.effects) {
      const target = this.g.get(e.to),
        from = this.g.get(e.from);
      if (e.kind === 'fall' && target) {
        if (target.kind === 'hero')
          this.feed(
            `${from?.idLabel ?? 'Minion'} defeated ${target === this.hero ? 'you' : target.name}`,
            from,
            target,
          );
        if (target.kind === 'tower')
          this.feed(
            target.team === this.hero.team ? 'An allied tower fell' : 'Enemy tower destroyed',
          );
        if (target === this.hero || from === this.hero) cue('kill');
      }
      if (e.from === this.hero.id) {
        if (e.kind === 'cast') cue('cast');
        if (e.kind === 'attack') cue('slash');
        if (e.kind === 'level') {
          cue('level');
          notice('Level ' + this.hero.level + (this.hero.level === 3 ? ' · Ultimate ready' : ''));
        }
        if (e.kind === 'blocked')
          notice(target?.kind === 'core' ? instructions : 'Destroy the outer tower first');
        if (e.kind === 'buy') {
          cue('buy');
          notice(gear[e.value].name + ' equipped');
        }
        if (e.kind === 'spawn' || e.kind === 'recall') this.view.follow = true;
      }
      if (e.to === this.hero.id && e.kind === 'hit') cue('impact');
    }
  }
  private hud() {
    const p = this.hero,
      g = this.g,
      team = p.team;
    text('#time', clock(g.tick));
    const score = (team: number) =>
      g.heroes.filter((u) => u.team === team).reduce((n, u) => n + u.kills, 0);
    text('#friendly', score(team));
    text('#enemy', score(1 - team));
    width('#ourCore', g.cores[team].hp / g.cores[team].max);
    width('#theirCore', g.cores[1 - team].hp / g.cores[1 - team].max);
    width('#hp', p.hp / p.max);
    width('#mp', p.mana / MP);
    width('#xp', p.level === 12 ? 1 : p.xp / bounty(p.level));
    text('#hpText', p.hp + ' / ' + p.max);
    text('#mpText', p.mana + ' / ' + MP);
    text('#kda', p.kills + ' / ' + p.deaths + ' / ' + p.assists);
    text('#level', p.level);
    text('#gold', p.gold);
    for (const u of g.heroes) if (u.team === team && u !== p) width('#hp' + u.id, u.hp / u.max);
    this.inputButtons.forEach((b, i) => {
      const n = p.cooldowns[i],
        locked = i === 3 && p.level < 3;
      b.classList.toggle('unavailable', !p.canCast(i));
      b.classList.toggle('aiming', i === this.view.aim);
      b.querySelector('i')!.style.height =
        (100 * n) / (heroes[p.hero].skills[i].cooldown * HZ) + '%';
      b.querySelector('span')!.textContent = locked ? 'Lv 3' : n ? String(Math.ceil(n / HZ)) : '';
    });
    const message = this.match.waiting
      ? 'Waiting for players…'
      : !p.alive
        ? 'Respawn in ' + Math.ceil(p.respawn / HZ) + 's'
        : p.recall
          ? 'Recalling  ·  ' + Math.ceil(p.recall / HZ) + 's'
          : p.stun
            ? 'Stunned'
            : '';
    const status = el('#status');
    status.hidden = !message;
    status.textContent = message;
    if (p.recall) status.style.setProperty('--recall', (1 - p.recall / RECALL) * 100 + '%');
    else status.style.setProperty('--recall', '0%');
    el('#objective').hidden = g.tick > 100;
    if (this.state === 'shop' && this.shopGold !== p.gold) this.shop();
    if (!el('#board').hidden && g.tick % 10 === 0) this.board(true);
  }

  private finish() {
    this.ended = true;
    this.stopInput();
    this.state = 'end';
    this.worker?.terminate();
    const g = this.g,
      p = this.hero;
    const result = this.match.error ? 'Match ended' : g.winner === p.team ? 'Victory' : 'Defeat';
    dialog(`<div class="overline">${mapName}</div><h2>${result}</h2><p>${this.match.error || 'The ' + (g.winner === 0 ? 'Ember' : 'Azure') + ' Core has fallen.'}</p>
    <p>${clock(g.tick)} &nbsp; · &nbsp; ${heroes[p.hero].name} &nbsp; · &nbsp; Level ${p.level}</p>
    <div class="rows"><div>Kills / Deaths / Assists <b>${p.kills} / ${p.deaths} / ${p.assists}</b></div><div>Minion kills <b>${p.cs}</b></div></div>
    <button class="gold" data-do="exit">Hero select</button>`);
  }
  private advance(now: number) {
    if (this.ended || now < this.prev) return;
    const dt = now - this.prev;
    this.prev = now;
    if (this.paused) return;
    this.accumulator = Math.min(this.accumulator + dt, STEP * 8);
    let changed = false;
    while (this.accumulator >= STEP) {
      if (!this.match.advance(now)) {
        this.accumulator = Math.min(this.accumulator, STEP * 2);
        break;
      }
      this.events();
      this.view.sync();
      this.accumulator -= STEP;
      changed = true;
      if (this.g.winner !== -1) break;
    }
    if (changed || this.match.waiting) this.hud();
    if (this.g.winner !== -1 || this.match.error) this.finish();
  }
  draw(now: number, dt: number) {
    this.advance(now);
    if (!this.pan) this.view.pointer(this.x, this.y);
    el('#recenter').hidden = this.view.follow;
    this.view.draw(this.paused || this.ended ? 0 : dt);
  }
  destroy() {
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
