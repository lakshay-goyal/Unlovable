import { RedisClient } from 'bun';

import {
  DEFAULT_REDIS_URL,
  REDIS_BLOCKING_POP_GUARD_MS,
  REDIS_CONNECTION_TIMEOUT_MS,
  REDIS_OPERATION_TIMEOUT_MS,
} from '../constants/index';
import { logGenerationPipelineEvent } from '../plans/logger';

import type { RedisValueParser } from '@repo/shared-types/service-integrations/redis/index';

/** Sentinel resolved by the client-side guard when a BLPOP overruns its cap. */
const BLOCKING_POP_TIMED_OUT = Symbol('redis.blpop.timeout');

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * JSON text → value checked by `parse` (when given). Returns `{ ok: false }` instead of throwing,
 * so one malformed message is skipped and never breaks a loop or a subscription.
 */
function readJsonValue<TValue>(
  text: string,
  parse: RedisValueParser<TValue> | undefined
):
  | { ok: true; value: TValue }
  | { ok: false; reason: 'invalid_json' | 'invalid_shape'; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: 'invalid_json', error: errorMessageOf(error) };
  }
  if (!parse) {
    // Back-compat: callers that pass no parser get the JSON value as their declared type.
    return { ok: true, value: raw as TValue };
  }
  try {
    return { ok: true, value: parse(raw) };
  } catch (error) {
    return { ok: false, reason: 'invalid_shape', error: errorMessageOf(error) };
  }
}

/** JSON list and pub/sub adapter used by legacy queue bridges and live worker event delivery. */
export class RedisJsonClient {
  private readonly client: RedisClient;
  private readonly subscriber: RedisClient;
  private readonly operationTimeoutMs: number;
  private readonly blockingPopGuardMs: number;

  /** `log` defaults to `logGenerationPipelineEvent`; tests pass a recorder. */
  constructor(
    url = process.env.REDIS_URL ?? DEFAULT_REDIS_URL,
    private readonly log: typeof logGenerationPipelineEvent = logGenerationPipelineEvent
  ) {
    const connectionTimeout = Number(
      process.env.REDIS_CONNECTION_TIMEOUT_MS ?? REDIS_CONNECTION_TIMEOUT_MS
    );
    this.operationTimeoutMs = Number(
      process.env.REDIS_OPERATION_TIMEOUT_MS ?? REDIS_OPERATION_TIMEOUT_MS
    );
    this.blockingPopGuardMs = Number(
      process.env.REDIS_BLOCKING_POP_GUARD_MS ?? REDIS_BLOCKING_POP_GUARD_MS
    );
    this.client = new RedisClient(url, { connectionTimeout });
    this.subscriber = new RedisClient(url, { connectionTimeout });
  }

  private async withTimeout<TValue>(
    operation: Promise<TValue>,
    label: string,
    timeoutMs = this.operationTimeoutMs
  ) {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            reject(new Error(`Redis operation timed out after ${timeoutMs}ms: ${label}`));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  async connect() {
    if (!this.client.connected) {
      await this.withTimeout(this.client.connect(), 'connect');
    }
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- Preserve the asynchronous interface and reject synchronous implementation failures.
  async disconnect() {
    this.client.close();
    this.subscriber.close();
  }

  async pushJson<TValue>(queue: string, value: TValue) {
    await this.connect();
    await this.withTimeout(this.client.rpush(queue, JSON.stringify(value)), `rpush:${queue}`);
  }

  /**
   * BLPOP one JSON value. A value that is not JSON, or that `parse` rejects, is logged and
   * dropped (resolves null, like an empty pop) instead of throwing into the worker loop.
   */
  async blockingPopJson<TValue = unknown>(
    queue: string,
    timeoutSeconds = 0,
    parse?: RedisValueParser<TValue>
  ): Promise<TValue | null> {
    await this.connect();

    // Always give BLPOP a FINITE server-side timeout. With timeoutSeconds=0 the
    // command blocks forever server-side; if we then abandon it client-side (the
    // guard below) the orphaned BLPOP stays live on the socket and consumes —
    // then silently drops — the next value pushed to the queue, stalling the
    // worker permanently (jobs vanish, nothing is logged or processed). A finite
    // timeout makes each loop iteration issue a BLPOP that Redis itself
    // completes, so a value is only ever delivered to a BLPOP we are still
    // awaiting, and the loop self-recovers after a Redis restart.
    const serverTimeoutSeconds =
      timeoutSeconds > 0 ? timeoutSeconds : Math.max(1, Math.ceil(this.blockingPopGuardMs / 1000));

    // The guard only fires if the socket is wedged — no reply even after the
    // server-side timeout should have returned. In that case close the
    // connection so the stuck BLPOP dies with it instead of lingering to swallow
    // a future job; the next call reconnects.
    const guardMs = serverTimeoutSeconds * 1000 + this.operationTimeoutMs;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const guard = new Promise<typeof BLOCKING_POP_TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(BLOCKING_POP_TIMED_OUT), guardMs);
    });

