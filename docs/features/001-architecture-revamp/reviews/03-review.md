# Review 03 — Revision storage and commit

Base 347f6ea · files 21 (1 modified, 20 untracked) · tier deep

Checks run: `bun test packages/project-revisions` pass (63 pass, 2 skip: TP06
opt-in S3, TP18 waits on spec 02 codec);
`bunx turbo run check-types --filter=@repo/project-revisions` pass;
`bash .claude/scripts/repo-checks.sh <wt> 347f6ea` printed `OK`. Integration
test TP17 was not re-run here (Postgres not started by the reviewer). The
package has no lint script.

## Findings

- **F1 · blocker · correctness · confirmed (lead: `runCommitTransaction` throws
  on HEAD mismatch before any turn lookup; loser of a same-turn race gets
  `RevisionConflictError`)**
  `packages/project-revisions/src/revision-repository.ts:98-106` (with
  `storage/in-memory-revision-repository.ts:53-58`,
  `revision-repository.integration.test.ts:212-227`) — intent: R8/E3, when two
  workers commit the same turn at once, the loser returns the winner's revision
  with `wasAlreadyCommitted: true`. · failure: both workers send the same
  `parentRevisionId` (the HEAD both of them read, say `rev_1`). Worker A locks
  the project row, inserts, moves HEAD to `rev_2` and commits. Worker B was
  waiting on `FOR UPDATE`. When it gets the lock it reads
  `head_revision_id = rev_2`, which is not `rev_1`, so it throws
  `RevisionConflictError` at line 105 before it reaches the insert. The `23505`
  branch at lines 85-90 never runs in this case. The redelivered or duplicated
  job fails with "The project changed…" instead of returning the revision. Two
  things hide this: the in-memory fake checks the turn **before** HEAD (lines
  53-54), which is the opposite order from Postgres, and the TP17 R8 integration
  test sends `parentRevisionId: first.revision.id` (the current HEAD) for the
  duplicate, so the HEAD check passes and the race is never exercised.
  `docs/learn/03-revision-storage-and-commit.md:93-95` repeats the wrong claim.
  · fix: in `runCommitTransaction`, after the `FOR UPDATE` select and before the
  HEAD check, run `select … from revision where turn_id = $turnId` inside the
  transaction. If a row is found, return
  `{ status: 'turn_already_committed', revision }`. The lock serializes
  same-project commits, so this check is reliable. Keep the `23505` catch as the
  safety net. Make the in-memory fake follow the same order (it already does).
  Add an integration test that runs `Promise.all` on two
  `insertRevisionAndMoveProjectHead` calls with the same `turnId` and the same
  stale-free parent, and asserts one `inserted` and one `turn_already_committed`
  with the same id. Fix the learning note to match. → fixed in
  packages/project-revisions/src/revision-repository.ts:105-113 (turn lookup
  inside the transaction after `FOR UPDATE`, before the HEAD check; `23505`
  catch kept as a safety net). In-memory fake already checks the turn first; a
  comment now says so (storage/in-memory-revision-repository.ts:78).
  docs/learn/03-revision-storage-and-commit.md updated (race paragraph,
  transaction SQL). (test:
  packages/project-revisions/src/revision-repository.review.integration.test.ts::two
  concurrent commits of one turn (first revision) … and ::… (edit on an existing
  HEAD) …; red before the fix with
  `RevisionConflictError: The project changed…`, green after against local
  Postgres.) No unit test: the order bug is in the drizzle transaction, and the
  in-memory fake already had the right order, so only a fake of the ORM query
  chain could show it, which tests.md rules out.

- **F2 · major · confirmed (lead: R9 maps only checksum/gunzip failure to
  integrity; bare `catch` at storage-backed-revision-store.ts:297-303 also
  swallows transport errors · errors)**
  `packages/project-revisions/src/storage-backed-revision-store.ts:297-303` —
  intent: a missing, non-gzip or altered snapshot raises
  `RevisionIntegrityError` (R9, Q3 default). · failure: the bare `catch {}` also
  catches every non-integrity failure from `blobStorage.getObject`: an S3 500, a
  network timeout, `AccessDenied`, or local `EACCES`. A short S3 outage during
  `loadRevisionFiles` is then reported as "the stored snapshot does not match
  its checksum", and `revisions.load.integrity_failed` is logged at error level.
  The original error is dropped (no `cause`). Callers that treat integrity
  failure as permanent will not retry. This hits `commitRevision` too, because
  step 3 loads the parent through this path: during an outage an edit fails with
  `RevisionIntegrityError` instead of a retryable error. · fix: turn only
  `BlobNotFoundError` and gunzip/decode failures into `RevisionIntegrityError`
  (wrap the `Bun.gunzipSync` call on its own), and rethrow every other
  `getObject` error unchanged. Pass `{ cause }` when wrapping. Add a test where
  `getObject` throws a generic `Error('S3 unavailable')` and assert that error
  comes through as is. → fixed in
  packages/project-revisions/src/storage-backed-revision-store.ts:301-337 (only
  `BlobNotFoundError` and gunzip failures become `RevisionIntegrityError`, with
  the original error in `cause`; checksum mismatch unchanged; every other
  `getObject` error is rethrown as is) (test:
  packages/project-revisions/src/storage-backed-revision-store.review.test.ts::an
  S3 outage while loading a snapshot surfaces the storage error unchanged, ::an
  S3 outage while loading the parent fails the edit with the storage error, not
  integrity, ::a missing snapshot raises RevisionIntegrityError that keeps the
  not-found cause, ::non-gzip snapshot bytes raise RevisionIntegrityError that
  keeps the decode cause; all four red before the fix). `cause` is set after
  construction because `RevisionIntegrityError` (revision-types.ts, spec 00)
  takes only a message.

