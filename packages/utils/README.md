# Shared configuration and constants

`@repo/utils` owns the environment contracts, service settings, and shared
constants for the monorepo. Start with the
[complete environment reference](.env.example) or the
[service templates and setup instructions](src/env/examples/README.md).

| Folder           | Contents                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/env/`       | Environment parsers, auth/database/Redis/storage readers, secret checks, file loading, and service examples. Parsers accept an environment object for testing. |
| `src/constants/` | Application and UI constants, network defaults, queues, timeouts, preview templates, and service tuning values. No server initialization.                      |
| `src/config/`    | Service-specific validated snapshots and development configuration. Import only the configuration for the process being started.                               |

```ts
import { DEFAULT_BACKEND_PORT } from '@repo/utils/constants';
import { parseCodegenConfig } from '@repo/utils/env/services/codegen-worker';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
```

The package root exports client-safe constants. Environment readers and service
snapshots use explicit subpath imports so a web/mobile import cannot initialize
server configuration or require unrelated secrets. Utils depends on Zod and
shared tooling; it does not depend on applications, the database, or
infrastructure clients.

Environment snapshots retain their existing startup timing. Database readers run
after dotenv loading. Stream-token secret readers and the OpenRouter key reader
retain their request-time behavior. The component indexer's default corpus path
still points to `packages/component-library-indexer/data`.

Framework entry files (`next.config.ts`, Metro/Babel/Tailwind configs, Drizzle
config, Docker, Terraform, ESLint and TypeScript configs) stay at the paths
their tools require. Application settings and reusable values belong here;
integration clients and orchestration stay in their owning workspaces. Parser
syntax, domain state transitions, and prompt contents stay with their
implementations.

When adding an environment setting, add its parser/reader here, document it in
`.env.example` and the relevant service example, and declare it in `turbo.json`.
Keep actual credentials in the existing gitignored `.env` files. Public Expo
values are read statically at the app boundary and passed into
`env/clients/public-client` so they can be embedded by Metro.

## Internal layout

Environment readers are grouped under `env/clients`, `env/services`,
`env/infrastructure`, and `env/secrets`. Constants are grouped under
`constants/clients`, `constants/services`, `constants/generation`,
`constants/jobs`, `constants/network`, and `constants/revisions`.
