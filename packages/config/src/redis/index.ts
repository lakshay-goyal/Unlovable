import { RedisClient } from 'bun';
import {
  DEFAULT_REDIS_URL,
  REDIS_CONNECTION_TIMEOUT_MS,
  REDIS_OPERATION_TIMEOUT_MS,
} from '../constants/index.js';

export class RedisJsonClient {
  private readonly client: RedisClient;
  private readonly subscriber: RedisClient;
  private readonly operationTimeoutMs: number;

  constructor(url = process.env.REDIS_URL ?? DEFAULT_REDIS_URL) {
    const connectionTimeout = Number(
      process.env.REDIS_CONNECTION_TIMEOUT_MS ?? REDIS_CONNECTION_TIMEOUT_MS
    );
    this.operationTimeoutMs = Number(
      process.env.REDIS_OPERATION_TIMEOUT_MS ?? REDIS_OPERATION_TIMEOUT_MS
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
            reject(
              new Error(
                `Redis operation timed out after ${timeoutMs}ms: ${label}`
              )
            );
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

  async disconnect() {
    this.client.close();
    this.subscriber.close();
  }

  async pushJson<TValue>(queue: string, value: TValue) {
    await this.connect();
    await this.withTimeout(
      this.client.rpush(queue, JSON.stringify(value)),
      `rpush:${queue}`
    );
  }

  async blockingPopJson<TValue>(queue: string, timeoutSeconds = 0) {
    await this.connect();
    const result = await this.client.blpop(queue, timeoutSeconds);

    if (!result) {
      return null;
    }

    return JSON.parse(result[1]) as TValue;
  }

  async publishJson<TValue>(channel: string, value: TValue) {
    await this.connect();
    return this.withTimeout(
      this.client.publish(channel, JSON.stringify(value)),
      `publish:${channel}`
    );
  }

  async subscribeJson<TValue>(
    channel: string,
    listener: (value: TValue, channel: string) => void | Promise<void>
  ) {
    if (!this.subscriber.connected) {
      await this.withTimeout(this.subscriber.connect(), 'subscriber.connect');
    }

    await this.withTimeout(
      this.subscriber.subscribe(channel, (message, messageChannel) => {
        void listener(JSON.parse(message) as TValue, messageChannel);
      }),
      `subscribe:${channel}`
    );
  }
}

export function redisJsonClient(url?: string) {
  return new RedisJsonClient(url);
}
