# Backend Service - Express API Server (Port 3002)
# Dependencies: @repo/auth, @repo/config, @repo/types, @repo/db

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
RUN bun run build --filter=@repo/auth --filter=@repo/db --filter=@repo/config --filter=@repo/types

# Build the backend app
RUN bun run build --filter=backend

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0 AS production
WORKDIR /app

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy only necessary packages
COPY packages/auth ./packages/auth
COPY packages/config ./packages/config
COPY packages/types ./packages/types
COPY packages/db ./packages/db
COPY packages/typescript-config ./packages/typescript-config

# Copy built backend
COPY apps/backend ./apps/backend

# Copy .env file placeholder (will be overridden by docker-compose)
RUN touch .env

# Install only production dependencies
RUN bun install --frozen-lockfile --production

# Expose the port
EXPOSE 3002

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3002/health || exit 1

# Start the application (uses dist/index.js from build)
CMD ["bun", "run", "--cwd", "apps/backend", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3002

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/backend", "dev"]