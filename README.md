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
2. **Plan generation** — the Backend enqueues a job on Redis; the Plan
   Orchestrator routes it to Plan Generation workers, which call an LLM
   (OpenRouter) to produce a structured plan.
3. **Live plan streaming** — the client opens a WebSocket to the Plan
   Orchestrator (`:3003`) and receives progress events in real time.
4. **Plan approval** — once the user approves, the Backend triggers the
   code-generation pipeline through the same queue → orchestrator → worker
   pattern.
5. **Code generation** — the Code Generation worker parses Bolt XML, assembles
   files, uploads artifacts to S3, and spins up an E2B sandbox for a live
   preview (Vite or Next.js).
6. **Live codegen streaming** — the client connects to the Codegen Orchestrator
   (`:3004`) for XML chunks, queue status, and sandbox heartbeat updates.

```text
┌─────────────┐     ┌─────────────┐
│  Web :3001  │     │ Mobile Expo │
└──────┬──────┘     └──────┬──────┘
       │                   │
       └─────────┬─────────┘
                 ▼
         ┌───────────────┐
         │ Backend :3002 │  Auth · Plans · Code generations
         └───────┬───────┘
                 │
    ┌────────────┼────────────┐
    ▼            ▼            ▼
 Postgres    Redis         S3 (artifacts)
 :5434       :6379
    │            │
    │    ┌───────┴───────┐
    │    ▼               ▼
    │ Plan Orchestrator  Codegen Orchestrator
    │    :3003               :3004
    │    │ WS /ws/plans      │ WS /ws/codegen
    │    ▼                   ▼
    │ Plan Generation        Code Generation :3005
    │ (AI worker)            (AI worker + E2B sandbox)
    └────────────────────────┘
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
cp apps/mobile/.env.example apps/mobile/.env
cp apps/docker/env/.env.Backend.example apps/docker/env/.env.Backend
# … repeat for other services — see apps/docker/env/README.md

# Full stack: ngrok + backend + workers + web + mobile
bun run dev

# Without ngrok (backend + workers + web + mobile)
bun run dev:local

# Mobile only (backend must already be running)
bun run dev:mobile
```

| Service                       | Port |
| ----------------------------- | ---- |
| Web (Next.js)                 | 3001 |
| Backend API                   | 3002 |
| Plan Orchestrator             | 3003 |
| Codegen Orchestrator          | 3004 |
| Code Generation (E2B control) | 3005 |
| PostgreSQL                    | 5434 |
| Redis                         | 6379 |

Open [http://localhost:3001](http://localhost:3001) for the web app.

### Docker Compose

```bash
# Create env files from templates (see apps/docker/env/README.md)
cd apps/docker/env && for f in *.example; do cp "$f" "${f%.example}"; done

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

See [`unlovable/README.md`](unlovable/README.md) for template details.

## Monorepo Layout

### Apps

| App                                                    | Description                                              |
| ------------------------------------------------------ | -------------------------------------------------------- |
| [`apps/web`](apps/web)                                 | Next.js 16 frontend — landing, auth, plan/code workflows |
| [`apps/mobile`](apps/mobile)                           | Expo SDK 56 mobile client                                |
| [`apps/backend`](apps/backend)                         | Express 5 API — auth, plans, code generations            |
| [`apps/planOrchestrator`](apps/planOrchestrator)       | Plan pipeline WebSocket + Redis queue router             |
| [`apps/planGeneration`](apps/planGeneration)           | Plan AI worker (LangChain + OpenRouter)                  |
| [`apps/codegenOrchestrator`](apps/codegenOrchestrator) | Codegen pipeline WebSocket + Redis queue router          |
| [`apps/codeGeneration`](apps/codeGeneration)           | Codegen AI worker + E2B sandbox control                  |
| [`apps/docker`](apps/docker)                           | Dockerfiles and env templates                            |

### Packages

| Package                                                                           | Description                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------------- |
| [`packages/auth`](packages/auth)                                                  | Better Auth server + web/Expo clients           |
| [`packages/db`](packages/db)                                                      | Drizzle ORM schema and migrations               |
| [`packages/config`](packages/config)                                              | Queues, env constants, tech stack config        |
| [`packages/pipeline-runtime`](packages/pipeline-runtime)                          | Queue router, WebSocket registry                |
| [`packages/api-client`](packages/api-client)                                      | Typed Axios API client                          |
| [`packages/state-management`](packages/state-management)                          | Zustand stores                                  |
| [`packages/ui-web`](packages/ui-web) / [`packages/ui-mobile`](packages/ui-mobile) | Shared UI component libraries                   |
| [`packages/assets`](packages/assets)                                              | Architecture diagrams, screenshots, demo videos |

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
