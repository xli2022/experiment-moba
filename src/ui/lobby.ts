import { mapName, teamNames } from '../game/map';
import type { HeroId } from '../game/heroes';
import { heroes } from '../game/heroes';
import { heroArt } from '../render/heroArt';
import { validName } from '../game/commands';
import { Room, makeCode } from '../net/room';
import { online, tabs } from '../net/transport';
import type { Lockstep } from '../net/lockstep';
import { el, dialog, notice, dismiss } from './common';
import { icon } from './icons';
import { readPreference, savePreference } from './preferences';

export class Lobby {
  room?: Room;
  private request?: AbortController;
  private connection: 'tabs' | 'online' = 'online';
  constructor(private play: (match: Lockstep) => void) {}
  close() {
    this.request?.abort();
    this.request = undefined;
    this.room?.close();
    this.room = undefined;
    dismiss();
  }
  open(hero: HeroId, roomCode = '') {
    dialog(
      `<div class="overline">${mapName}</div><h2>Multiplayer</h2>
   <p>Playing as <b>${heroes[hero].name}</b> &nbsp;·&nbsp; 5v5 with bot fill</p>
   <div class="modes"><button id="online">Online</button><button id="tabs">Local tabs</button></div>
   <p id="hint"></p>
   <label for="player">Your name</label>
   <input id="player" maxlength="14" autocomplete="off" spellcheck="false">
   <button class="gold" id="create">Create room</button>
   <div class="rule">Or join a room</div>
   <div class="join"><input id="code" aria-label="Room code" placeholder="Room code" maxlength="6" autocomplete="off" spellcheck="false"><button class="outlined" id="join">Join</button></div>`,
      'lobby',
    );
    const refresh = () => {
      const web = this.connection === 'online';
      el('#online').classList.toggle('active', web);
      el('#tabs').classList.toggle('active', !web);
      el('#hint').textContent = web
        ? 'Connect directly over WebRTC. Everyone must choose Online.'
        : 'Open the game in another tab of this browser and join with the same code.';
    };
    el('#online').onclick = () => {
      this.connection = 'online';
      refresh();
    };
    el('#tabs').onclick = () => {
      this.connection = 'tabs';
      refresh();
    };
    refresh();
    const player = el<HTMLInputElement>('#player'),
      code = el<HTMLInputElement>('#code');
    player.value = readPreference('veilfall-name') || 'Player';
    code.value = roomCode;
    const enter = (create: boolean) => {
      const name = player.value.trim(),
        key = code.value.trim().toUpperCase();
      if (!validName(name)) {
        notice('Enter a name using letters, numbers, spaces, - or _.');
        return;
      }
      if (!create && !/^[A-Z0-9]{6}$/.test(key)) {
        notice('Enter the six-character room code.');
        return;
      }
      savePreference('veilfall-name', name);
      void this.connect(create ? makeCode() : key, create, name, hero);
    };
    el('#create').onclick = () => enter(true);
    el('#join').onclick = () => enter(false);
    code.onkeydown = (e) => {
      if (e.key === 'Enter') enter(false);
    };
  }
  private async connect(code: string, create: boolean, name: string, hero: HeroId) {
    this.request?.abort();
    this.request = new AbortController();
    const { signal } = this.request;
    el('#notice').hidden = true;
    dialog(
      `<h2>${create ? 'Creating' : 'Joining'} room</h2><div class="roomCode">${code}</div><p>${this.connection === 'online' ? 'Finding peers via WebRTC…' : 'Finding local tabs…'}</p><button class="outlined" data-do="close">Cancel</button>`,
    );
    const error = (s: string) => {
      if (signal.aborted) return;
      this.close();
      this.open(hero, create ? '' : code);
      notice(s);
    };
    try {
      const link = this.connection === 'tabs' ? tabs(code) : await online(code, create, signal);
      if (signal.aborted) {
        link.close();
        return;
      }
      const room = (this.room = new Room(link, code, create, name, hero));
      room.onChange = () => this.render(room);
      room.onError = error;
      room.onPlay = this.play;
      if (create) this.render(room);
    } catch {
      error('Connection unavailable. Check your browser and connection.');
    }
  }
  private render(room: Room) {
    const roster = room.players;
    const team = (side: number) =>
      roster
        .slice(side * 5, side * 5 + 5)
        .map(
          (s) => `<div class="seat ${s.bot ? 'bot' : ''}">
   <img src="${heroArt[s.hero].portrait}" alt=""><span>${s.bot ? 'Bot' : s.id === room.link.id ? 'You' : s.name}</span><b>${heroes[s.hero].name}</b></div>`,
        )
        .join('');
    const otherFull = roster.every((s, i) => i < 5 === room.slot < 5 || !s.bot);
    dialog(
      `<div class="overline">${mapName}</div><h2>Match room</h2>
   <p>${room.link.mode === 'tabs' ? 'Local tabs' : 'Online'} &nbsp;·&nbsp; Share this code to invite players</p>
   <button class="roomCode" title="Copy code" id="copy">${room.code} ${icon('copy')}</button>
   <div class="teams">${teamNames.map((name, side) => `<section><h3>${name}</h3>${team(side)}</section>`).join('')}</div>
   <p>${roster.filter((s) => !s.bot).length} / 10 players &nbsp;·&nbsp; Empty seats will be filled by bots</p>
   <div class="buttons"><button id="swap" class="outlined" ${otherFull ? 'disabled' : ''}>Switch side</button>
   ${room.hosting ? '<button id="start" class="gold">Start match</button>' : '<span>Waiting for host…</span>'}</div>`,
      'room',
    );
    el('#copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(room.code);
        notice('Room code copied');
      } catch {
        notice('Code  ' + room.code);
      }
    };
    el('#swap').onclick = () => room.swap();
    if (room.hosting) el('#start').onclick = () => room.start();
  }
}
