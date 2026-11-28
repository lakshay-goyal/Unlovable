import type { ServerWebSocket } from 'bun';

export type PipelineLogLevel = 'debug' | 'info' | 'warn' | 'error';
export type PipelineLogger = (
  level: PipelineLogLevel,
  stage: string,
  fields?: Record<string, string | number | boolean | null | undefined>
) => void;

export type JsonQueueClient = {
  blockingPopJson<TValue>(queue: string, timeoutSeconds?: number): Promise<TValue | null>;
  pushJson<TValue>(queue: string, value: TValue): Promise<unknown>;
  publishJson<TValue>(channel: string, value: TValue): Promise<unknown>;
  subscribeJson<TValue>(
    channel: string,
    listener: (value: TValue, channel: string) => void | Promise<void>
  ): Promise<unknown>;
  disconnect(): unknown;
};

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
      onEvent: (event: TEvent) => void;
      log: PipelineLogger;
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

        await this.eventClient.subscribeJson<TEvent>(this.options.channel, (event) => {
          this.options.onEvent(event);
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
}

export class QueueRouter<TRequestJob extends { jobId: string }, TWorkerJob> {
  private queueClient: JsonQueueClient;
  private eventClient: JsonQueueClient;

  constructor(
    private readonly options: {
      requestQueue: string;
      workerQueue: string;
      redisRetryMs: number;
      createClient: () => JsonQueueClient;
      createWorkerJob: (job: TRequestJob) => TWorkerJob;
      publishQueuedEvent: (eventClient: JsonQueueClient, job: TRequestJob) => Promise<void>;
      log: PipelineLogger;
      routerStartStage: string;
      queueUnavailableStage: string;
      jobReceivedStage?: string;
      workerEnqueueStartStage?: string;
      workerEnqueueSuccessStage?: string;
      workerEnqueueFailedStage: string;
      getJobFields: (job: TRequestJob) => Record<string, string | number | boolean | null>;
      getWorkerJobFields?: (job: TWorkerJob) => Record<string, string | number | boolean | null>;
    }
  ) {
    this.queueClient = options.createClient();
    this.eventClient = options.createClient();
  }

  async start() {
    this.options.log('info', this.options.routerStartStage, {
      requestQueue: this.options.requestQueue,
      workerQueue: this.options.workerQueue,
    });

    for (;;) {
      const job = await this.popRequestJob();

      if (!job) {
        continue;
      }

      await this.routeJob(job);
    }
  }

  private async popRequestJob() {
    try {
      return await this.queueClient.blockingPopJson<TRequestJob>(this.options.requestQueue, 0);
    } catch (error) {
      this.options.log('error', this.options.queueUnavailableStage, {
        retryMs: this.options.redisRetryMs,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      this.queueClient.disconnect();
      this.queueClient = this.options.createClient();
      await sleep(this.options.redisRetryMs);
      return null;
    }
  }

  private async routeJob(job: TRequestJob) {
    if (this.options.jobReceivedStage) {
      this.options.log('info', this.options.jobReceivedStage, {
        ...this.options.getJobFields(job),
      });
    }

    const workerJob = this.options.createWorkerJob(job);

    try {
      await this.options.publishQueuedEvent(this.eventClient, job);

      if (this.options.workerEnqueueStartStage) {
        this.options.log('info', this.options.workerEnqueueStartStage, {
          ...this.options.getWorkerJobFields?.(workerJob),
          queue: this.options.workerQueue,
        });
      }

      await this.queueClient.pushJson(this.options.workerQueue, workerJob);

      if (this.options.workerEnqueueSuccessStage) {
        this.options.log('info', this.options.workerEnqueueSuccessStage, {
          ...this.options.getWorkerJobFields?.(workerJob),
          queue: this.options.workerQueue,
        });
      }
    } catch (error) {
      this.options.log('error', this.options.workerEnqueueFailedStage, {
        ...this.options.getJobFields(job),
        retryMs: this.options.redisRetryMs,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      this.queueClient.disconnect();
      this.eventClient.disconnect();
      this.queueClient = this.options.createClient();
      this.eventClient = this.options.createClient();
      await sleep(this.options.redisRetryMs);
    }
  }
}

export * from './job-queue-types';
export { createRedisCommandClient } from './redis-command-client';
export { RedisStreamJobQueue, type RedisStreamJobQueueOptions } from './redis-stream-job-queue';
export { RedisStreamJobConsumer } from './redis-stream-job-consumer';
export { createJobEventStreamReader, createJobEventStreamWriter } from './job-event-stream';
export { RedisCommandLockProvider } from './redis-lock';
export { stopAllLoops, type StoppableLoop } from './stop-all-loops';
