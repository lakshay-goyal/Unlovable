# Service environment templates

These templates are the canonical examples. Actual credentials stay at their
existing locations.

From the repository root:

```sh
for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration; do
  cp "packages/utils/src/env/examples/.env.${service}.example" "apps/docker/env/.env.${service}"
done
cp packages/utils/src/env/examples/.env.MobileApp.example apps/mobile/.env
cp packages/utils/src/env/examples/.env.MobileLocal.example apps/mobile/.env.local
```

For local ingestion, copy the needed values from `.env.Indexer.example` into the
root `.env`. The complete variable reference, including SDK, CI and test
settings, is [../../../.env.example](../../../.env.example).

`DATABASE_URL` is required by the backend, both workers, and both event
gateways. All services sharing a stream token must use the same secret.
Production requires private token secrets of at least 32 characters; the
per-service boot checks are in `../secret-contracts.ts`. `OPENROUTER_API_KEY` is
required for plan/code generation and indexing; `E2B_API_KEY` is required for
sandbox operations. OAuth provider credentials are optional pairs. AWS
credentials use the SDK credential chain (environment, profile, or runtime
role); they are needed only when using S3. A missing S3 bucket selects local
revision storage unless `REVISION_STORAGE_DRIVER=s3`.

The main service templates use Docker hostnames. For services started on your
host, use `localhost:5434` for PostgreSQL, `localhost:6379` for Redis, and the
host ports for service URLs. Public URLs must be reachable from the browser or
device. `NEXT_PUBLIC_*` and `EXPO_PUBLIC_*` values are bundled at build time.
Restart/rebuild the relevant client after changing them. Mobile keeps direct
static env reads at its app boundary and passes them to utils so Expo can inline
them.

Optional commented settings leave runtime defaults in effect. Do not uncomment
blank URL or numeric settings unless you supply a value. `PORT` is per process:
backend defaults to 3002; the web launcher uses 3001.
