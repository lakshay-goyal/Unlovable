# Docker service environment files

Canonical environment definitions and examples live in
[`@repo/utils`](../../../packages/utils/README.md). See its
[service setup instructions](../../../packages/utils/src/env/examples/README.md)
and [complete variable reference](../../../packages/utils/.env.example).

Actual Docker credentials remain here as gitignored `.env.Backend`, `.env.Web`,
`.env.PlanOrchestrator`, `.env.PlanGeneration`, `.env.CodegenOrchestrator`, and
`.env.CodeGeneration` files. Docker Compose still reads those same paths.

From the repository root:

```sh
for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration; do
  cp "packages/utils/src/env/examples/.env.${service}.example" "apps/docker/env/.env.${service}"
done
```

Fill in the credentials and use matching stream-token secrets across the
backend, gateways, and workers. The service examples use Docker hostnames;
public client URLs must be reachable from the browser or device. Both gateways
require a PostgreSQL connection for maintenance.

Mobile runs outside Docker. Its templates also live in utils; copy
`.env.MobileApp.example` to `apps/mobile/.env` and `.env.MobileLocal.example` to
`apps/mobile/.env.local`. `.env.Mobile.example` is a reference for running
mobile alongside Docker.

After changing service settings, recreate the affected container so Compose
reloads its environment:

```sh
docker compose up -d --no-deps backend
```

Client public environment values are embedded at build time, so rebuild the
web/mobile bundle after changing them.
