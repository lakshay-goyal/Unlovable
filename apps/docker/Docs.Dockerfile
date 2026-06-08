# Docs Service - Next.js Documentation Site (Port 3000)
# Dependencies: @repo/ui-web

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
RUN bun run build --filter=@repo/ui-web

# Build the docs app
RUN bun run build --filter=docs

# ==========================================
# Production Stage - Runtime image
# ==========================================
FROM oven/bun:1.3.0 AS production
WORKDIR /app

# Copy built application
COPY --from=builder /app/apps/docs/.next ./apps/docs/.next
COPY --from=builder /app/apps/docs/package.json ./apps/docs/
COPY --from=builder /app/apps/docs/public ./apps/docs/public

# Copy root files needed for runtime
COPY package.json bun.lock bunfig.toml turbo.json .npmrc ./
COPY packages ./packages
COPY apps/docs ./apps/docs

# Reinstall only production dependencies
RUN bun install --frozen-lockfile --production

# Expose the port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/api/health || exit 1

# Start the application
CMD ["bun", "run", "--cwd", "apps/docs", "start"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

EXPOSE 3000

# Development command with hot reload
CMD ["bun", "run", "--cwd", "apps/docs", "dev"]