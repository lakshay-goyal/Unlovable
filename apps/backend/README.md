# Backend

Express API service for backend-owned authentication, persistence, and product
endpoints.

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
      routes/
    health/               health check feature
      controllers/
      routes/
    plans/                prompt plan persistence feature
      controllers/
      routes/
      services/
      types/
      validators/
  utils/                  shared backend helpers
  index.ts                process entry
  server.ts               Express app composition
```

## Routes

- `GET /health`
- `GET|POST /api/auth/*`
- `POST /api/plans`
- `GET /api/plans/latest`
- `GET /api/plans/:id`

The web and mobile apps should call this service through the clients in
`@repo/auth` and `@repo/api-client`; they should not import `@repo/db` directly.
