# Web Frontend Service - Next.js (Port 3001)
# Dependencies: @repo/auth, @repo/config, @repo/types, @repo/ui-web,
#               @repo/state-management, @repo/product-formatters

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

# Public URLs are inlined into the client bundle at build time,
# so CI passes them as build args for cloud deploys.
ARG NEXT_PUBLIC_WEB_URL
ARG NEXT_PUBLIC_AUTH_URL
ARG NEXT_PUBLIC_BETTER_AUTH_URL
ENV NEXT_PUBLIC_WEB_URL=$NEXT_PUBLIC_WEB_URL \
    NEXT_PUBLIC_AUTH_URL=$NEXT_PUBLIC_AUTH_URL \
    NEXT_PUBLIC_BETTER_AUTH_URL=$NEXT_PUBLIC_BETTER_AUTH_URL

# Build shared packages first, then the web app
RUN bun run build --filter=@repo/ui-web
RUN bun run build --filter=web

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

# Copy built web app
COPY apps/web ./apps/web
COPY --from=builder /app/apps/web/.next ./apps/web/.next
COPY --from=builder /app/apps/web/public ./apps/web/public

# Starter codebases rendered in the playground before code generation streams.
# The playground SSR (readStarterFilesForTechStack) reads these from
# `process.cwd()/../../unlovable/starters`; cwd is /app/apps/web, so they must
# live at /app/unlovable/starters. Without this the prod image has no starters
# and the playground shows nothing until codegen finishes (dev works only
# because the path resolves inside the monorepo).
COPY unlovable/starters ./unlovable/starters

# Reuse the fully-resolved node_modules from the builder (a partial
# workspace can't be reinstalled against the frozen lockfile).
COPY --from=builder /app/node_modules ./node_modules

RUN touch .env

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:3001/api/health || exit 1

CMD ["bun", "run", "--cwd", "apps/web", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3001

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/web", "dev"]
