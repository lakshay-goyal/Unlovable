# Codegen Orchestrator Service - WebSocket/Queue Router (Port 3004)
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
# Build Stage - Build the application
# ==========================================
FROM base AS builder

# Build shared packages first, then the codegen orchestrator
RUN bun run build --filter=@repo/config --filter=@repo/pipeline-runtime
RUN bun run build --filter=codegen-orchestrator

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy all workspace packages: bun links workspace deps as symlinks into
# node_modules, so every package referenced by the app must exist on disk.
COPY packages ./packages

# Copy built app and the fully-resolved node_modules from the builder
# (a partial workspace can't be reinstalled against the frozen lockfile).
COPY --from=builder /app/apps/codegenOrchestrator ./apps/codegenOrchestrator
COPY --from=builder /app/node_modules ./node_modules

RUN touch .env

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3004/health || exit 1

CMD ["bun", "run", "--cwd", "apps/codegenOrchestrator", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3004

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/codegenOrchestrator", "dev"]
