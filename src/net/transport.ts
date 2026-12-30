// Keep relay discovery out of the solo/tab bundles and never contact a relay
// until the player explicitly creates or joins an online room.
export type Mode = 'solo' | 'tabs' | 'online';
export interface Transport {
  mode: Mode;
  id: string;
  send: (data: unknown, to?: string) => void;
  receive: (from: string, data: unknown) => void;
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
export async function online(code: string): Promise<Transport> {
  const { joinRoom, selfId } = await import('trystero/nostr');
  const room = joinRoom({ appId: 'experiment-veilfall' }, code);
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
      void room.leave().catch(() => {});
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
  room.onPeerLeave = (id) => transport.left(id);
  return transport;
}
