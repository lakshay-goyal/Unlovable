# Unlovable

An AI-powered app-building platform built as a Turborepo monorepo — web and
mobile clients, dual Redis-backed AI pipelines (plan + code generation), E2B
sandbox previews, and a Docker Compose stack for local development.

## Code quality

Run `bun run check` for linting, formatting, and type checks across the
workspace. Use `bun run lint:fix` and `bun run format` to apply automatic fixes.
A pre-commit hook checks staged files after `bun install`. See the
[shared quality rules](packages/eslint-config/README.md) for the full workflow.

## System Architecture

![Unlovable V2 Architecture](packages/assets/architecture/UnlovableV2Architecture.png)

**How a prompt becomes a live preview:**

1. **Prompt submission** — the user enters a natural-language idea on web or
   mobile; the Backend API validates auth and persists the request to
   PostgreSQL.
2. **Plan generation** — the Backend enqueues a durable job on Redis. The Plan
   Generation worker claims it and calls an LLM (OpenRouter) to produce a
   structured plan.
3. **Live plan streaming** — the client opens a WebSocket to the Plan Events
   Gateway (`:3003`) and receives worker progress events in real time.
4. **Plan approval** — once the user approves, the Backend triggers the
   code-generation pipeline through the same queue → worker → event gateway
   pattern.
5. **Code generation** — the Code Generation worker parses Bolt XML, assembles
   files, uploads artifacts to S3, and spins up an E2B sandbox for a live
   preview (Vite or Next.js).
6. **Live codegen streaming** — the client connects to the Code Generation
   Events Gateway (`:3004`) for XML chunks, queue status, and sandbox heartbeat
   updates.

```text
Web / mobile → Backend API :3002 → Redis durable job streams
                                         ↓
                     Plan worker / Code generation worker :3005
                                         ↓
                            Redis event history + pub/sub
                                         ↓
                  Plan events :3003 / Code generation events :3004
                                         ↓
                              Web / mobile subscribers

PostgreSQL stores jobs, projects, and revisions.
S3 stores generated files; E2B runs sandbox previews.
```

## Web UI

<p align="center">
  <img src="packages/assets/images/WebImage1.png" alt="Web UI — landing and prompt form" width="49%" />
  <img src="packages/assets/images/WebImage2.png" alt="Web UI — plan and code preview" width="49%" />
</p>

## Mobile UI

<p align="center">
  <img src="packages/assets/images/MobileImage1.png" alt="Mobile UI — home screen" width="32%" />
  <img src="packages/assets/images/MobileImage2.png" alt="Mobile UI — project detail" width="32%" />
  <img src="packages/assets/images/MobileImage3.png" alt="Mobile UI — auth and settings" width="32%" />
</p>

## Demo Video

<table>
  <tr>
    <th>Web demo</th>
    <th>Mobile demo</th>
  </tr>
  <tr>
    <td width="50%">
      <video src="https://raw.githubusercontent.com/lakshay-goyal/UnlovableV2/main/packages/assets/video/UnlovableWeb.mp4" controls width="100%"></video>
    </td>
    <td width="50%">
      <video src="https://raw.githubusercontent.com/lakshay-goyal/UnlovableV2/main/packages/assets/video/UnlovableMobile.mp4" controls width="100%"></video>
    </td>
  </tr>
</table>

<!-- The <video> players above stream from raw.githubusercontent.com.
     If a player shows blank, drag each .mp4 into the GitHub web editor
     and swap the src for the generated user-attachments URL. -->

