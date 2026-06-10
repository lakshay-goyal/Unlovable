# Docs Service - Next.js Documentation Site (Port 3000)
# Dependencies: @repo/ui-web

# ==========================================
# Base Stage - Install dependencies
# ==========================================
FROM oven/bun:1.3.0-alpine AS base
WORKDIR /app

# curl for healthchecks, libc6-compat for Next.js native deps on musl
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

# Build shared packages first, then the docs app
RUN bun run build --filter=@repo/ui-web
RUN bun run build --filter=docs

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

# Copy root files
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./

# Copy workspace packages needed at runtime
COPY packages ./packages

# Copy built docs app
COPY --from=builder /app/apps/docs/.next ./apps/docs/.next
COPY --from=builder /app/apps/docs/public ./apps/docs/public
COPY apps/docs ./apps/docs

# Install only production dependencies
RUN touch .env && bun install --production

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:3000/api/health || exit 1

CMD ["bun", "run", "--cwd", "apps/docs", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3000

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/docs", "dev"]
