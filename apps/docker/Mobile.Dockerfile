# Mobile Service - Expo/React Native Web (Port 8081 for Metro bundler)
# Dependencies: @repo/config, @repo/product-formatters, @repo/state-management, @repo/ui-mobile
# Note: This runs the Expo development server for web mode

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
RUN bun run build --filter=@repo/ui-mobile --filter=@repo/state-management --filter=@repo/product-formatters

# Build the mobile web export
RUN bun run build --filter=mobile

# ==========================================
# Production Stage - Runtime image (Serve static files)
# ==========================================
FROM nginx:alpine AS production
WORKDIR /usr/share/nginx/html

# Copy built web export from mobile
COPY --from=builder /app/apps/mobile/dist ./

# Copy custom nginx config for SPA routing
RUN echo 'server { \
    listen 8081; \
    location / { \
        root /usr/share/nginx/html; \
        index index.html; \
        try_files $uri $uri/ /index.html; \
    } \
}' > /etc/nginx/conf.d/default.conf

# Expose the port
EXPOSE 8081

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8081 || exit 1

# Start nginx
CMD ["nginx", "-g", "daemon off;"]

# ==========================================
# Development Stage - For local development
# ==========================================
FROM base AS development
WORKDIR /app

# Install expo-cli globally
RUN bun add -g @expo/cli

EXPOSE 8081
EXPOSE 19000
EXPOSE 19001
EXPOSE 19002

# Set environment variables for development
ENV NODE_ENV=development
ENV EXPO_DEVTOOLS_LISTEN_ADDRESS=0.0.0.0
ENV REACT_NATIVE_PACKAGER_HOSTNAME=0.0.0.0

# Development command - runs Expo in web mode
CMD ["bun", "run", "--cwd", "apps/mobile", "dev:client"]