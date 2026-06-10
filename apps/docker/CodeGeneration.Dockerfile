# Code Generation Service - AI Codegen Worker with E2B (Port 3005 for sandbox control)
# Dependencies: @repo/config, @repo/db, @repo/pipeline-runtime
# Uses: E2B Sandboxes, Redis queues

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
COPY unlovable ./unlovable

# Install dependencies
RUN bun install --frozen-lockfile

# ==========================================
# Build Stage - Build the application
# ==========================================
FROM base AS builder

# Build shared packages first, then the code generation worker
RUN bun run build --filter=@repo/config --filter=@repo/db --filter=@repo/pipeline-runtime
RUN bun run build --filter=codegeneration

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy only necessary packages
COPY packages/config ./packages/config
COPY packages/db ./packages/db
COPY packages/pipeline-runtime ./packages/pipeline-runtime
COPY packages/typescript-config ./packages/typescript-config

# Copy built app and E2B templates
COPY --from=builder /app/apps/codeGeneration ./apps/codeGeneration
COPY unlovable ./unlovable

# Install only production dependencies
RUN touch .env && bun install --production

# Control port for sandbox communication
EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD pgrep -f "bun" || exit 1

CMD ["bun", "run", "--cwd", "apps/codeGeneration", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3005

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/codeGeneration", "dev"]
