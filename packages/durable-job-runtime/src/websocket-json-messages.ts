import type { ServerWebSocket } from 'bun';

/** Serializes one event as JSON and sends it to a connected WebSocket client. */
export function sendWebSocketJson<TValue>(socket: ServerWebSocket<unknown>, value: TValue) {
  socket.send(JSON.stringify(value));
}
