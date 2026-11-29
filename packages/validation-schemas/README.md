# Validation schemas

`@repo/validation-schemas` — Zod schemas and parsers for HTTP inputs,
environment settings, jobs, events, tokens, and external model responses.

## Where to start

| Path                   | Responsibility                                                                  |
| ---------------------- | ------------------------------------------------------------------------------- |
| `src/backend/`         | Validates backend request bodies, queries, and route parameters.                |
| `src/environment/`     | Parses service environment settings without reading process.env at import time. |
| `src/jobs/`            | Validates durable job envelopes and their payloads.                             |
| `src/events/`          | Validates worker and project stream events.                                     |
| `src/plan-generation/` | Validates planning-model responses.                                             |
| `src/ingestion/`       | Validates component embedding responses.                                        |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.

## Setup and further details

Zod schemas and validation parsers for the entire workspace:

- `backend/`: plan and project request schemas and inferred request types.
- `environment/`: side-effect-free environment parsers for every backend
  service.
- `events/` and `jobs/`: stream events, queue envelopes, and durable job
  payloads.
- `plan-generation/`, `codegen/`, and `ingestion/`: external and model
  responses.
- `tokens/`, `revisions/`, and `streams/`: signed token payloads, revision
  manifests, and persisted stream metadata.

Import individual modules so clients only load the schemas they need:

```ts
import { CreatePlanSchema } from '@repo/validation-schemas/backend/plans';
import { parsePlanConfig } from '@repo/validation-schemas/environment/plan-generation';
```

Environment modules do not parse `process.env` at import time. Apps apply the
parsers at startup. The backend schema factory accepts configured defaults to
avoid a dependency cycle with `@repo/service-integrations`. Existing backend
request contracts use `zod/v3` through the compatibility entry point shipped
with the pinned Zod 4 version, preserving their validation messages and
behavior.

Schema-inferred types stay beside their schemas. Other contracts and error
classes live in `@repo/shared-types`.
