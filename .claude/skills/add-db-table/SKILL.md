---
name: add-db-table
description:
  'Add or change a Postgres table with drizzle: schema module, generated
  migration plus snapshot, repository queries, types. Use for /add-db-table
  <table — columns and purpose> or when a feature needs new persisted data or
  columns.'
argument-hint: '<table name — columns, keys, purpose>'
---

# add-db-table

**You are the data engineer. The schema change ships as a reviewed, generated
migration that is safe on a live database; nothing is pushed straight to a DB.**

1. **Design.** Columns with types, nullability and defaults; primary key;
   foreign keys with `onDelete` chosen on purpose; an index for each lookup the
   feature runs; `createdAt`/`updatedAt` like `promptPlan`. Changes to existing
   tables are additive (new nullable or defaulted columns); a rename or drop is
   its own later change.
2. **Schema.** New domain → `packages/database/src/schema/<domain>.ts`
   re-exported from `src/schema.ts`; a column on an existing table → edit where
   the table lives (`schema/auth.ts`). Export the inferred
   `$inferSelect`/`$inferInsert` types.
3. **Generate** in `packages/database`: `bun run db:generate`. Done when a new
   `drizzle/NNNN_*.sql` and its `drizzle/meta/NNNN_snapshot.json` +
   `_journal.json` entry exist. Read the SQL: no unexpected drops or rewrites
   (snapshots 0004-0007 are missing, so drizzle may re-diff old changes; if the
   SQL contains anything beyond your change, stop and report it).
4. **Apply locally only**: `docker compose up -d postgres` then
   `bun run db:migrate` in `packages/database`. Never `db:push` (it forces). If
   the DB is not running, say the migration was not applied.
5. **Repository.** Queries in the consumer's repository file (backend
   `repositories/<feature>.repository.ts`, worker `repository.ts`), scoped by
   owner (`userId`) where rows are user-owned, one query per list (no queries in
   loops).
6. **Verify**: `bunx turbo run check-types --filter=@repo/database` plus each
   app importing the table; repository tests with `bun test` against the local
   DB skip when it is unreachable.

Reply with the migration file name, the SQL summary, whether it was applied, and
verify results. Generated SQL and meta files are not edited by hand.
