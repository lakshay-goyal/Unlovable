---
paths:
  - "packages/db/**/*.ts"
---

# Data rules

- Schema changes ship as a generated migration (`bun run db:generate`) with its snapshot; `db:push` is never used.
- Changes are additive; renames and drops are a separate later change once no code reads the old shape.
- Every foreign key states `onDelete`; every lookup the code runs has an index.
- New domains get `src/schema/<domain>.ts`, re-exported from `src/schema.ts`.
- Files in `drizzle/` are generated and never hand-edited.
