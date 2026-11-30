# Database

`@repo/database` — PostgreSQL connection, Drizzle schemas, and migration tooling
for users, plans, projects, revisions, and previews.

## Where to start

| Path                     | Responsibility                                                                 |
| ------------------------ | ------------------------------------------------------------------------------ |
| `src/client.ts`          | Creates and reuses the PostgreSQL connection pool and Drizzle database.        |
| `src/schema.ts`          | Exports the table definitions used by repositories.                            |
| `src/schema/auth.ts`     | Authentication tables and legacy plan/generation tables.                       |
| `src/schema/projects.ts` | Project, thread, turn, revision, preview, and model-call tables.               |
| `drizzle/`               | Recorded SQL migrations and schema snapshots; filenames are migration history. |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Shared Drizzle/Postgres package for the workspace.

Local development uses the `unlovable-v2-postgres` Docker container on
`localhost:5434`.

Useful commands:

- `bun run db:push` - push the current schema to the configured database.
- `bun run db:test` - verify the database connection.
