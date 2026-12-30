import { expect, it } from 'vitest';
import { lineup } from '../src/game/commands';
import { Lockstep, TIMEOUT, isTurn, isInput } from '../src/net/lockstep';
import { local, type Transport } from '../src/net/transport';

function connected(count: number) {
  const links: Transport[] = [],
    matches: Lockstep[] = [];
  const seats = lineup().map((s, i) => ({
    ...s,
    id: i < count ? 'user' + i : '',
    bot: i >= count,
  }));
  for (let i = 0; i < count; i++) {
    const link: Transport = {
      ...local(),
      mode: 'online',
      id: seats[i].id,
      send(data, to) {
        for (const m of links)
          if (m !== link && (!to || m.id === to)) m.receive(link.id, structuredClone(data));
      },
    };
    const match = new Lockstep(link, 'user0', seats);
    link.receive = (from, data) => match.receive(from, data);
    links.push(link);
    matches.push(match);
  }
  return matches;
}

it('orders simultaneous commands and stays identical on all ten peers', () => {
  const ms = connected(10);
  for (let t = 0; t < 401; t++) {
    for (const [slot, m] of ms.entries()) {
      if (t % 47 === 0) m.issue({ type: 'move', x: slot * 160, z: -slot * 50 });
      if (t % 73 === 0) m.issue({ type: 'cast', index: slot % 3, x: 0, z: 0 });
      expect(m.advance(50 * t)).toBe(true);
    }
    if (t % 30 === 0) expect(new Set(ms.map((m) => m.game.checksum())).size).toBe(1);
  }
  expect(ms.every((m) => !m.error && m.game.tick === 401)).toBe(true);
});
it('waits for missing input, then applies a guest departure on one common frame', () => {
  const [host, guest, other] = connected(3);
  for (let i = 0; i < host.lead; i++) {
    expect(host.advance(i * 50)).toBe(true);
    expect(other.advance(i * 50)).toBe(true);
  }
  expect(host.advance(200)).toBe(false);
  expect(other.advance(200)).toBe(false);
  expect(host.game.tick).toBe(4);
  expect(host.advance(200 + TIMEOUT)).toBe(true);
  expect(other.advance(200 + TIMEOUT)).toBe(true);
  expect(host.game.heroes[guest.slot].bot).toBe(true);
  expect(host.game.checksum()).toBe(other.game.checksum());
  expect(other.game.heroes[other.slot].bot).toBe(false);
});
it('ignores commands claiming another seat, unknown senders and bad payloads', () => {
  const [host, guest] = connected(2);
  const action = { type: 'input', tick: 4, slot: 0, commands: [{ type: 'walk', x: 1, z: 0 }] };
  host.receive('user1', action);
  host.receive('stranger', { ...action, commands: [{ type: 'walk', x: -1, z: 0 }] });
  for (let t = 0; t < 5; t++) {
    host.advance(t * 50);
    guest.advance(t * 50);
  }
  expect(host.hero.walk.x).toBe(0);
  expect(host.game.heroes[1].walk.x).toBe(1);
  for (const value of [
    undefined,
    null,
    {},
    [],
    { type: 'input', tick: 0, commands: [{ type: 'move', x: NaN, z: 0 }] },
    { ...action, commands: Array(50).fill({ type: 'stop' }) },
  ]) {
    expect(isInput(value)).toBe(false);
  }
  expect(isTurn({ type: 'turn', frame: { tick: 3, orders: [], leavers: [11] } })).toBe(false);
});
it('detects divergent simulation state before advancing and handles host loss', () => {
  const [host, guest] = connected(2);
  guest.hero.mana--;
  host.advance(0);
  expect(guest.advance(0)).toBe(false);
  expect(guest.error).toContain('diverged');
  const [, second] = connected(2);
  second.leave('user0');
  expect(second.error).toContain('host disconnected');
});
