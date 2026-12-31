import { Game } from '../game/game';
import {
  integer,
  MAX_COMMANDS,
  validCommand,
  type Command,
  type Frame,
  type Seat,
} from '../game/commands';
import type { Transport } from './transport';

export interface Player extends Seat {
  id: string;
}
export const PROTOCOL = 11;
export const TIMEOUT = 12000;
// A client can start waiting a frame earlier than the host. Allow time for
// the host to drop an absent guest and deliver the resulting turn.
const HOST_TIMEOUT = TIMEOUT + 3000;
type Input = { type: 'input'; tick: number; commands: Command[] };
type Turn = { type: 'turn'; frame: Frame };
export function isInput(value: unknown): value is Input {
  const p = value as Input;
  return (
    p?.type === 'input' &&
    integer(p.tick, 1e8) &&
    Array.isArray(p.commands) &&
    p.commands.length <= MAX_COMMANDS &&
    // BroadcastChannel preserves holes, which Array.every would skip.
    [...p.commands].every(validCommand)
  );
}
export function isTurn(value: unknown): value is Turn {
  const p = value as Turn,
    f = p?.frame;
  return (
    p?.type === 'turn' &&
    !!f &&
    integer(f.tick, 1e8) &&
    Array.isArray(f.orders) &&
    f.orders.length <= 10 * MAX_COMMANDS &&
    [...f.orders].every((o) => o && integer(o.slot, 9) && validCommand(o.command)) &&
    Array.isArray(f.leavers) &&
    f.leavers.length <= 10 &&
    [...f.leavers].every((n) => integer(n, 9)) &&
    (f.checksum === undefined || integer(f.checksum, 0xffffffff))
  );
}

export class Lockstep {
  readonly game: Game;
  readonly slot: number;
  readonly lead: number;
  private peers = new Map<string, number>();
  private input = new Map<number, Map<number, Command[]>>();
  private turns = new Map<number, Frame>();
  private queue: Command[] = [];
  private dropped: number[] = [];
  private blockedAt: number | null = null;
  private sent = -1;
  error = '';
  constructor(
    readonly link: Transport,
    readonly host: string,
    players: Player[],
  ) {
    this.slot = players.findIndex((p) => p.id === link.id);
    if (this.slot < 0) throw Error('Missing player');
    this.game = new Game(players);
    this.lead = link.mode === 'solo' ? 0 : link.mode === 'tabs' ? 2 : 4;
    players.forEach((p, i) => {
      if (!p.bot) this.peers.set(p.id, i);
    });
  }
  get hosting() {
    return this.host === this.link.id;
  }
  get hero() {
    return this.game.heroes[this.slot];
  }
  get waiting() {
    return this.blockedAt !== null && performance.now() - this.blockedAt > 450;
  }
  // Multiplayer trades wait for a sequenced turn. The solo shop pauses the
  // clock, so apply just the trade without advancing combat or flushing inputs.
  trade(type: 'buy' | 'sell', index: number) {
    if (this.link.mode !== 'solo') {
      this.issue({ type, index });
      return false;
    }
    if (!validCommand({ type, index }) || this.game.winner !== -1) return false;
    this.game.effects = [];
    return this.game.trade(this.hero, index, type);
  }
  issue(c: Command) {
    if (!validCommand(c)) return;
    // Coalesce motion, especially while waiting for a slow peer.
    if (c.type === 'walk' || c.type === 'move' || c.type === 'attackMove')
      this.queue = this.queue.filter((x) => x.type !== c.type);
    if (this.queue.length < 32) this.queue.push(c);
  }
  receive(id: string, data: unknown) {
    const tick = this.game.tick;
    if (this.hosting) {
      const slot = this.peers.get(id);
      if (
        slot === undefined ||
        !isInput(data) ||
        data.tick < Math.max(this.lead, tick) ||
        data.tick > tick + this.lead
      )
        return;
      this.record(slot, data);
    } else if (
      id === this.host &&
      isTurn(data) &&
      data.frame.tick >= tick &&
      data.frame.tick <= tick + this.lead + 1
    ) {
      this.turns.set(data.frame.tick, data.frame);
    }
  }
  private record(slot: number, p: Input) {
    if (!this.input.has(p.tick)) this.input.set(p.tick, new Map());
    const slots = this.input.get(p.tick)!;
    if (!slots.has(slot)) slots.set(slot, p.commands);
  }
  leave(id: string) {
    if (id === this.host) {
      this.error = 'The host disconnected.';
      return;
    }
    const slot = this.peers.get(id);
    if (this.hosting && slot !== undefined) {
      this.dropped.push(slot);
      this.peers.delete(id);
    }
  }
  // Use one input stream per human. Empty slots run the same deterministic
  // lane AI on every machine, so no bot state or world snapshots cross the wire.
  advance(now: number) {
    if (this.error || this.game.winner !== -1) return false;
    const tick = this.game.tick;
    if (this.sent !== tick) {
      const packet: Input = {
        type: 'input',
        tick: tick + this.lead,
        commands: this.queue.splice(0, MAX_COMMANDS),
      };
      if (this.hosting) this.record(this.slot, packet);
      else this.link.send(packet, this.host);
      this.sent = tick;
    }
    let frame: Frame | undefined;
    const waited = this.blockedAt === null ? 0 : now - this.blockedAt;
    if (this.hosting) {
      const inputs = this.input.get(tick);
      if (tick >= this.lead)
        for (const [peer, slot] of this.peers) {
          if (inputs?.has(slot)) continue;
          if (waited < TIMEOUT) {
            this.blockedAt ??= now;
            return false;
          }
          this.leave(peer);
        }
      frame = { tick, orders: [], leavers: this.dropped.splice(0) };
      for (let slot = 0; slot < 10; slot++) {
        if (this.game.heroes[slot].bot || frame.leavers.includes(slot)) continue;
        for (const command of inputs?.get(slot) ?? []) frame.orders.push({ slot, command });
      }
      if (tick % 60 === 0) frame.checksum = this.game.checksum();
      this.input.delete(tick);
      if (this.peers.size > 1 || frame.leavers.length) this.link.send({ type: 'turn', frame });
    } else {
      frame = this.turns.get(tick);
      if (!frame) {
        this.blockedAt ??= now;
        if (waited >= HOST_TIMEOUT) this.error = 'The host stopped responding.';
        return false;
      }
      if (frame.leavers.includes(this.slot)) {
        this.error = 'Connection lost. A bot has taken your seat.';
        return false;
      }
      if (frame.checksum !== undefined && this.game.checksum() !== frame.checksum) {
        this.error = 'Match stopped because the simulations diverged.';
        return false;
      }
      this.turns.delete(tick);
    }
    this.blockedAt = null;
    this.game.step(frame);
    return true;
  }
}