Direct links: [web demo](packages/assets/video/UnlovableWeb.mp4) ·
[mobile demo](packages/assets/video/UnlovableMobile.mp4)

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) ≥ 1.3
- [Docker](https://docs.docker.com/get-docker/) (for the containerized stack)
- API keys: OpenRouter (plan/codegen LLM), E2B (sandbox previews), AWS S3
  (artifact storage)

### Local development (recommended)

```bash
bun install

# Copy env templates
cp packages/utils/src/env/examples/.env.MobileApp.example apps/mobile/.env
cp packages/utils/src/env/examples/.env.Backend.example apps/docker/env/.env.Backend
# … repeat for other services — see apps/docker/env/README.md

# Full stack: ngrok + backend + workers + web + mobile
bun run dev

# Without ngrok (backend + workers + web + mobile)
bun run dev:local

# Mobile only (backend must already be running)
bun run dev:mobile
```

| Service                        | Port |
| ------------------------------ | ---- |
| Web (Next.js)                  | 3001 |
| Backend API                    | 3002 |
| Plan Events Gateway            | 3003 |
| Code Generation Events Gateway | 3004 |
| Code Generation (E2B control)  | 3005 |
| PostgreSQL                     | 5434 |
| Redis                          | 6379 |

Open [http://localhost:3001](http://localhost:3001) for the web app.

### Docker Compose

```bash
# Create env files from templates (see apps/docker/env/README.md)
for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration; do
  cp "packages/utils/src/env/examples/.env.${service}.example" "apps/docker/env/.env.${service}"
done

# Start the full stack (mobile runs separately via Expo)
docker compose up -d --build
```

See [`apps/docker/env/README.md`](apps/docker/env/README.md) for per-service
credential setup.

### E2B sandbox templates

Build the preview templates used by the code generation worker:

```bash
bun run e2b:build:dev    # dev templates (Vite + Next.js)
bun run e2b:build:prod   # production templates
```

See [`sandbox-templates/README.md`](sandbox-templates/README.md) for template
details.

## Production deployment

Production uses [unlovable.lakshaygoyal.in](https://unlovable.lakshaygoyal.in).
GitHub Actions checks every push to `main`. A macOS LaunchAgent polls every five
minutes, builds the checked commit, runs Drizzle migrations, reviews and applies
the Terraform plan for Cloudflare Tunnel, and verifies the release through the
public hostname. The deployment workflow matches the live commit at
`/api/release` and checks web and API readiness.

Docker Desktop runs Next.js, the backend, the two event gateways, both optional
generation workers, PostgreSQL, Redis, and Qdrant. The web app and
email/password authentication work before OpenRouter and E2B are configured.
Docker volumes hold the database, queue, component index, and project revisions.
Production credentials and Terraform state live under
`~/.config/unlovable-deploy`. Keep the Mac awake, the user logged in, and Docker
Desktop running so releases and public requests can reach the application.

See the [deployment runbook](docs/deployment-runbook.html) for setup, logs,
backups, and recovery.

## Project navigation and naming

Each workspace README explains its responsibility and important modules. The
conventions below keep new work consistent with the feature folders.

### Code organization

- Group files by the capability they provide. Add a subfolder when a feature has
  separate jobs, storage, transport, rendering, or lifecycle responsibilities.
  Keep small, cohesive folders simple.
- Keep one production class per file; ESLint enforces this. Name the file after
  its class or responsibility using kebab-case. Local test doubles may share
  their test file; reusable doubles belong in test helper folders.
- Keep components focused on rendering. Put subscriptions, hydration, replay,
  and other independent effects in named hooks, and extract distinct panels into
  their own components. Framework route files should delegate to features.
- Extract a collaborator when a class starts owning separate responsibilities.
  Prefer composition over inheritance. A file approaching 300 lines deserves a
  responsibility review; split by behavior rather than an arbitrary line count.
  Static specifications and cohesive test scenarios can be longer.
- Keep package entry points as small export lists. Import implementation helpers
  directly within a feature, and preserve the package's public entry points.
- Keep shared contracts under their domain or mirrored workspace path in
  `packages/shared-types`; implementation classes stay in the owning workspace.
  Define each error class once and re-export it where an existing API needs it.
- Mirror source ownership in `packages/tests/src/<workspace>/`; keep fixtures
  and helpers with the feature they support. Update imports, package exports,
  filesystem lookups, and README navigation whenever files move.

Typical layouts:

```text
packages/durable-job-runtime/src/
  events/       # Event history, subscriptions, WebSocket delivery
  queue/        # Job production, consumption, leases and retries
  redis/        # Redis connections and ownership locks
  runtime/      # Logging and loop lifecycle

apps/code-generation-worker/src/features/preview/
  jobs/
    ensure/     # Processor and focused preview collaborators
  locking/      # Job locks and keepalive
  sandbox/      # Sandbox adapters, file sync and dev server
  sessions/     # Session persistence and legacy mirroring

apps/web/features/playground/
  components/
    chat/
    workspace/
  hooks/        # Streaming, hydration, replay and presence
  utils/        # Parsing and pure presentation helpers
```

### Applications

| Workspace                                                                            | Responsibility                                                                                               |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| [apps/backend](apps/backend/README.md)                                               | Express API for authentication, plans, project revisions, generation requests, and preview control.          |
| [apps/web](apps/web/README.md)                                                       | Next.js client for entering prompts, reviewing plans, editing generated projects, and viewing live previews. |
| [apps/mobile](apps/mobile/README.md)                                                 | Expo client for authentication, generation prompts, streamed plans, and sandbox previews.                    |
| [apps/plan-generation-worker](apps/plan-generation-worker/README.md)                 | Consumes durable plan jobs, analyzes prompts, retrieves component examples, and generates design plans.      |
| [apps/code-generation-worker](apps/code-generation-worker/README.md)                 | Consumes code creation, edit, repair, and preview jobs, stores project revisions, and manages E2B previews.  |
| [apps/plan-events-gateway](apps/plan-events-gateway/README.md)                       | Streams plan-worker Redis events to authenticated WebSocket clients and recovers stale or legacy jobs.       |
| [apps/code-generation-events-gateway](apps/code-generation-events-gateway/README.md) | Streams code-worker Redis events to authenticated WebSocket clients and recovers stale or legacy jobs.       |

### Shared packages

| Workspace                                                                                  | Responsibility                                                                                                        |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| [packages/auth](packages/auth/README.md)                                                   | Better Auth server configuration and browser, Next.js, and Expo session clients.                                      |
| [packages/backend-api-client](packages/backend-api-client/README.md)                       | Typed HTTP client for plans, generations, projects, revisions, turns, and preview control.                            |
| [packages/generated-artifact-xml](packages/generated-artifact-xml/README.md)               | Parses and serializes generated Bolt artifacts, complete revision snapshots, and search/replace edit XML.             |
| [packages/utils](packages/utils/README.md)                                                 | Central environment contracts, service configuration, env examples, and shared constants.                             |
| [packages/service-integrations](packages/service-integrations/README.md)                   | Redis JSON access, stream-token signing, generation logging, and S3 artifact access.                                  |
| [packages/database](packages/database/README.md)                                           | PostgreSQL connection, Drizzle schemas, and migration tooling for users, plans, projects, revisions, and previews.    |
| [packages/component-library-indexer](packages/component-library-indexer/README.md)         | Loads component markdown, chunks it, creates text embeddings, and indexes it in Qdrant for plan retrieval.            |
| [packages/durable-job-runtime](packages/durable-job-runtime/README.md)                     | Reusable Redis Streams job queues, leases, retries, event streams, locks, and client event delivery.                  |
| [packages/generation-display-formatters](packages/generation-display-formatters/README.md) | Shared client presentation helpers for plan, generation, sandbox, and streamed file-progress states.                  |
| [packages/project-revisions](packages/project-revisions/README.md)                         | Stores generated project file history, commits revisions, computes diffs, and applies search/replace edits.           |
| [packages/client-state](packages/client-state/README.md)                                   | Zustand authentication and prompt-draft stores plus the shared plan-event reducer for web and mobile.                 |
| [packages/shared-types](packages/shared-types/README.md)                                   | Shared application contracts, dependency interfaces, component props, and error classes mirrored by owning workspace. |
| [packages/validation-schemas](packages/validation-schemas/README.md)                       | Zod schemas and parsers for HTTP inputs, environment settings, jobs, events, tokens, and external model responses.    |
| [packages/ui-web](packages/ui-web/README.md)                                               | Shared React web components, styling helpers, and product landing-page components.                                    |
| [packages/ui-mobile](packages/ui-mobile/README.md)                                         | Shared React Native and NativeWind components and theme values for the mobile client.                                 |
| [packages/tests](packages/tests/README.md)                                                 | Central unit, integration, regression, property, and review tests with fixtures and in-memory collaborators.          |
| [packages/eslint-config](packages/eslint-config/README.md)                                 | Reusable ESLint rules for TypeScript, React, Next.js, and backend workspaces.                                         |
| [packages/typescript-config](packages/typescript-config/README.md)                         | Reusable TypeScript compiler settings for Bun services, Next.js applications, and shared React libraries.             |
| [packages/tailwind-config](packages/tailwind-config/README.md)                             | Shared Tailwind CSS styles and PostCSS configuration for web workspaces.                                              |

Other directories: `sandbox-templates/` builds E2B preview environments;
`apps/docker/` contains Dockerfiles and environment templates;
`infra/terraform/` contains AWS infrastructure; `packages/assets/` contains
screenshots, diagrams, and demo recordings.

## Technology Stack

- **Frontend**: Next.js 16, React 19, Tailwind CSS 4, Monaco Editor
- **Mobile**: Expo SDK 56, Expo Router, NativeWind, React Native
- **Backend**: Express 5, TypeScript, Better Auth (email + Google/GitHub OAuth)
- **Database**: PostgreSQL 16 (Drizzle ORM)
- **Messaging**: Redis 7 (job queues + event streams)
- **AI**: LangChain + OpenRouter (plan and code generation)
- **Sandboxes**: E2B (Vite and Next.js live previews)
- **Storage**: AWS S3 (generated artifact persistence)
- **Monorepo**: Turborepo + Bun workspaces
- **Infrastructure**: Docker Compose

## API Reference

The landing page embeds an interactive OpenAPI reference. The spec is served at
`GET /api/openapi` when the web app is running.

Key endpoint groups:

| Group            | Paths                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Authentication   | `/api/auth/sign-up/email`, `/api/auth/sign-in/email`, `/api/auth/sign-in/social`, `/api/auth/get-session` |
| Plans            | `POST /api/plans`, `GET /api/plans/latest`, `GET /api/plans/:id`, `POST /api/plans/:id/approve`           |
| Code generations | `GET /api/code-generations/:id`, `/events`, `/restore-preview`                                            |
| Streaming        | `WS /ws/plans` (:3003), `WS /ws/codegen` (:3004)                                                          |
| Sandbox control  | `POST /sandbox/heartbeat`, `POST /sandbox/stop` (:3005)                                                   |
