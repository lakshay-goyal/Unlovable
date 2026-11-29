# Docker Setup for Unlovable Application

## Source workspace names

Deployment service and environment names retain their existing spellings. The
source workspace and Dockerfile describe the process they run:

| Compose service        | Source workspace                      | Dockerfile                                  | Environment file           |
| ---------------------- | ------------------------------------- | ------------------------------------------- | -------------------------- |
| `backend`              | `apps/backend`                        | `backend-api.Dockerfile`                    | `.env.Backend`             |
| `plan-orchestrator`    | `apps/plan-events-gateway`            | `plan-events-gateway.Dockerfile`            | `.env.PlanOrchestrator`    |
| `codegen-orchestrator` | `apps/code-generation-events-gateway` | `code-generation-events-gateway.Dockerfile` | `.env.CodegenOrchestrator` |
| `plan-generation`      | `apps/plan-generation-worker`         | `plan-generation-worker.Dockerfile`         | `.env.PlanGeneration`      |
| `codegeneration`       | `apps/code-generation-worker`         | `code-generation-worker.Dockerfile`         | `.env.CodeGeneration`      |
| `web`                  | `apps/web`                            | `web-application.Dockerfile`                | `.env.Web`                 |

Dockerfiles are in this directory; environment files and templates are in
`env/`. The gateways relay events and run maintenance. Workers claim durable
jobs directly from Redis.

This directory contains Docker configurations for the backend, web, workers, and
infrastructure services in the Unlovable monorepo.

The mobile app is **not** containerized. Configure `apps/mobile/.env` for the
Docker workflow (`MOBILE_START_BACKEND=0`,
`EXPO_PUBLIC_AUTH_URL=http://localhost:3002`), then run it locally with:

```bash
cp packages/utils/src/env/examples/.env.MobileApp.example apps/mobile/.env
bun run dev:mobile
```

See `packages/utils/src/env/examples/.env.Mobile.example` for a Docker-side
reference copy of the same values.

## Services Overview

| Service                | Dockerfile                                | Port | Description                      |
| ---------------------- | ----------------------------------------- | ---- | -------------------------------- |
| `postgres`             | (official image)                          | 5434 | PostgreSQL database              |
| `redis`                | (official image)                          | 6379 | Redis for queues and caching     |
| `web`                  | web-application.Dockerfile                | 3001 | Next.js frontend application     |
| `backend`              | backend-api.Dockerfile                    | 3002 | Express API server with auth     |
| `plan-orchestrator`    | plan-events-gateway.Dockerfile            | 3003 | WebSocket/Queue router for plans |
| `plan-generation`      | plan-generation-worker.Dockerfile         | -    | AI worker for plan generation    |
| `codegen-orchestrator` | code-generation-events-gateway.Dockerfile | 3004 | WebSocket/Queue router for code  |
| `codegeneration`       | code-generation-worker.Dockerfile         | 3005 | AI worker with E2B sandboxes     |

## Quick Start

### Prerequisites

