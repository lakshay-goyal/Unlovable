# Unlovable

An AI app builder for web and mobile. Describe an idea, review the plan,
generate a React or Next.js app, and make edits with a live preview.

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
   files, stores revisions on local disk or S3, and spins up an E2B sandbox for
   a live preview (Vite or Next.js).
6. **Live codegen streaming** — mobile connects to the Code Generation Events
   Gateway (`:3004`) over WebSocket; web reads the same events over SSE from the
   Backend. Both receive XML chunks, queue status, and sandbox updates.
7. **Edits and versions** — a follow-up message becomes an edit job. The worker
   loads the current XML snapshot, applies the LLM's search/replace edits, and
   saves a new version (`snapshot.xml.gz` and `patch.diff` on S3 or local disk,
   a version row in PostgreSQL). Failed builds trigger a repair job, and the
   Preview Manager syncs the new version into the E2B sandbox.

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

PostgreSQL stores jobs, projects, and revision metadata.
Qdrant stores component embeddings used during plan generation.
Local disk or S3 stores generated revision files; E2B runs sandbox previews.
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

## Project walkthrough

The web client uses **Next.js and React**; mobile uses **Expo and React
Native**. An **Express API** handles authentication and projects, while separate
workers use **OpenRouter** to generate plans and code. **Redis** handles jobs
and live updates, **PostgreSQL** stores application records, **Qdrant**
retrieves component examples, and **E2B** runs previews. Generated revisions use
local disk or S3.

### Folder structure

```text
apps/
  web/                         Next.js frontend
  mobile/                      Expo mobile app
  backend/                     Express API
  plan-generation-worker/      AI planning worker
  code-generation-worker/      Code generation and previews
  plan-events-gateway/         Live plan updates
  code-generation-events-gateway/  Live code updates
  docker/                      Dockerfiles and service env files
packages/
  auth/                        Shared authentication
  database/                    Drizzle schemas and migrations
  component-library-indexer/   Component examples and vector indexing
  ui-web/, ui-mobile/           Shared UI components
  tests/                       Central test suite
  ...                          Shared types, utilities, and runtime packages
sandbox-templates/             E2B starter apps
infra/mac-tunnel/              Cloudflare Tunnel Terraform (production)
scripts/                       Development and CI helpers
```

Each app/package has its own README for implementation details.

### Code organization

Keep code grouped by feature, shared contracts in `packages/shared-types`, and
tests under `packages/tests/src/<workspace>`. See the
[quality guide](packages/eslint-config/README.md) for linting and commit checks.

## Local setup

You need **Git, Bun 1.3+, Node.js 22.13+ (22.x), Docker with Compose v2**, and
**OpenSSL**. Start Docker before continuing. Run commands from the repository
root; shell examples use Bash/Zsh.

You also need **OpenRouter and E2B API keys**. App services and databases run
locally, but AI calls and previews use these external services. S3 and social
login are optional.

### 1. Clone and install

```bash
git clone https://github.com/lakshay-goyal/Unlovable.git
cd Unlovable
bun install --frozen-lockfile
```

### 2. Configure the environment

Create a root `.env` with the following values. Replace the API-key placeholders
and generate each of the three secrets with `openssl rand -hex 32`.

```dotenv
DATABASE_URL=postgresql://unlovable:unlovable@localhost:5434/unlovable
REDIS_URL=redis://localhost:6379
QDRANT_URL=http://localhost:6333
BETTER_AUTH_SECRET=replace_with_auth_secret
PLAN_STREAM_TOKEN_SECRET=replace_with_plan_secret
CODEGEN_STREAM_TOKEN_SECRET=replace_with_codegen_secret
BETTER_AUTH_URL=http://localhost:3002
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3001
BACKEND_ALLOWED_ORIGINS=http://localhost:3001
PLAN_ORCHESTRATOR_WS_URL=ws://localhost:3003
CODEGEN_ORCHESTRATOR_WS_URL=ws://localhost:3004
CODEGENERATION_CONTROL_PUBLIC_URL=http://localhost:3005
NEXT_PUBLIC_WEB_URL=http://localhost:3001
NEXT_PUBLIC_AUTH_URL=http://localhost:3002
NEXT_PUBLIC_BETTER_AUTH_URL=http://localhost:3002
BACKEND_INTERNAL_URL=http://localhost:3002
OPENROUTER_API_KEY=replace_with_openrouter_key
E2B_API_KEY=replace_with_e2b_key
REVISION_STORAGE_DRIVER=local
```

Leave S3 bucket settings unset to store revisions in `.data/revisions`. More
settings are listed in the [environment reference](packages/utils/.env.example).

### 3. Start databases and prepare data

Compose needs its service env files even when starting only databases. Copy
missing files, then initialize the local stack:

```bash
for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration; do
  if [ ! -f "apps/docker/env/.env.${service}" ]; then
    cp "packages/utils/src/env/examples/.env.${service}.example" "apps/docker/env/.env.${service}"
  fi
done

docker compose up -d --wait postgres redis qdrant
bun run --cwd packages/database db:migrate
bun run vectordb:ingest
bun run e2b:build:dev
```

No database dump or user seed is needed. Migrations create the tables; ingestion
indexes the included Markdown examples in
`packages/component-library-indexer/data/`. The E2B command builds the preview
templates in your account. Ingestion and template builds use external services.

