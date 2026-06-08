# Plan Generation Service - AI Worker (No exposed port, Redis queue worker)
# Dependencies: @repo/config, @repo/db, @repo/pipeline-runtime
# Uses: LangChain/LangGraph, OpenRouter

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
RUN bun run build --filter=@repo/config --filter=@repo/db --filter=@repo/pipeline-runtime

# Build the plan generation worker
RUN bun run build --filter=plangeneration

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
COPY apps/planGeneration ./apps/planGeneration

# Copy .env file placeholder (will be overridden by docker-compose)
RUN touch .env

# Install only production dependencies
RUN bun install --frozen-lockfile --production

# Note: This is a worker process, no external port exposed
# It connects to Redis to process jobs from the queue

# Health check via Redis or simple process check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "bun.*planGeneration" || exit 1

# Start the worker
CMD ["bun", "run", "--cwd", "apps/planGeneration", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/planGeneration", "dev"]