1. Docker and Docker Compose installed
2. Environment files set up in `apps/docker/env/` (see
   [Environment Setup](#environment-setup))

### Environment Setup

Each service has its own environment file in `apps/docker/env/`:

```bash
# From the repository root, create env files from the shared templates
for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration; do
  cp "packages/utils/src/env/examples/.env.${service}.example" "apps/docker/env/.env.${service}"
done

# Edit each .env.* file with your actual credentials
# DO NOT commit the .env.* files - they contain secrets!
```

See [env/README.md](./env/README.md) for detailed environment configuration.

### Build and Start All Services

```bash
# From the project root
cd ../..

# Build and start all services in detached mode
docker compose up -d --build

# Or start specific services
docker compose up -d --build web backend redis postgres

# View logs from all services
docker compose logs -f

# View logs from a specific service
docker compose logs -f web
```

### Development Mode

All Dockerfiles include a `development` target that enables:

- Hot reload for code changes
- Volume mounting for live editing
- Debug-friendly settings

To switch to production mode, change the `target` in docker-compose.yml from
`development` to `production`.

### Stopping Services

```bash
# Stop all services
docker compose down

# Stop and remove volumes (clears Redis and Postgres data)
docker compose down -v

# Stop specific services
docker compose stop web backend
```

## Service Dependencies

```
postgres
redis
  ├── plan-orchestrator
  │     └── plan-generation (worker)
  ├── codegen-orchestrator
  │     └── codegeneration (worker)
  └── backend
        └── web
```

## Individual Service Usage

You can build and run individual services if needed:

```bash
# Build a specific service
docker build -f apps/docker/backend-api.Dockerfile --target development -t unlovable-backend .

# Run a specific service with custom env
docker run -p 3002:3002 --env-file .env unlovable-backend
```

## Troubleshooting

### Port Conflicts

If you see "port already in use" errors, make sure no local services are running
on these ports:

- 3001 (web)
- 3002 (backend)
- 3003 (plan-orchestrator)
- 3004 (codegen-orchestrator)
- 3005 (codegeneration)
- 5434 (postgres)
- 6379 (redis)

### Environment Variables

Each service has its own environment file in `apps/docker/env/`:

| Service              | Env File                   | Key Variables                                           |
| -------------------- | -------------------------- | ------------------------------------------------------- |
| Backend              | `.env.Backend`             | `DATABASE_URL`, `BETTER_AUTH_SECRET`, OAuth credentials |
| Web                  | `.env.Web`                 | `NEXT_PUBLIC_*` URLs, `BACKEND_INTERNAL_URL`            |
| Plan Orchestrator    | `.env.PlanOrchestrator`    | `PLAN_STREAM_TOKEN_SECRET`                              |
| Plan Generation      | `.env.PlanGeneration`      | `OPENROUTER_API_KEY`, `DATABASE_URL`                    |
| Codegen Orchestrator | `.env.CodegenOrchestrator` | `CODEGEN_STREAM_TOKEN_SECRET`                           |
| Code Generation      | `.env.CodeGeneration`      | `E2B_API_KEY`, `DATABASE_URL`                           |

Required credentials from external services:

- **OpenRouter**: `OPENROUTER_API_KEY` (get from
  [openrouter.ai](https://openrouter.ai))
- **E2B**: `E2B_API_KEY` (get from [e2b.dev](https://e2b.dev))
- **Google OAuth**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Google Cloud
  Console)
- **GitHub OAuth**: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (GitHub Developer
  Settings)
- **PostgreSQL**: `DATABASE_URL` connection string

### Streaming / WebSocket Issues

If plan or codegen logs show `orchestrator.event.no_clients`:

- Ensure the backend returns browser-facing websocket URLs
  (`ws://localhost:3003` and `ws://localhost:3004`)
- Ensure the web app uses `BACKEND_INTERNAL_URL=http://backend:3002` for
  server-side API calls
- Reload the plan page after submitting a prompt so the client reconnects with a
  fresh stream token

### Health Checks

All services include health checks. Check status with:

```bash
docker compose ps
```

## Architecture Notes

### Multi-Stage Builds

Each Dockerfile uses multi-stage builds:

1. **Base stage**: Install all dependencies
2. **Builder stage**: Build shared packages and the app
3. **Production stage**: Optimized runtime image
4. **Development stage**: Development with hot reload

### Monorepo Considerations

Since this is a Bun/Turbo monorepo:

- The entire project is copied during build
- Shared packages (`@repo/*`) are built before apps
- Turborepo pipeline ensures correct build order

### Network

All services communicate through a custom Docker bridge network
(`unlovable-network`). Services can reach each other by their service names:

- Backend: `http://backend:3002`
- Redis: `redis://redis:6379`
- Plan Orchestrator: `http://plan-orchestrator:3003`

Browser-facing URLs should still use `localhost` ports for API and websocket
access from your machine.
