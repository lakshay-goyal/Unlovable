# @repo/db

Shared Drizzle/Postgres package for the workspace.

Local development uses the `unlovable-v2-postgres` Docker container on
`localhost:5434`.

Useful commands:

- `bun run db:push` - push the current schema to the configured database.
- `bun run db:seed` - seed the test web counter.
- `bun run db:test` - verify the database connection and counter table.
