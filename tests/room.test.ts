import { afterEach, expect, it, vi } from 'vitest';
import { PROTOCOL } from '../src/net/lockstep';
import { Room } from '../src/net/room';
import { local, online, type Transport } from '../src/net/transport';

const { joinRoom, leave } = vi.hoisted(() => {
  const leave = vi.fn(async () => {});
  const joinRoom = vi.fn(() => ({ makeAction: () => ({}), leave }));
  return { joinRoom, leave };
});
vi.mock('trystero/nostr', () => ({ joinRoom, selfId: 'guest' }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('waits for the old room to finish leaving and skips cancelled retries for the same code', async () => {
  let finish!: () => void;
  leave.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const first = await online('ACDEFG', false);
  first.close();
  const cancel = new AbortController();
  const cancelled = online('ACDEFG', false, cancel.signal);
  await vi.dynamicImportSettled();
  cancel.abort();
  const retry = online('ACDEFG', false);
  await vi.dynamicImportSettled();
  expect(joinRoom).toHaveBeenCalledTimes(1);
  finish();
  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
  const next = await retry;
  expect(joinRoom).toHaveBeenCalledTimes(2);
  next.close();
});

it('sends a join on channel open and ignores late events after the lobby closes', () => {
  vi.stubGlobal('window', globalThis);
  const host: Transport = { ...local(), mode: 'online', id: 'host', send: vi.fn() };
  const guest: Transport = { ...local(), mode: 'online', id: 'guest', send: vi.fn() };
  const lobby = new Room(host, 'ACDEFG', true, 'Ranger', 'fee');
  const joining = new Room(guest, 'ACDEFG', false, 'Scout', 'azura');
  const join = { type: 'join', version: PROTOCOL, name: 'Scout', hero: 'azura' };
  try {
    guest.joined!('host');
    expect(guest.send).toHaveBeenLastCalledWith(join, 'host');
    host.receive('guest', join);
    expect(lobby.players.filter((p) => !p.bot)).toHaveLength(2);
  } finally {
    joining.close();
    lobby.close();
  }
  lobby.onChange = vi.fn();
  vi.clearAllMocks();
  guest.joined!('host');
  host.left('guest');
  expect(lobby.onChange).not.toHaveBeenCalled();
  expect(host.send).not.toHaveBeenCalled();
  expect(guest.send).not.toHaveBeenCalled();
});
