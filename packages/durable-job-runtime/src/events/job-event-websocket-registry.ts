/** Routes generation events to the WebSocket clients watching the same job. */

/** Routes generation events to the WebSocket clients watching the same job. */
/** Routes generation events to the WebSocket clients watching the same job. */
/** Routes generation events to the WebSocket clients watching the same job. */
import { sendWebSocketJson } from './websocket-json-messages';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { ServerWebSocket } from 'bun';

/** Keeps job subscriptions separate so clients receive only their requested job's events. */
export class JobEventWebSocketRegistry<
  TData extends { jobId: string },
  TEvent extends { jobId: string; type: string },
> {
  private readonly socketsByJobId = new Map<string, Set<ServerWebSocket<TData>>>();

  constructor(
    private readonly options: {
      log: PipelineLogger;
      openStage: string;
      closeStage: string;
      noClientsStage: string;
      broadcastStage?: string;
      getFields?: (data: TData) => Record<string, string | number | boolean | null>;
      getEventFields?: (event: TEvent) => Record<string, string | number | boolean | null>;
    }
  ) {}

  add(socket: ServerWebSocket<TData>) {
    const sockets = this.socketsByJobId.get(socket.data.jobId) ?? new Set();
    sockets.add(socket);
    this.socketsByJobId.set(socket.data.jobId, sockets);
    this.options.log('info', this.options.openStage, {
      ...this.options.getFields?.(socket.data),
      connectedClients: sockets.size,
    });
  }

  remove(socket: ServerWebSocket<TData>) {
    const sockets = this.socketsByJobId.get(socket.data.jobId);

    if (!sockets) {
      return;
    }

    sockets.delete(socket);

    if (sockets.size === 0) {
      this.socketsByJobId.delete(socket.data.jobId);
    }

    this.options.log('info', this.options.closeStage, {
      ...this.options.getFields?.(socket.data),
      connectedClients: sockets.size,
    });
  }

  broadcast(event: TEvent) {
    const sockets = this.socketsByJobId.get(event.jobId);

    if (!sockets) {
      this.options.log('debug', this.options.noClientsStage, {
        ...this.options.getEventFields?.(event),
        eventType: event.type,
      });
      return;
    }

    if (this.options.broadcastStage) {
      this.options.log('debug', this.options.broadcastStage, {
        ...this.options.getEventFields?.(event),
        eventType: event.type,
        connectedClients: sockets.size,
      });
    }

    for (const socket of sockets) {
      sendWebSocketJson(socket, event);
    }
  }
}
