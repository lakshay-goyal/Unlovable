# Plan Orchestrator Service - WebSocket/Queue Router (Port 3003)
# Dependencies: @repo/config, @repo/pipeline-runtime

# ==========================================
# Base Stage - Install dependencies
# ==========================================
FROM oven/bun:1.3.0 AS base
WORKDIR /app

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

# Build shared packages first
RUN bun run build --filter=@repo/config --filter=@repo/pipeline-runtime

# Build the plan orchestrator
RUN bun run build --filter=plan-orchestrator

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0 AS production
WORKDIR /app

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy only necessary packages
COPY packages/config ./packages/config
COPY packages/pipeline-runtime ./packages/pipeline-runtime
COPY packages/typescript-config ./packages/typescript-config

# Copy built app
COPY apps/planOrchestrator ./apps/planOrchestrator

# Copy .env file placeholder (will be overridden by docker-compose)
RUN touch .env

# Install only production dependencies
RUN bun install --frozen-lockfile --production

# Expose the port (WebSocket server)
EXPOSE 3003

# Health check (WebSocket health endpoint)
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3003/health || exit 1

# Start the application
CMD ["bun", "run", "--cwd", "apps/planOrchestrator", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3003

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/planOrchestrator", "dev"]