- **F3 · major · confirmed (lead: fake reuses caller `values.id`, so TP11
  `revisionId` assertion is vacuous; fake is untracked production helper, not
  frozen · tests)**
  `packages/project-revisions/src/storage/in-memory-revision-repository.ts:47-51`
  (used by `storage-backed-revision-store.test.ts:324-335`) — intent: TP11 shows
  that when another writer committed the turn first, the store returns **that
  writer's** revision. · failure: `simulateConcurrentCommitOnNextInsert` stores
  the "other writer's" revision from the caller's own `values`, so it has the
  same `id`, the same keys and the same sha256. A store that wrongly returned
  its own prepared `values.id` would pass, because
  `committed.revisionId === storedRevision.id` holds either way. The simulation
  also never moves HEAD, which a real winner would. · fix: let the simulation
  take, or create, a distinct winner revision with a different `id` and keys
  whose blobs (manifest) exist, and move HEAD to it. Assert that
  `committed.revisionId` equals the winner's id and that the returned
  `snapshotKey` is the winner's. → fixed in
  packages/project-revisions/src/storage/in-memory-revision-repository.ts:31-77
  (the simulated winner gets its own id, `<id>-concurrent-winner` by default or
  the id and keys passed to `simulateConcurrentCommitOnNextInsert(winner)`, and
  HEAD moves to it), so frozen TP11 now fails if the store returns its own
  prepared id (test:
  packages/project-revisions/src/storage-backed-revision-store.review.test.ts::the
  store returns the winner revision id and keys and HEAD points at the winner,
  ::without an explicit winner the simulated writer still uses its own revision
  id and moves HEAD; both red before the fix).

- **F4 · minor · correctness**
  `packages/project-revisions/src/revision-file-paths.ts:9-25` — intent: one
  spelling per path (R1), no path that leaves the app folder. · failure:
  `src/./a.ts`, `src//a.ts` and `src/a.ts/` all pass validation and are stored
  as separate files next to `src/a.ts`. The same app then ends up with duplicate
  entries, and the manifest diff reports phantom changes. `.` as a whole path is
  also accepted. · fix: drop empty and `.` segments when normalizing
  (`split('/').filter(s => s !== '' && s !== '.')`, but check for a leading `/`
  first), and reject a path that ends up empty. Add the cases to TP26. → fixed
  in packages/project-revisions/src/revision-file-paths.ts:8-20 (empty and `.`
  segments are dropped after the leading-`/` check; a path that ends up empty,
  such as `.`, is rejected) (test:
  packages/project-revisions/src/storage-backed-revision-store.review.test.ts::empty
  and dot segments collapse onto the plain path, keeping the last content, ::a
  path that is only dots and slashes is rejected; red before the fix). Added as
  a new test file because TP26 sits in a frozen file.

- **F5 · minor · security**
  `packages/project-revisions/src/storage-backed-revision-store.ts:105-106` —
  intent: R2 returns the revision already made for this turn. · failure:
  `findRevisionByTurnId` is not scoped to `input.projectId`. A caller that
  passes a `turnId` from project A with `projectId` B gets back project A's
  revision (keys, sha256), and that reaches spec 06/07/11 callers as a result
  for project B. · fix: if `existing.projectId !== input.projectId`, throw (for
  example `RevisionConflictError` or a typed mismatch error) instead of
  describing the revision. Add a test. → fixed in
  packages/project-revisions/src/storage-backed-revision-store.ts:252-266
  (`describeAlreadyCommittedRevision` throws `RevisionConflictError` when the
  turn's revision belongs to another project; this covers step 2 and the step 7
  already-committed path) (test:
  packages/project-revisions/src/storage-backed-revision-store.review.test.ts::replaying
  a turn under a different project id is refused; red before the fix). No new
  error class was added, because revision-types.ts belongs to spec 00.

