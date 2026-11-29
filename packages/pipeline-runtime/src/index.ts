import type { JsonQueueClient, PipelineLogger } from '@repo/types/pipeline-runtime/index';
import type { ServerWebSocket } from 'bun';

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createWorkerId(prefix: string, jobId: string) {
  return `${prefix}-${jobId.slice(0, 8)}`;
}

export function sendWebSocketJson<TValue>(socket: ServerWebSocket<unknown>, value: TValue) {
  socket.send(JSON.stringify(value));
}

export class SocketRegistry<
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

export class EventSubscriber<TEvent extends { type: string }> {
  private eventClient: JsonQueueClient;

  constructor(
    private readonly options: {
      channel: string;
      redisRetryMs: number;
      createClient: () => JsonQueueClient;
      /** Validates each message (e.g. `parsePlanStreamEvent`); throws when it is malformed. */
      parseEvent: (raw: unknown) => TEvent;
      onEvent: (event: TEvent) => void;
      log: PipelineLogger;
      /** Logged (warn) when a message fails `parseEvent`; defaults to `events.subscriber.invalid_event`. */
      invalidEventStage?: string;
      /** Logged (error) when `onEvent` throws; defaults to `events.subscriber.listener_failed`. */
      listenerFailedStage?: string;
      subscribeStartStage?: string;
      subscribeSuccessStage?: string;
      subscribeFailedStage: string;
    }
  ) {
    this.eventClient = options.createClient();
  }

  async start() {
    for (;;) {
      try {
        if (this.options.subscribeStartStage) {
          this.options.log('info', this.options.subscribeStartStage, {
            channel: this.options.channel,
          });
        }

        await this.eventClient.subscribeJson<unknown>(this.options.channel, (raw) => {
          this.deliver(raw);
        });

        if (this.options.subscribeSuccessStage) {
          this.options.log('info', this.options.subscribeSuccessStage, {
            channel: this.options.channel,
          });
        }
        return;
      } catch (error) {
        this.options.log('error', this.options.subscribeFailedStage, {
          channel: this.options.channel,
          retryMs: this.options.redisRetryMs,
          error: error instanceof Error ? error.message : 'Unknown Redis error',
        });
        this.eventClient.disconnect();
        this.eventClient = this.options.createClient();
        await sleep(this.options.redisRetryMs);
      }
    }
  }

  /** A malformed message or a throwing listener is logged and skipped, never thrown. */
  private deliver(raw: unknown) {
    let event: TEvent;
    try {
      event = this.options.parseEvent(raw);
    } catch (error) {
      this.options.log(
        'warn',
        this.options.invalidEventStage ?? 'events.subscriber.invalid_event',
        {
          channel: this.options.channel,
          eventType: readEventType(raw),
          error: errorMessageOf(error),
        }
      );
      return;
    }

    try {
      this.options.onEvent(event);
    } catch (error) {
      this.options.log(
        'error',
        this.options.listenerFailedStage ?? 'events.subscriber.listener_failed',
        {
          channel: this.options.channel,
          eventType: event.type,
          error: errorMessageOf(error),
        }
      );
    }
  }
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The `type` of a message for a log line, or null when it has none. */
function readEventType(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null || !('type' in raw)) return null;
  return typeof raw.type === 'string' ? raw.type : null;
}

export * from './job-queue-types';
export { createRedisCommandClient } from './redis-command-client';
export { RedisStreamJobQueue } from './redis-stream-job-queue';
export { RedisStreamJobConsumer } from './redis-stream-job-consumer';
export { createJobEventStreamReader, createJobEventStreamWriter } from './job-event-stream';
export { RedisCommandLockProvider } from './redis-lock';
export { stopAllLoops } from './stop-all-loops';
