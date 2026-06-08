# Code Generation Service - AI Codegen Worker with E2B (Port 3005 for sandbox control)
# Dependencies: @repo/config, @repo/db, @repo/pipeline-runtime
# Uses: E2B Sandboxes, Redis queues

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
COPY unlovable ./unlovable

# Install dependencies
RUN bun install --frozen-lockfile

# ==========================================
# Build Stage - Build the application
# ==========================================
FROM base AS builder

# Build shared packages first
RUN bun run build --filter=@repo/config --filter=@repo/db --filter=@repo/pipeline-runtime

# Build the code generation worker
RUN bun run build --filter=codegeneration

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0 AS production
WORKDIR /app

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy only necessary packages
COPY packages/config ./packages/config
COPY packages/db ./packages/db
COPY packages/pipeline-runtime ./packages/pipeline-runtime
COPY packages/typescript-config ./packages/typescript-config

# Copy built app
COPY apps/codeGeneration ./apps/codeGeneration
COPY unlovable ./unlovable

# Copy .env file placeholder (will be overridden by docker-compose)
RUN touch .env

# Install only production dependencies
RUN bun install --frozen-lockfile --production

# Expose the control port for sandbox communication
EXPOSE 3005

# Note: Also connects to Redis for job processing and E2B API for sandboxes

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "bun.*codeGeneration" || exit 1

# Start the worker
CMD ["bun", "run", "--cwd", "apps/codeGeneration", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3005

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/codeGeneration", "dev"]