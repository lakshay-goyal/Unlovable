# Web Frontend Service - Next.js (Port 3001)
# Dependencies: @repo/auth, @repo/service-integrations, @repo/shared-types, @repo/ui-web,
#               @repo/client-state, @repo/generation-display-formatters

# ==========================================
# Base Stage - Install dependencies
# ==========================================
FROM oven/bun:1.3.14-alpine AS base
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
RUN --mount=type=cache,id=unlovable-bun,target=/root/.bun/install/cache,sharing=locked bun install --frozen-lockfile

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

# Build shared packages first, then the web app. `next build` emits a
# standalone server (see next.config.ts: output: 'standalone').
RUN bun run build --filter=@repo/ui-web
RUN bun run build --filter=web

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.14-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl libc6-compat

# Next.js standalone output: a minimal server.js plus only the node_modules it
# actually traced. Static assets and /public are emitted separately and must be
# placed next to the server. outputFileTracingRoot=<repo root> makes the
# standalone tree mirror the monorepo layout (apps/web/server.js, node_modules
# hoisted at the root).
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public

# Starter codebases rendered in the playground before code generation streams.
# The playground SSR (readStarterFilesForTechStack) reads these from
# `process.cwd()/../../sandbox-templates/starters`; the server runs with cwd
# /app/apps/web, so they must live at /app/sandbox-templates/starters.
COPY sandbox-templates/starters ./sandbox-templates/starters

# Run the standalone server from the app dir so the starters path above resolves.
WORKDIR /app/apps/web

EXPOSE 3001
ENV PORT=3001 \
    HOSTNAME=0.0.0.0

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:3001/api/health || exit 1

ARG UNLOVABLE_RELEASE_SHA
ENV UNLOVABLE_RELEASE_SHA=$UNLOVABLE_RELEASE_SHA

CMD ["bun", "server.js"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3001

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/web", "dev"]
