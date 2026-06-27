# Backend Service - Express API Server (Port 3002)
# Dependencies: @repo/auth, @repo/config, @repo/types, @repo/db

# ==========================================
# Base Stage - Install dependencies
# ==========================================
FROM oven/bun:1.3.0-alpine AS base
WORKDIR /app

# curl for healthchecks, libc6-compat for native modules on musl
RUN apk add --no-cache curl libc6-compat

# Copy root configuration files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy all workspace packages and apps
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts

# Install dependencies
RUN bun install --frozen-lockfile

# ==========================================
# Build Stage - Bundle the application
# ==========================================
FROM base AS builder

# Bundle the entry point and every dependency (workspace + npm) into a single
# file. Unlike `--packages external`, this inlines node_modules into the bundle
# so the runtime image needs no node_modules at all — the production image drops
# from ~2.6 GB (the whole hoisted monorepo, incl. web + mobile deps) to ~170 MB.
RUN bun build apps/backend/src/index.ts \
    --outdir apps/backend/dist --target bun --sourcemap

# Bundle the DB migration scripts too. Deploys run a one-off migration in the
# backend container (see core-init.sh.tpl). Drizzle's migrate() reads the SQL
# files from ./drizzle at runtime, so the bundle is shipped alongside that
# folder (drizzle-orm/pg are inlined into these bundles).
RUN bun build packages/db/src/baseline-migrations.ts packages/db/src/run-migrate.ts \
    --outdir packages/db/dist --target bun

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

# Only the self-contained bundle is needed at runtime. Env is injected by the
# container platform (compose env_file / ECS task env / Lambda), not a file.
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist

# Migration runner: the bundled scripts + the Drizzle SQL folder (with its
# meta/_journal.json) they apply at runtime. Tiny (~MB); keeps the one-off
# `docker compose run backend ... db:migrate` deploy step working.
COPY --from=builder /app/packages/db/dist ./packages/db/dist
COPY packages/db/drizzle ./packages/db/drizzle

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3002/health || exit 1

CMD ["bun", "apps/backend/dist/index.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3002

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/backend", "dev"]
