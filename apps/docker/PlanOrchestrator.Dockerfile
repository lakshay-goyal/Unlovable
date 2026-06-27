# Plan Orchestrator Service - WebSocket/Queue Router (Port 3003)
# Dependencies: @repo/config, @repo/pipeline-runtime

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

# Bundle entry + all deps into one file so the runtime image needs no
# node_modules (see Backend.Dockerfile for the size rationale).
RUN bun build apps/planOrchestrator/src/index.ts \
    --outdir apps/planOrchestrator/dist --target bun --sourcemap

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

COPY --from=builder /app/apps/planOrchestrator/dist ./apps/planOrchestrator/dist

EXPOSE 3003

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3003/health || exit 1

CMD ["bun", "apps/planOrchestrator/dist/index.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3003

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/planOrchestrator", "dev"]
