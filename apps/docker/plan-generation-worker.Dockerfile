# Plan Generation Service - AI Worker (No exposed port, Redis queue worker)
# Dependencies: @repo/service-integrations, @repo/database, @repo/durable-job-runtime
# Uses: LangChain/LangGraph, OpenRouter

# ==========================================
# Base Stage - Install dependencies
# ==========================================
FROM oven/bun:1.3.14-alpine AS base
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
RUN --mount=type=cache,id=unlovable-bun,target=/root/.bun/install/cache,sharing=locked bun install --frozen-lockfile

# ==========================================
# Build Stage - Bundle the application
# ==========================================
FROM base AS builder

# Bundle entry + all deps (incl. LangChain/LangGraph) into one file so the
# runtime image needs no node_modules (see backend-api.Dockerfile for rationale).
RUN bun build apps/plan-generation-worker/src/index.ts \
    --outdir apps/plan-generation-worker/dist --target bun --sourcemap

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.14-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

COPY --from=builder /app/apps/plan-generation-worker/dist ./apps/plan-generation-worker/dist

# Worker process: no external port, consumes jobs from Redis

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "bun" || exit 1

CMD ["bun", "apps/plan-generation-worker/dist/index.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/plan-generation-worker", "dev"]
