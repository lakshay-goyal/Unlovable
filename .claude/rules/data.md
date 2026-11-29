---
paths:
  - 'packages/database/**/*.ts'
---

# Data rules

- Schema changes ship as a generated migration (`bun run db:generate`) with its
  snapshot; `db:push` is never used.
- Changes are additive; renames and drops are a separate later change once no
  code reads the old shape.
- Every foreign key states `onDelete`; every lookup the code runs has an index.
- New domains get `src/schema/<domain>.ts`, re-exported from `src/schema.ts`.
- Files in `drizzle/` are generated and never hand-edited.
- Exceptions (feature 001, spec 00): `0008_snapshot_catchup.sql` was made
  idempotent by hand to repair missing snapshots, and `meta/0003_snapshot.json`
  got a fresh `id` and `prevId` = 0002's id because a duplicated id blocked
  drizzle-kit; no other generated file is edited.
