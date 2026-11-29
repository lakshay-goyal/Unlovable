/** Validates a value read back from Redis and returns it typed; throws when it is malformed. */
export type RedisValueParser<TValue> = (raw: unknown) => TValue;
