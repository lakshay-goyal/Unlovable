# Codegen Orchestrator Service - WebSocket/Queue Router (Port 3004)
# Dependencies: @repo/service-integrations, @repo/durable-job-runtime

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

# Bundle entry + all deps into one file so the runtime image needs no
# node_modules (see backend-api.Dockerfile for the size rationale).
RUN bun build apps/code-generation-events-gateway/src/index.ts \
    --outdir apps/code-generation-events-gateway/dist --target bun --sourcemap

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.14-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

COPY --from=builder /app/apps/code-generation-events-gateway/dist ./apps/code-generation-events-gateway/dist

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3004/health || exit 1

CMD ["bun", "apps/code-generation-events-gateway/dist/index.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3004

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/code-generation-events-gateway", "dev"]
