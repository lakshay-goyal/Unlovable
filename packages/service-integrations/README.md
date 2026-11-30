# Shared service integrations

`@repo/service-integrations` provides Redis JSON access, stream-token signing,
generation logging, and S3 artifact access. Shared constants, environment
contracts, startup secret checks, and preview templates live in
[`@repo/utils`](../utils/README.md).

| Path                                 | Responsibility                                       |
| ------------------------------------ | ---------------------------------------------------- |
| `src/redis/index.ts`                 | Redis JSON queues and pub/sub clients.               |
| `src/plans/index.ts`                 | Generation helpers and signed stream/control tokens. |
| `src/plans/logger.ts`                | Structured generation logs.                          |
| `src/storage/s3-artifact-storage.ts` | Retrieves generated artifacts from S3.               |

Import runtime helpers through `/redis`, `/plans`, and `/storage`. Import
constants through `@repo/utils/constants` and secret checks through
`@repo/utils/env/secrets/required-secrets`.

## Internal layout

`src/plans/index.ts` is the public entry point. Token encoding and the three
token-signing flows live in `src/plans/tokens/`; plan transformations live in
`src/plans/generated-plan.ts`.
