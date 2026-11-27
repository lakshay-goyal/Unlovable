# Decisions — 001-architecture-revamp

Append-only. Format: decision — why — source.

BASE: main

## Architecture decisions

- **D1 Contract-first foundation spec (00), then a parallel wave.** Spec 00
  writes every shared shape (DB tables, migration, types, queue names, job/event
  schemas, interfaces, stubs, in-memory fakes, env config, route registration,
  package skeletons, new dependencies). Each parallel spec then only fills files
  it owns. — Parallel worktrees conflict on shared files (`bun.lock`,
  `schema/*.ts`, `server.ts`, `config.ts`, `packages/types/src/index.ts`,
  migration journal). — P9.
- **D2 File ownership is exclusive in wave 1.** A file appears in the Changes
  list of at most one wave-1 spec. A spec may import a module owned by another
  spec only through the signature spec 00 fixed; it never edits that module.
  Owners must not change or remove an export listed in spec 00 Contracts. —
  Prevents merge conflicts and broken imports. — P9.
- **D3 Stubs say who implements them.** Every function spec 00 creates but does
  not implement throws `NotImplementedYetError('<function name>', '<spec NN>')`
  (request paths) or logs `<loop>.not_implemented_yet` and returns (background
  loops), so the app still boots after 00 alone. New HTTP routes answer `501`
  until their spec lands. — Keeps `main` runnable after every merge. — P12.
- **D4 Project → Thread → Turn → Revision is the new data model**, as proposed
  in the architecture doc. `code_generation` stays as a legacy view for the
  existing web playground and links to its project with two nullable columns. —
  Additive change, existing clients keep working. — P4, P5,
  `docs/architecture-revamp.html` § Data model.
- **D5 A revision snapshot is the full app** (starter files merged with
  generated files), stored once in S3 (or local disk in development) as
  `snapshot.xml.gz` + `manifest.json` + `patch.diff`. Postgres stores only keys,
  sha256, sizes and counts. — The sandbox becomes a disposable copy of HEAD;
  repairs and edits can touch any file; the code viewer equals the running
  preview. — P5, P7.
- **D6 Own small Redis Streams queue instead of BullMQ.** `XADD` / `XREADGROUP`
  / `XACK` / `XAUTOCLAIM` behind one class `RedisStreamJobQueue`, ~200 lines, no
  new dependency, readable by a beginner. Events also use Redis Streams
  (`XADD` + `XRANGE`) so the same idea is learned once. — P6, P13.
- **D7 Reconcile instead of an outbox table.** Revision commit writes S3 first
  (write-once keys), then one DB transaction (revision row + HEAD move + turn
  result). If the process dies before the preview job is enqueued, the next
  heartbeat or page open sees `preview.revisionId != project.headRevisionId` and
  enqueues `preview.ensure`. — Same safety as the outbox pattern with one fewer
  table and loop. — P6, P13.
- **D8 Preview Manager lives inside the codeGeneration app as its own feature
  folder and its own consumer loop** (`features/preview/`), not a new deployable
  service. Roles are switchable by env (`CODEGENERATION_ROLES`). — Fixes
  restore-starves-behind-generation (separate queue + concurrency) without new
  Dockerfile/terraform. — P6, P12.
- **D9 Presence is a DB timestamp, E2B auto-pause does the rest.** Heartbeats
  write `preview_session.last_heartbeat_at` (cheap, no E2B call on the request
  path). A keep-alive loop extends the E2B timeout only for sessions with a
  recent heartbeat. Sandboxes are created with `lifecycle.onTimeout = 'pause'`,
  so when the user leaves they pause instead of dying, and `Sandbox.connect`
  resumes them. Paused for 24 h → killed. — P3.
- **D10 LLM edit format is SEARCH/REPLACE; storage format is a server-computed
  unified diff** (`diff` npm package). Apply order: exact → whitespace-tolerant
  → fuzzy (≥ 0.9) → one self-correct retry → full rewrite of that one file. —
  Architecture doc § Diff-based updates. — P4.
- **D11 Preview path drops the production build.** Install only when the
  `package.json` hash changes, start the dev server, probe it. — Doc § Cold
  install; the dev server is what serves the preview. — P6.
- **D12 Orchestrators keep their WebSocket servers** (mobile uses them) but stop
  routing jobs; the backend enqueues straight into durable streams.
  Orchestrators gain maintenance loops (stale-job reaper, dead-letter monitor,
  legacy-list drain). Workers dual-write events (stream + pub/sub) so the
  WebSocket fan-out keeps working unchanged. — P6, P11.
- **D13 Seams for MCP / tools / skills / web crawling, not the agent flow.**
  Edit context is built from `ContextSourceProvider`s; only the built-in
  repository-files provider ships now. `llm_call` ledger and
  `project.design_system_key` exist for later. — P8.
- **D14 Each spec ships a learning note** `docs/learn/NN-<topic>.md` written for
  a beginner. Only spec 00 and spec 99 edit `.claude/CLAUDE.md` and READMEs. —
  P13; avoids doc merge conflicts.
- **D15 Beginner-friendly code rules live in `coding-style.md`** and every spec
  repeats the rules that matter for it. — P13.
- **D16 Revert is synchronous in the backend** (copy snapshot → new revision
  with source `revert`, move HEAD, enqueue preview). No LLM involved, so no
  worker hop. — P4, P5.
- **D17 One active turn per project** (partial unique index). A second request
  while one runs gets `409`. — Two concurrent HEAD moves would race. — P6.
- **D18 New tables use `pgEnum` for status columns and text UUID ids**, matching
  existing `text('id')` style. Existing text status columns stay as they are
  (additive rule). — `.claude/rules/data.md`.

## Open questions (default stands unless the user answers)

- OPEN: Drizzle snapshots stop at `0003` (`packages/db/drizzle/meta/` has no
  0004–0007 snapshot), so the next `db:generate` re-emits `code_generation` and
  two `prompt_plan` columns. — default: spec 00 runs `db:generate` once, keeps
  drizzle's output but guards the catch-up statements with `IF NOT EXISTS` in
  that one migration file, and amends `.claude/rules/data.md` with this single
  sanctioned exception. — source: P9, `packages/db/drizzle/meta/_journal.json`.
- OPEN: `secure: true` on E2B sandboxes may change preview URL access. —
  default: `E2B_SECURE` env flag, default `true`; spec 08 verifies the preview
  URL loads; if it does not, set `false` and log a warning (today's behaviour).
  — source: P7, `sandbox-preview-runner.ts:117`.
- OPEN: Ship the optional web wiring spec (17)? — default: yes, kept small (two
  hooks + two call-site swaps); skip it if you want zero frontend change. —
  source: P11.
- OPEN: Retire orchestrator WebSocket servers? — default: no, keep them (mobile
  depends on them); revisit after mobile moves to SSE. — source: P11, doc §
  Phase 4.
- OPEN: Thread memory — LLM-written rolling summary or last-N turns? — default:
  last 6 turns (user message + assistant summary), no extra LLM call. — source:
  P5, P13.
