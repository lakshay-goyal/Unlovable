# Durable job runtime

`@repo/durable-job-runtime` — Reusable Redis Streams job queues, leases,
retries, event streams, locks, and client event delivery.

## Where to start

| Path                                         | Responsibility                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `src/queue/redis-stream-job-queue.ts`        | RedisStreamJobQueue produces durable jobs with deduplication.              |
| `src/queue/redis-stream-job-consumer.ts`     | RedisStreamJobConsumer claims jobs, renews leases, and retries failures.   |
| `src/events/job-event-stream.ts`             | Reads and writes resumable event history and live announcements.           |
| `src/redis/redis-lock.ts`                    | RedisCommandLockProvider serializes work using expiring ownership tokens.  |
| `src/events/job-event-websocket-registry.ts` | JobEventWebSocketRegistry sends an event only to sockets watching its job. |
| `src/events/redis-json-event-subscriber.ts`  | RedisJsonEventSubscriber reconnects and validates incoming pub/sub events. |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Internal layout

Queue operations live in `src/queue/`, event delivery in `src/events/`, Redis
primitives in `src/redis/`, and loop/logging utilities in `src/runtime/`.