- **F6 · minor · errors**
  `packages/project-revisions/src/revision-repository.ts:49-52` — intent: the
  contract treats only `23505` on constraint `revision_turn_id_unique` as "turn
  already committed". · failure: any unique violation (for example
  `revision_project_number_idx` or a primary-key clash) goes through
  `findRevisionByTurnId`. When that returns null, the raw driver error is
  rethrown to the store's callers. · fix: also match
  `constraint === 'revision_turn_id_unique'` (on the error or on `error.cause`),
  and let other unique violations surface as a named error. → not fixed: after
  the F1 fix, the same-turn race in one project is settled inside the
  transaction, so the `23505` branch only runs when two projects race on one
  turn id. In that case a constraint-name match and the current code behave the
  same (lookup, otherwise rethrow), so no test can tell them apart. A named
  error for other unique violations would also need a new class in spec 00's
  revision-types.ts. Left as is; it can be picked up together with spec 00
  types.

- **F7 · minor · tests**
  `packages/project-revisions/src/storage/s3-blob-storage.test.ts:44-53` —
  intent: TP19 checks that the put sends the conditional, checksummed and
  encrypted headers. · failure: the test asserts the input recorded by a fake
  client, which `.claude/rules/tests.md` forbids ("Never assert that a mock was
  called"). The spec requires this assertion, so the rule and the spec conflict.
  · fix: per CLAUDE.md, amend `tests.md` in this PR to allow asserting the
  outgoing request at an external SDK seam, or record the exception in
  `decisions.md`. → not fixed (as instructed): this is a rule question, so the
  code and the frozen TP19 test stay as they are. Someone needs to decide
  whether to amend `.claude/rules/tests.md` to allow asserting the outgoing
  request at an external SDK seam, or to record the exception in
  `docs/features/001-architecture-revamp/decisions.md`.

## Checked and fine

- Spec coverage: R1-R14 are all built. Every TP row has a test (TP06 is opt-in
  and TP18 is skipped until spec 02's codec lands, as the manifest records).
  Nothing out of scope (turn row updates, backfill, lifecycle rules) was built.
- Layers: package-only change. Blob storage, keys, manifest, repository and
  store each do their own job. `logGenerationPipelineEvent` and the spec 00
  config and error types are reused. There is no storage abstraction beyond the
  two-method interface.
- Data: no schema or migration changes. The transaction follows the contract
  order with `FOR UPDATE`. Lookups use the existing `turn_id` unique index and
  `(id, project_id)`. There are no queries in loops.
- Blast radius: `createRevisionStoreFromEnvironment` keeps its signature and has
  no importers outside the package yet. `index.ts` exports are unchanged. Types
  check.
- Repo checks: `repo-checks.sh` printed `OK`.

## Result

Findings: blocker 1 (F1 confirmed, fixed) · major 2 (F2 confirmed, fixed; F3
confirmed, fixed) · minor 4 (F4 fixed, F5 fixed, F6 open: only reachable on a
cross-project turn-id collision after F1, would need a new spec 00 error class;
F7 open: TP19 asserts on fake S3 input as the spec requires, but
`.claude/rules/tests.md` forbids that; amend the rule or record an exception in
`decisions.md`).

Fixer tests: `revision-repository.review.integration.test.ts` (2, concurrent
same-turn commits, red before fix with `RevisionConflictError`),
`storage-backed-revision-store.review.test.ts` (9, F2–F5). Lead re-read the F1
transaction and F2 snapshot read hunks.

Verify (worktree 03, after fixes):

- guard `frozen` → OK (8 frozen test files unchanged)
- `repo-checks.sh . 347f6ea` → OK
- `bun test packages/project-revisions` → pass (74 pass, 2 skip: TP06 S3 opt-in,
  TP18 waits on spec 02 codec); Postgres integration tests ran against local
  Postgres
- `bunx turbo run lint --filter='!mobile'` → pass (revisions and Bun services
  have no lint script, so not covered)
- `bun run format:check` → fail (repo-wide, already failing; in
  packages/project-revisions only 3 frozen/pre-existing test files:
  declared-dependencies.test.ts, create-blob-storage.test.ts,
  testing/in-memory-revision-store.test.ts)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (first error
  `codeGeneration dependencies > TP20 … timed out`, also fails at base 347f6ea;
  210 pass, 2 skip, 1 fail)
- `bunx turbo run build --filter='!mobile'` → pass
- mobile checks → not run (no mobile change)

Ready: yes
