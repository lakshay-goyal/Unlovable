import { afterEach, describe, expect, test } from 'bun:test';

import { isRedisReachable } from './redis-availability';

import type { TCPSocketListener } from 'bun';

// A tiny in-process stand-in for a Redis server on 127.0.0.1. It answers Bun's `HELLO 3`
// handshake and `PING`, or stays silent, so the helper can be tested without a real Redis.
type ServerBehaviour = 'answers' | 'silent';

const listeners: TCPSocketListener<undefined>[] = [];

afterEach(() => {
  while (listeners.length > 0) listeners.pop()!.stop(true);
});

function startServer(behaviour: ServerBehaviour) {
  let closeCount = 0;
  let resolveClosed: () => void = () => {};
  const firstClose = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  const listener = Bun.listen<undefined>({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      data(socket, data) {
        if (behaviour === 'silent') return;
        const text = data.toString();
        if (text.includes('HELLO')) socket.write('%1\r\n+server\r\n+redis\r\n');
        else if (text.includes('PING')) socket.write('+PONG\r\n');
        else socket.write('+OK\r\n');
      },
      close() {
        closeCount += 1;
        resolveClosed();
      },
    },
  });
  listeners.push(listener);
  return {
    url: `redis://127.0.0.1:${listener.port}`,
    firstClose,
    closeCount: () => closeCount,
  };
}

describe('isRedisReachable', () => {
  test('reports a Redis that answers PING as reachable and closes its connection', async () => {
    const server = startServer('answers');

    expect(await isRedisReachable(server.url)).toBe(true);
    await server.firstClose;
    expect(server.closeCount()).toBe(1);
  });

  test('reports a port with nothing listening as unreachable', async () => {
    const server = startServer('answers');
    const url = server.url;
    listeners.pop()!.stop(true);

    expect(await isRedisReachable(url)).toBe(false);
  });

  test('reports a server that never answers as unreachable and leaves no socket open', async () => {
    const server = startServer('silent');

    expect(await isRedisReachable(server.url)).toBe(false);
    await server.firstClose;
    expect(server.closeCount()).toBe(1);
  });
});
