# Validation schemas

`@repo/validation-schemas` — Zod schemas and parsers for HTTP inputs, jobs,
events, tokens, and external model responses.

## Where to start

| Path                   | Responsibility                                                   |
| ---------------------- | ---------------------------------------------------------------- |
| `src/backend/`         | Validates backend request bodies, queries, and route parameters. |
| `src/jobs/`            | Validates durable job envelopes and their payloads.              |
| `src/events/`          | Validates worker and project stream events.                      |
| `src/plan-generation/` | Validates planning-model responses.                              |
| `src/ingestion/`       | Validates component embedding responses.                         |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Zod schemas and validation parsers for the entire workspace:

- `backend/`: plan and project request schemas and inferred request types.
- `events/` and `jobs/`: stream events, queue envelopes, and durable job
  payloads.
- `plan-generation/`, `codegen/`, and `ingestion/`: external and model
  responses.
- `tokens/`, `revisions/`, and `streams/`: signed token payloads, revision
  manifests, and persisted stream metadata.

Import individual modules so clients only load the schemas they need:

```ts
import { CreatePlanSchema } from '@repo/validation-schemas/backend/plans';
import { parsePlanConfig } from '@repo/utils/env/plan-generation';
```

Environment parsers and defaults live in [`@repo/utils`](../utils/README.md).
Backend request contracts use `zod/v3` through the compatibility entry point
shipped with the pinned Zod 4 version, preserving their validation messages and
behavior.

Schema-inferred types stay beside their schemas. Other contracts and error
classes live in `@repo/shared-types`.
