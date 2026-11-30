# Code Generation Service - AI Codegen Worker with E2B (Port 3005 for sandbox control)
# Dependencies: @repo/service-integrations, @repo/database, @repo/durable-job-runtime
# Uses: E2B Sandboxes, Redis queues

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

COPY sandbox-templates ./sandbox-templates

# Bundle entry + all deps (incl. the E2B SDK) into one file so the runtime
# image needs no node_modules (see backend-api.Dockerfile for rationale).
RUN bun build apps/code-generation-worker/src/index.ts \
    --outdir apps/code-generation-worker/dist --target bun --sourcemap

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.14-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

COPY --from=builder /app/apps/code-generation-worker/dist ./apps/code-generation-worker/dist

# E2B sandbox templates are data files read from disk at runtime (not imported),
# so they are not part of the bundle and must be shipped alongside it.
COPY sandbox-templates ./sandbox-templates

# Control port for sandbox communication
EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "bun" || exit 1

CMD ["bun", "apps/code-generation-worker/dist/index.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3005

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/code-generation-worker", "dev"]