### 4. Run the web stack

```bash
bunx turbo run dev --filter=backend --filter=plan-events-gateway --filter=plan-generation-worker --filter=code-generation-events-gateway --filter=code-generation-worker --filter=web
```

Open **[localhost:3001](http://localhost:3001)**, create an email/password
account, submit an idea, and approve its plan to generate an app. On later runs,
start the databases and rerun the command above. Repeat migrations after schema
updates; repeat ingestion/template builds when their inputs change.

**Service ports:** web `3001`, API `3002`, plan events `3003`, code events
`3004`, preview control `3005`, PostgreSQL `5434`, Redis `6379`, Qdrant `6333`.

**Mobile:** copy the
[mobile env templates](packages/utils/src/env/examples/README.md), set
`MOBILE_START_BACKEND=0` and `EXPO_PUBLIC_BACKEND_PORT=3002`, then follow the
[mobile guide](apps/mobile/README.md) to build the app. The template's `8080`
gateway is not part of this stack. Physical devices need your computer's LAN
address for auth, WebSocket, and preview-control URLs.

**All-Docker option:** fill the six service env files using the
[Docker env guide](apps/docker/env/README.md), then run
`docker compose up -d --build` instead of the host app command. Keep stream
secrets identical in root and service env files. For local storage, remove S3
placeholders and set `REVISION_STORAGE_DRIVER=local` and
`LOCAL_REVISION_STORAGE_DIR=/app/.data/revisions` in backend and code-worker env
files. Set backend `BETTER_AUTH_URL=http://localhost:3002`. Internal connections
use Docker hostnames; browser URLs use localhost.

## Command reference

Run these from the repository root after configuring the environment.

### Development and checks

| Command                                   | What it does                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| `bun install --frozen-lockfile`           | Install workspace dependencies from the lockfile.                                        |
| `bun run dev:local`                       | Start backend, workers, gateways, web, and mobile without ngrok. Configure mobile first. |
| `bun run dev`                             | Start the same services with an ngrok backend tunnel; requires ngrok setup.              |
| `bun run dev:mobile`                      | Start Expo; use `MOBILE_START_BACKEND=0` with an existing backend.                       |
| `bun run dev:mobile:tunnel`               | Start mobile and a backend with ngrok/Expo tunnels; stop an existing backend first.      |
| `bun run build`                           | Build/export the workspaces.                                                             |
| `bun run test`                            | Run the central test suite.                                                              |
| `bun run check`                           | Run lint, formatting, and type checks.                                                   |
| `bun run lint` / `bun run lint:fix`       | Check lint/dead code, or apply automatic lint fixes.                                     |
| `bun run lint:dead-code`                  | Run the unused-code check.                                                               |
| `bun run check-types`                     | Check workspace TypeScript types.                                                        |
| `bun run format` / `bun run format:check` | Format files, or check formatting without editing.                                       |
| `bun run lint:staged`                     | Check/fix staged files; also used by the commit hook.                                    |
| `bun run prepare`                         | Install Git hooks; normally runs during dependency installation.                         |

### Databases and preview templates

| Command                                                      | What it does                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `bun run --cwd packages/database db:migrate`                 | Apply database migrations; includes legacy migration baselining.                 |
| `bun run --cwd packages/database db:test`                    | Check the database connection.                                                   |
| `bun run --cwd packages/database db:studio`                  | Open the database browser.                                                       |
| `bun run --cwd packages/database db:generate`                | Generate migration files after schema changes.                                   |
| `bun run --cwd packages/database db:push`                    | Push the schema directly; an alternative to migrations for disposable databases. |
| `bun run vectordb:up` / `bun run vectordb:down`              | Start/stop Qdrant.                                                               |
| `bun run vectordb:ingest`                                    | Index the included component examples.                                           |
| `bun run vectordb:reingest`                                  | Drop and rebuild component collections.                                          |
| `bun run vectordb`                                           | Start Qdrant and run ingestion.                                                  |
| `bun run e2b:build:dev` / `bun run e2b:build:prod`           | Build both preview templates for development/production.                         |
| `bun run e2b:build:vite:dev` / `bun run e2b:build:vite:prod` | Build only the Vite template.                                                    |
| `bun run e2b:build:next:dev` / `bun run e2b:build:next:prod` | Build only the Next.js template.                                                 |

### Docker controls

| Command                                             | What it does                                     |
| --------------------------------------------------- | ------------------------------------------------ |
| `docker compose up -d --wait postgres redis qdrant` | Start local infrastructure.                      |
| `docker compose up -d --build`                      | Build/start the full container stack.            |
| `docker compose ps`                                 | Show container status.                           |
| `docker compose logs -f <service>`                  | Follow logs, e.g. `backend` or `codegeneration`. |
| `docker compose down`                               | Stop containers and keep stored data.            |

Stop host development servers with **Ctrl+C**. `docker compose down -v` also
deletes database/vector volumes; use it only for an intentional reset.

For more detail: [database](packages/database/README.md),
[component indexing](packages/component-library-indexer/README.md), and
[E2B templates](sandbox-templates/README.md). The running web app serves its
interactive API spec at `/api/openapi`.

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
`infra/mac-tunnel/` contains the Cloudflare Tunnel Terraform; `packages/assets/`
contains screenshots, diagrams, and demo recordings.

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
