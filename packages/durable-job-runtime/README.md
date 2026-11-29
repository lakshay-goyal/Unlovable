# Durable job runtime

`@repo/durable-job-runtime` — Reusable Redis Streams job queues, leases,
retries, event streams, locks, and client event delivery.

## Where to start

| Path                                  | Responsibility                                                             |
| ------------------------------------- | -------------------------------------------------------------------------- |
| `src/redis-stream-job-queue.ts`       | RedisStreamJobQueue produces durable jobs with deduplication.              |
| `src/redis-stream-job-consumer.ts`    | RedisStreamJobConsumer claims jobs, renews leases, and retries failures.   |
| `src/job-event-stream.ts`             | Reads and writes resumable event history and live announcements.           |
| `src/redis-lock.ts`                   | RedisCommandLockProvider serializes work using expiring ownership tokens.  |
| `src/job-event-websocket-registry.ts` | JobEventWebSocketRegistry sends an event only to sockets watching its job. |
| `src/redis-json-event-subscriber.ts`  | RedisJsonEventSubscriber reconnects and validates incoming pub/sub events. |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
