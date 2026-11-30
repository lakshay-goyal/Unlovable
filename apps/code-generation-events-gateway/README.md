# Code generation events gateway

`code-generation-events-gateway` — Streams code-worker Redis events to
authenticated WebSocket clients and recovers stale or legacy jobs.

## Where to start

| Path                                        | Responsibility                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/index.ts`                              | Starts the event subscriber, WebSocket server, and maintenance tasks.                 |
| `src/generation-events-websocket-server.ts` | Serves /health and authenticates /ws/codegen connections.                             |
| `src/worker-events-redis-subscriber.ts`     | Validates code-generation events received through Redis and forwards them to clients. |
| `src/job-event-websocket-registry.ts`       | Groups client sockets by the generation job they are watching.                        |
| `src/maintenance/`                          | Migrates legacy queued jobs, recovers stale jobs, and monitors dead-letter queues.    |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.
