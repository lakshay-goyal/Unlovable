/** Subscribes to worker events over Redis, validates each payload, and retries connection failures. */
/** Subscribes to worker events over Redis, validates each payload, and retries connection failures. */
import { sleep } from '../runtime/worker-runtime-utilities';

import type { JsonQueueClient, PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

/** Reconnects after subscription failures and logs malformed events without breaking delivery. */
export class RedisJsonEventSubscriber<TEvent extends { type: string }> {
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
