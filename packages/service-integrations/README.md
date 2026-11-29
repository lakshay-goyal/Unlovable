# Shared service integrations

`@repo/service-integrations` — Shared service constants, Redis JSON access,
stream-token signing, generation logging, and S3 artifact access.

## Where to start

| Path                                 | Responsibility                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `src/constants/`                     | Shared service defaults, queue names, preview templates, and client presentation constants. |
| `src/redis/index.ts`                 | RedisJsonClient and createRedisJsonClient for JSON queues and pub/sub messages.             |
| `src/plans/index.ts`                 | Generation event helpers, shared contracts, and signed stream/control tokens.               |
| `src/plans/logger.ts`                | logGenerationPipelineEvent writes structured generation logs.                               |
| `src/storage/s3-artifact-storage.ts` | Persists and retrieves generated artifacts from S3.                                         |
| `src/env/required-secrets.ts`        | Checks service startup secrets without printing their values.                               |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
