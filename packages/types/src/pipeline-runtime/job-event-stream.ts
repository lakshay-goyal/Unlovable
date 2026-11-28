/** The part of Bun's `RedisClient` a pub/sub subscription uses; tests pass a fake. */
export type RedisSubscriberClient = {
  onconnect: (() => void) | null;
  onclose: ((error: Error) => void) | null;
  subscribe(channel: string, listener: (message: string) => void): Promise<number>;
  unsubscribe(channel: string, listener?: (message: string) => void): Promise<void>;
  close(): void;
};
