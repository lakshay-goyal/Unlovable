# @repo/validation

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
import { CreatePlanSchema } from '@repo/validation/backend/plans';
import { parsePlanConfig } from '@repo/validation/environment/plan-generation';
```

Environment modules do not parse `process.env` at import time. Apps apply the
parsers at startup. The backend schema factory accepts configured defaults to
avoid a dependency cycle with `@repo/config`. Existing backend request contracts
use `zod/v3` through the compatibility entry point shipped with the pinned Zod 4
version, preserving their validation messages and behavior.

Schema-inferred types stay beside their schemas. Other contracts and error
classes live in `@repo/types`.
