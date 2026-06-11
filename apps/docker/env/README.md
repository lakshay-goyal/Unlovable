# Environment Configuration for Docker Services

This directory contains environment-specific configuration files for each Docker
service.

## File Structure

```
apps/docker/env/
├── .env.Backend                    # Backend service credentials (gitignored)
├── .env.Backend.example          # Backend template (safe to commit)
├── .env.Web                       # Web service credentials (gitignored)
├── .env.Web.example              # Web template (safe to commit)
├── .env.PlanOrchestrator          # Plan Orchestrator credentials (gitignored)
├── .env.PlanOrchestrator.example # Plan Orchestrator template (safe to commit)
├── .env.PlanGeneration            # Plan Generation credentials (gitignored)
├── .env.PlanGeneration.example   # Plan Generation template (safe to commit)
├── .env.CodegenOrchestrator       # Codegen Orchestrator credentials (gitignored)
├── .env.CodegenOrchestrator.example
├── .env.CodeGeneration            # Code Generation credentials (gitignored)
├── .env.CodeGeneration.example
├── .env.Mobile                    # Mobile reference (gitignored, not used by compose)
├── .env.Mobile.example           # Mobile template (mirrors apps/mobile/.env)
└── README.md                      # This file
```

## Setup Instructions

### 1. Create Actual Environment Files

The `.env.*` files contain real credentials and are **gitignored**. You need to
create them from the `.env.*.example` templates:

```bash
# From the project root
cd apps/docker/env

# Copy all example files to actual env files
for file in *.example; do cp "$file" "${file%.example}"; done

# Or individually:
cp .env.Backend.example .env.Backend
cp .env.Web.example .env.Web
cp .env.PlanOrchestrator.example .env.PlanOrchestrator
cp .env.PlanGeneration.example .env.PlanGeneration
cp .env.CodegenOrchestrator.example .env.CodegenOrchestrator
cp .env.CodeGeneration.example .env.CodeGeneration
```

### 2. Fill in Your Credentials

Edit each `.env.*` file and replace placeholder values with your actual
credentials:

| Service                 | Key Variables                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Backend**             | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PLAN_STREAM_TOKEN_SECRET`, `CODEGEN_STREAM_TOKEN_SECRET`, OAuth credentials |
| **Web**                 | `NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_AUTH_URL`, `BACKEND_INTERNAL_URL`                                              |
| **PlanOrchestrator**    | `PLAN_STREAM_TOKEN_SECRET` (must match backend)                                                                    |
| **PlanGeneration**      | `OPENROUTER_API_KEY`, `DATABASE_URL`                                                                               |
| **CodegenOrchestrator** | `CODEGEN_STREAM_TOKEN_SECRET` (must match backend)                                                                 |
| **CodeGeneration**      | `E2B_API_KEY`, `DATABASE_URL`                                                                                      |
| **Mobile**              | `EXPO_PUBLIC_AUTH_URL`, `MOBILE_START_BACKEND` (see `apps/mobile/.env`)                                            |

### 3. Never Commit Real Credentials

**IMPORTANT**: The `.gitignore` file is configured to:

- Ignore all `.env.*` files (real credentials)
- Allow `.env.*.example` files (templates)

```gitignore
# Docker service env files (contains secrets)
apps/docker/env/.env.*
!apps/docker/env/.env.*.example
```

### 4. Sharing Configurations with Your Team

When a new developer joins:

1. Share the `.env.*.example` files (already in git)
2. Share credentials securely (password manager, secure chat, etc.)
3. They create their own `.env.*` files from templates

## Service-Specific Environment Variables

### Backend (`.env.Backend`)

| Variable               | Description            | Example                                   |
| ---------------------- | ---------------------- | ----------------------------------------- |
| `DATABASE_URL`         | PostgreSQL connection  | `postgresql://user:pass@postgres:5432/db` |
| `BETTER_AUTH_SECRET`   | JWT signing secret     | Generate with `openssl rand -base64 32`   |
| `GOOGLE_CLIENT_ID`     | Google OAuth client ID | From Google Cloud Console                 |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret    | From Google Cloud Console                 |
| `GITHUB_CLIENT_ID`     | GitHub OAuth app ID    | From GitHub Developer Settings            |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth secret    | From GitHub Developer Settings            |
| `REDIS_URL`            | Redis connection       | `redis://redis:6379`                      |

### Web (`.env.Web`)

| Variable                      | Description         | Example                 |
| ----------------------------- | ------------------- | ----------------------- |
| `NEXT_PUBLIC_WEB_URL`         | Where web is hosted | `http://localhost:3001` |
| `NEXT_PUBLIC_AUTH_URL`        | Backend auth URL    | `http://localhost:3002` |
| `NEXT_PUBLIC_BETTER_AUTH_URL` | Same as auth URL    | `http://localhost:3002` |

### PlanGeneration (`.env.PlanGeneration`)

| Variable                 | Description           | Example                        |
| ------------------------ | --------------------- | ------------------------------ |
| `OPENROUTER_API_KEY`     | OpenRouter API key    | `sk-or-v1-...`                 |
| `OPENROUTER_QUERY_MODEL` | AI model for queries  | `google/gemini-2.5-flash-lite` |
| `DATABASE_URL`           | PostgreSQL connection | Same as backend                |
| `REDIS_URL`              | Redis connection      | `redis://redis:6379`           |

### Mobile (`.env.Mobile` / `apps/mobile/.env`)

The mobile app is not started by Docker Compose. Its canonical env file lives at
`apps/mobile/.env`. The copy in this directory is a reference for the Docker
workflow.

| Variable                   | Description                          | Docker value            |
| -------------------------- | ------------------------------------ | ----------------------- |
| `EXPO_PUBLIC_AUTH_URL`     | Backend URL in the Expo bundle       | `http://localhost:3002` |
| `EXPO_PUBLIC_BACKEND_PORT` | Fallback port for LAN auto-detect    | `3002`                  |
| `MOBILE_START_BACKEND`     | Start backend from mobile dev script | `0`                     |
| `MOBILE_USE_NGROK`         | Tunnel backend for device OAuth      | `0`                     |

### CodeGeneration (`.env.CodeGeneration`)

| Variable       | Description           | Example              |
| -------------- | --------------------- | -------------------- |
| `E2B_API_KEY`  | E2B sandbox API key   | `e2b_...`            |
| `DATABASE_URL` | PostgreSQL connection | Same as backend      |
| `REDIS_URL`    | Redis connection      | `redis://redis:6379` |

## Troubleshooting

### Missing Environment Variables

If a service fails to start, check its logs:

```bash
docker-compose logs <service-name>
```

Common issues:

- Missing required variables in the `.env.*` file
- Variables not properly formatted (quotes, spaces)
- Service URLs not matching Docker network names

### Docker Compose Not Loading Env Files

Ensure the `docker-compose.yml` references the correct env file path:

```yaml
env_file:
  - apps/docker/env/.env.Backend
```

### Updating Env Files

After modifying `.env.*` files, restart the affected service:

```bash
docker-compose restart backend
docker-compose up -d --no-deps --build backend
```

## Security Best Practices

1. **Rotate secrets regularly** - Especially API keys and OAuth credentials
2. **Use different credentials** for development vs production
3. **Never commit `.env.*` files** - The `.gitignore` should prevent this
4. **Use a password manager** to share credentials with your team
5. **Enable 2FA** on all accounts (Google, GitHub, OpenRouter, E2B)
