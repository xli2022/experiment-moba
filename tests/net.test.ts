import { expect, it } from 'vitest';
import { lineup } from '../src/game/commands';
import { Lockstep, TIMEOUT, isTurn, isInput } from '../src/net/lockstep';
import { local, type Transport } from '../src/net/transport';
import { soloMatch } from '../src/net/room';
import { ITEM } from '../src/game/items';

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

it('trades in a paused solo shop without stepping the world or executing queued inputs', () => {
  const match = soloMatch('fee');
  match.issue({ type: 'learn', index: 1 });
  expect(match.trade('buy', ITEM.DORANS_BLADE)).toBe(true);
  expect(match.hero.items).toEqual([ITEM.DORANS_BLADE]);
  expect(match.trade('sell', 0)).toBe(true);
  expect(match.trade('buy', -1)).toBe(false);
  expect(match.hero.items).toEqual([]);
  expect(match.game.tick).toBe(0);
  expect(match.hero.ranks[1]).toBe(0);
  match.advance(50);
  expect(match.hero.ranks[1]).toBe(1);
});

it('orders simultaneous commands and stays identical on all ten peers', () => {
  const ms = connected(10);
  for (let t = 0; t < 401; t++) {
    for (const [slot, m] of ms.entries()) {
      if (t === 0) {
        m.issue({ type: 'buy', index: slot % 6 });
        m.issue({ type: 'learn', index: slot % 3 });
      }
      if (t === 1 && slot % 2) m.issue({ type: 'sell', index: 0 });
      if (t === 180) m.issue({ type: 'attackMove', x: 450, z: -450 });
      if (t % 47 === 0) m.issue({ type: 'move', x: slot * 160, z: -slot * 50 });
      if (t % 73 === 0) m.issue({ type: 'cast', index: slot % 3, x: 0, z: 0 });
      expect(m.advance(50 * t)).toBe(true);
    }
    if (t % 30 === 0) expect(new Set(ms.map((m) => m.game.checksum())).size).toBe(1);
  }
  for (const m of ms) {
    expect(m.hero.items).toEqual(m.slot % 2 ? [] : [m.slot % 6]);
    expect(m.hero.ranks[m.slot % 3]).toBe(1);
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

it('lets healthy clients wait through the host timeout and receive the bot takeover', () => {
  const [host, , healthy] = connected(3);
  for (let i = 0; i < host.lead; i++) {
    host.advance(i * 50);
    healthy.advance(i * 50);
  }
  expect(healthy.advance(200)).toBe(false);
  expect(host.advance(250)).toBe(false);
  expect(healthy.advance(250 + TIMEOUT)).toBe(false);
  expect(healthy.error).toBe('');
  expect(host.advance(250 + TIMEOUT)).toBe(true);
  expect(healthy.advance(300 + TIMEOUT)).toBe(true);
  expect(healthy.game.checksum()).toBe(host.game.checksum());
  expect(healthy.advance(350 + TIMEOUT)).toBe(false);
  expect(healthy.advance(350 + TIMEOUT * 3)).toBe(false);
  expect(healthy.error).toContain('host stopped');
});

it('allows automatic Smite through lockstep without allowing negative attack targets', () => {
  const [host, guest] = connected(2);
  const packet = (type: string, id: number) => ({
    type: 'input',
    tick: 4,
    commands: [{ type, id }],
  });
  expect(isInput(packet('smite', -1))).toBe(true);
  expect(isInput(packet('smite', -2))).toBe(false);
  expect(isInput(packet('attack', -1))).toBe(false);
  for (const m of [host, guest]) {
    const blue = m.game.camps.find((c) => c.type === 'blue')!;
    Object.assign(m.game.heroes[1], { x: blue.x - 150, z: blue.z, hold: true });
  }
  guest.issue({ type: 'smite', id: -1 });
  for (const m of [host, guest]) m.game.camps.find((c) => c.type === 'blue')!.respawnAt = 1;
  for (let i = 0; i <= host.lead; i++) {
    host.advance(i * 50);
    guest.advance(i * 50);
  }
  expect(guest.hero.smiteCharges).toBe(0);
  expect(host.game.checksum()).toBe(guest.game.checksum());
});

it('rejects sparse input and frame arrays from local tabs', () => {
  expect(isInput({ type: 'input', tick: 2, commands: new Array(1) })).toBe(false);
  const frame = { tick: 0, orders: [], leavers: [] };
  for (const key of ['orders', 'leavers']) {
    expect(isTurn({ type: 'turn', frame: { ...frame, [key]: new Array(1) } })).toBe(false);
  }
});

it('detects divergent timed effects and queued spell destinations in checksums', () => {
  const [host, guest] = connected(2);
  const h = host.hero;
  const baseline = guest.game.checksum();
  h.potionTicks = 15;
  expect(host.game.checksum()).not.toBe(baseline);
  h.potionTicks = 0;
  h.queued = { index: 2, x: 600, z: 700 };
  guest.game.heroes[0].queued = { index: 2, x: 600, z: -700 };
  expect(host.game.checksum()).not.toBe(guest.game.checksum());
});
