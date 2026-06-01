# Backend

Express API service for backend-owned authentication endpoints.

## Commands

```bash
bun run dev
bun run build
bun run start
bun run check-types
```

The service runs on `PORT` or `3002` by default.

## Structure

```text
src/
  config/                 environment parsing
  http/                   request/response helpers
  modules/
    auth/                 Better Auth Express bridge
    health/               health check routes
  index.ts                process entry
  server.ts               Express app composition
```

## Routes

- `GET /health`
- `GET|POST /api/auth/*`

The web and mobile apps should call this service through the clients in
`@repo/auth`; they should not import `@repo/db` directly.
