import type { ServerWebSocket } from "bun";

export function sendWebSocketJson<TValue>(
  socket: ServerWebSocket<unknown>,
  value: TValue,
) {
  socket.send(JSON.stringify(value));
}

export function getPlanTopic(jobId: string) {
  return `plan:${jobId}`;
}
