import { fillBots, lineup, solo, validName, validHero } from '../game/commands';
import type { HeroId } from '../game/heroes';
import { Lockstep, PROTOCOL, type Player } from './lockstep';
import { local, type Transport } from './transport';

export function soloMatch(hero: HeroId) {
  return new Lockstep(
    local(),
    'local',
    solo(hero).map((p) => ({ ...p, id: p.bot ? '' : 'local' })),
  );
}
function validRoster(players: unknown): players is Player[] {
  if (!Array.isArray(players) || players.length !== 10) return false;
  const ids = new Set<string>();
  for (const p of players) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      !validHero(p.hero) ||
      !validName(p.name) ||
      typeof p.bot !== 'boolean'
    )
      return false;
    if (p.bot) {
      if (p.id !== '') return false;
    } else if (!p.id || ids.has(p.id)) return false;
    else ids.add(p.id);
  }
  return true;
}
export function makeCode() {
  const chars = 'ACDEFGHJKMNPQRTUVWXY2346789';
  return [...crypto.getRandomValues(new Uint8Array(6))]
    .map((n) => chars[n % chars.length])
    .join('');
}
const vacant = (i: number): Player => ({ ...lineup()[i], id: '' });
export class Room {
  players = Array.from({ length: 10 }, (_, i) => vacant(i));
  host = '';
  match?: Lockstep;
  onChange = () => {};
  onPlay = (_m: Lockstep) => {};
  onError = (_s: string) => {};
  private seen = new Map<string, number>();
  private last = performance.now();
  private timer: number;
  private closed = false;
  constructor(
    readonly link: Transport,
    readonly code: string,
    create: boolean,
    readonly name: string,
    readonly hero: HeroId,
  ) {
    if (create) {
      this.host = link.id;
      this.players[0] = { id: link.id, hero, name, bot: false };
    }
    link.receive = (id, p) => this.receive(id, p);
    link.joined = (id) => {
      // The initial join can run before WebRTC has an open data channel.
      if (!this.closed && !this.host) this.join(id);
    };
    link.left = (id) => this.leave(id);
    this.timer = window.setInterval(() => this.heartbeat(), 1200);
    this.heartbeat();
  }
  get hosting() {
    return this.link.id === this.host;
  }
  get slot() {
    return this.players.findIndex((p) => p.id === this.link.id);
  }
  private join(to?: string) {
    this.link.send({ type: 'join', version: PROTOCOL, name: this.name, hero: this.hero }, to);
  }
  private heartbeat() {
    if (this.match || this.closed) return;
    const now = performance.now();
    if (this.hosting) {
      for (const [id, time] of this.seen) if (now - time > 15000) this.leave(id);
      this.publish();
    } else {
      if (now - this.last > 35000) {
        this.onError('Room unavailable. Check the code, connection type and host.');
        return;
      }
      this.join(this.host || undefined);
    }
  }
  private publish() {
    fillBots(this.players);
    this.link.send({ type: 'roster', version: PROTOCOL, players: this.players });
  }
  private leave(id: string) {
    if (this.closed) return;
    if (this.match) {
      this.match.leave(id);
      return;
    }
    if (this.host === id) {
      this.onError('The host closed the room.');
      return;
    }
    if (!this.hosting) return;
    const i = this.players.findIndex((p) => p.id === id);
    if (i !== -1) {
      this.players[i] = vacant(i);
      this.seen.delete(id);
      this.publish();
      this.onChange();
    }
  }
  private receive(id: string, packet: unknown) {
    if (this.closed || !id || typeof packet !== 'object' || packet === null) return;
    const p = packet as Record<string, unknown>;
    if (p.type === 'bye') {
      this.leave(id);
      return;
    }
    if (this.match) {
      if (this.hosting && p.type === 'join' && !this.players.some((s) => s.id === id))
        this.link.send({ type: 'busy' }, id);
      else this.match.receive(id, p);
      return;
    }
    if (this.hosting) {
      if (p.type === 'switch') {
        this.swap(id);
        return;
      }
      if (p.type !== 'join') return;
      if (p.version !== PROTOCOL) {
        this.link.send({ type: 'version' }, id);
        return;
      }
      if (!validHero(p.hero) || !validName(p.name)) return;
      let slot = this.players.findIndex((s) => s.id === id);
      if (slot < 0) {
        const first = this.players.slice(0, 5).filter((s) => !s.bot).length;
        const second = this.players.slice(5).filter((s) => !s.bot).length;
        slot = this.players.findIndex((s, i) => s.bot && (first <= second ? i < 5 : i >= 5));
        if (slot === -1) {
          this.link.send({ type: 'busy' }, id);
          return;
        }
        this.players[slot] = { id, hero: p.hero, name: p.name, bot: false };
        this.publish();
        this.onChange();
      }
      this.seen.set(id, performance.now());
    } else {
      if (this.host && this.host !== id) return;
      if (p.type === 'busy') {
        this.onError('This room is full or already playing.');
        return;
      }
      if (p.type === 'version') {
        this.onError('Different game versions. Refresh both browsers.');
        return;
      }
      if (p.type !== 'roster' && p.type !== 'start') return;
      if (
        !validRoster(p.players) ||
        !p.players.some((s) => s.id === id) ||
        !p.players.some((s) => s.id === this.link.id)
      )
        return;
      if (p.version !== PROTOCOL) {
        this.onError('Different game versions. Refresh both browsers.');
        return;
      }
      this.host = id;
      this.last = performance.now();
      const changed = JSON.stringify(this.players) !== JSON.stringify(p.players);
      this.players = p.players;
      if (p.type === 'start') this.play();
      else if (changed) this.onChange();
    }
  }
  swap(id = this.link.id) {
    if (this.match || !this.host) return;
    if (!this.hosting) {
      this.link.send({ type: 'switch' }, this.host);
      return;
    }
    const i = this.players.findIndex((p) => p.id === id);
    const next = this.players.findIndex((p, k) => p.bot && k < 5 !== i < 5);
    if (i < 0 || next < 0) return;
    this.players[next] = this.players[i];
    this.players[i] = vacant(i);
    this.publish();
    this.onChange();
  }
  start() {
    if (this.match || !this.hosting) return;
    this.link.send({ type: 'start', version: PROTOCOL, players: this.players });
    this.play();
  }
  private play() {
    clearInterval(this.timer);
    this.match = new Lockstep(this.link, this.host, this.players);
    this.onPlay(this.match);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.link.send({ type: 'bye' });
    this.link.close();
  }
}
