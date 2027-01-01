// Keep relay discovery out of the solo/tab bundles and never contact a relay
// until the player explicitly creates or joins an online room.
export type Mode = 'solo' | 'tabs' | 'online';
export interface Transport {
  mode: Mode;
  id: string;
  send: (data: unknown, to?: string) => void;
  receive: (from: string, data: unknown) => void;
  joined?: (peer: string) => void;
  left: (peer: string) => void;
  close: () => void;
}
export function local(): Transport {
  return { mode: 'solo', id: 'local', send() {}, receive() {}, left() {}, close() {} };
}
export function tabs(code: string): Transport {
  const channel = new BroadcastChannel('veilfall-' + code);
  const id = crypto.randomUUID();
  const transport: Transport = {
    ...local(),
    mode: 'tabs',
    id,
    send(data, to) {
      channel.postMessage({ id, to, data });
    },
    close() {
      channel.close();
    },
  };
  channel.onmessage = ({ data }) => {
    if (data && typeof data.id === 'string' && (!data.to || data.to === id))
      transport.receive(data.id, data.data);
  };
  return transport;
}
// Use the same relays on every device. Several of the defaults selected for
// this app ID are unreachable or reject Trystero's ephemeral Nostr events.
const discoveryRelays = [
  'wss://bucket.coracle.social',
  'wss://relay2.angor.io',
  'wss://relay.artio.inf.unibe.ch',
  'wss://nos.lol',
  'wss://relay.froth.zone',
];

// Trystero returns the cached room for a code until its async leave completes.
const leaving = new Map<string, Promise<void>>();

export async function online(
  code: string,
  hosting: boolean,
  signal?: AbortSignal,
): Promise<Transport> {
  const { joinRoom, selfId } = await import('trystero/nostr');
  await leaving.get(code);
  signal?.throwIfAborted();
  const room = joinRoom(
    {
      appId: 'experiment-veilfall',
      relayConfig: { urls: discoveryRelays },
      // Bundle ICE candidates with each offer or answer. Sending an event per
      // candidate causes bursts that public relays can rate-limit.
      trickleIce: false,
      // Only the host sequences turns. Passive guests discover the host
      // without negotiating extra WebRTC connections with every other guest.
      passive: !hosting,
    },
    code,
  );
  // Trystero's default reliable ordered delivery lets the host sequence frames
  // once for all ten slots. A peer only needs a link to the host.
  const action = room.makeAction<string>('arena');
  const transport: Transport = {
    ...local(),
    mode: 'online',
    id: selfId,
    send(data, to) {
      void action.send(JSON.stringify(data), to ? { target: to } : undefined).catch(() => {});
    },
    close() {
      leaving.set(
        code,
        room
          .leave()
          .catch(() => {})
          .finally(() => leaving.delete(code)),
      );
    },
  };
  action.onMessage = (data, { peerId }) => {
    if (typeof data !== 'string' || data.length > 14000) return;
    let packet: unknown;
    try {
      packet = JSON.parse(data);
    } catch {
      return;
    }
    transport.receive(peerId, packet);
  };
  room.onPeerJoin = (id) => transport.joined?.(id);
  room.onPeerLeave = (id) => transport.left(id);
  return transport;
}