    let result: Awaited<ReturnType<RedisClient['blpop']>> | typeof BLOCKING_POP_TIMED_OUT;
    try {
      result = await Promise.race([this.client.blpop(queue, serverTimeoutSeconds), guard]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    if (result === BLOCKING_POP_TIMED_OUT) {
      this.client.close();
      return null;
    }

    if (!result) {
      return null;
    }

    const read = readJsonValue(result[1], parse);
    if (!read.ok) {
      this.log('warn', 'redis.blpop.invalid_value', {
        queue,
        reason: read.reason,
        error: read.error,
      });
      return null;
    }
    return read.value;
  }

  async publishJson<TValue>(channel: string, value: TValue) {
    await this.connect();
    return this.withTimeout(
      this.client.publish(channel, JSON.stringify(value)),
      `publish:${channel}`
    );
  }

  /**
   * Subscribe to JSON messages. A message that is not JSON, or that `parse` rejects, is logged and
   * skipped; a listener that throws or rejects is logged. Nothing is thrown inside Bun's handler.
   */
  async subscribeJson<TValue = unknown>(
    channel: string,
    listener: (value: TValue, channel: string) => void | Promise<void>,
    parse?: RedisValueParser<TValue>
  ) {
    const handler = (message: string, messageChannel: string) => {
      const read = readJsonValue(message, parse);
      if (!read.ok) {
        this.log('warn', 'redis.subscribe.invalid_message', {
          channel: messageChannel,
          reason: read.reason,
          error: read.error,
        });
        return;
      }
      void this.deliverToListener(() => listener(read.value, messageChannel), messageChannel);
    };

    let subscribed = false;

    // SUBSCRIBE is per-connection state. Bun's RedisClient silently reconnects a
    // dropped socket (e.g. Redis restarting on a redeploy) but does NOT replay
    // the subscription, so the channel goes permanently silent with no error
    // thrown to the original caller — the caller's subscribe promise resolved
    // long ago. Re-issue SUBSCRIBE on every reconnect so pub/sub survives a
    // Redis restart instead of dead-ending the codegen SSE/WS stream.
    this.subscriber.onconnect = () => {
      if (!subscribed) {
        return;
      }
      console.info(`[redis] subscriber reconnected; re-subscribing to ${channel}`);
      void this.subscriber.subscribe(channel, handler).catch((error: unknown) => {
        console.error(
          `[redis] re-subscribe to ${channel} failed:`,
          error instanceof Error ? error.message : error
        );
      });
    };
    this.subscriber.onclose = (error) => {
      console.warn(`[redis] subscriber socket closed for ${channel}:`, error?.message ?? error);
    };

    if (!this.subscriber.connected) {
      await this.withTimeout(this.subscriber.connect(), 'subscriber.connect');
    }

    await this.withTimeout(this.subscriber.subscribe(channel, handler), `subscribe:${channel}`);
    subscribed = true;
  }

  /** Runs one listener call; a sync throw or a rejection is logged, never left unhandled. */
  private async deliverToListener(
    callListener: () => void | Promise<void>,
    channel: string
  ): Promise<void> {
    try {
      await callListener();
    } catch (error) {
      this.log('error', 'redis.subscribe.listener_failed', {
        channel,
        error: errorMessageOf(error),
      });
    }
  }
}

/** Creates a Redis JSON adapter; callers connect when their first operation starts. */
export function createRedisJsonClient(url?: string) {
  return new RedisJsonClient(url);
}
