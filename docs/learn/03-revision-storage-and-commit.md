# 03 — Revision storage and commit

Feature `001-architecture-revamp`, spec 03. This spec teaches
`@repo/project-revisions` to save a whole app as an immutable revision and to
load it back safely.

## 1. The problem

Before this spec, generated code was stored three or four times (the XML in a
database column, the parsed files as jsonb, and the same XML in S3) and none of
the copies could be trusted. The S3 key was fixed per generation, so a later
write replaced the earlier one. Repairs only reached the sandbox, so what was
stored was not what ran. There was no version history: no parent, no diff, no
HEAD. An app could never be edited step by step or reverted.

## 2. The picture

A project is a chain of revisions. Each one points at its parent, and the
project row points at the newest one (HEAD):

```
  rev_1  <──  rev_2  <──  rev_3
 (create)    (edit)      (repair)
                            ▲
                            │
                  project.head_revision_id
```

A revision is never changed after it is written. "Going back" means making a new
revision whose files equal an old one.

Where the objects live (`REVISION_S3_PREFIX`, default `projects`):

```
projects/<projectId>/revisions/<revisionId>/snapshot.xml.gz   whole app, gzipped XML
projects/<projectId>/revisions/<revisionId>/manifest.json     every file: sha256, bytes, language
projects/<projectId>/revisions/<revisionId>/patch.diff        unified diff against the parent
projects/<projectId>/threads/<threadId>/turns/<turnId>.xml    what the model said in a turn
```

The first revision of a project has no `patch.diff`.

## 3. The files, in reading order

- `packages/project-revisions/src/storage/blob-storage.ts` — the two-method
  interface (`putObjectIfAbsent`, `getObject`) and `BlobNotFoundError`.
- `storage/s3-blob-storage.ts` — S3: conditional, checksummed, encrypted writes.
- `storage/local-disk-blob-storage.ts` — the same on your disk for development.
- `storage/create-blob-storage.ts` — picks one from the configuration.
- `storage/in-memory-blob-storage.ts`,
  `storage/in-memory-revision-repository.ts` — test doubles with the same rules.
- `revision-keys.ts` — the key layout above.
- `revision-manifest.ts` — `calculateSha256Hex` and the manifest builder.
- `revision-file-paths.ts` — path clean-up and checks.
- `revision-commit-parts.ts` — builds the snapshot, manifest and row in memory.
- `revision-repository.ts` — the database transaction.
- `storage-backed-revision-store.ts` — `commitRevision` and the load methods.

## 4. One commit, step by step

`commitRevision(input)`:

1. **Clean the paths.** `.\src\a.ts` and `./src/a.ts` both become `src/a.ts`;
   duplicates keep the last copy; files are sorted. An empty path, an absolute
   path or one with a `..` segment is refused with
   `InvalidRevisionFilePathError`.
2. **Already done?** If a revision already exists for this `turnId`, return it
   with `wasAlreadyCommitted: true` and write nothing.
3. **Load the parent's files** (none for the first revision).
4. **Work out what changed** with the injected `createPatch`. An edit that
   changes nothing is refused with `EmptyRevisionError`.
5. **Build everything in memory:** a fresh `revisionId`, the manifest, the
   snapshot XML, its sha256 (of the uncompressed XML) and the gzipped bytes.
6. **Write the blobs:** snapshot, then manifest, then patch. Each write is "only
   if absent".
7. **One database transaction** inserts the `revision` row and moves HEAD.
8. **Return** the `CommittedRevision`.

### Why blobs first, database second

If the process dies after step 6, the objects sit under a fresh `revisionId`
that no row points to. These orphans are harmless; a lifecycle rule can delete
them later. The other order could leave a row pointing at a missing object, and
then every load of that revision would fail.

### Why a retried commit is safe

Two rules work together:

- **Write once.** S3 writes use `IfNoneMatch: '*'` (S3 answers 412 if the key
  exists); the local disk writes a temporary file and hard-links it to the final
  name (the link fails with `EEXIST` if the name exists). Nothing is
  overwritten.
- **One revision per turn.** `revision.turn_id` is unique. If a job is delivered
  twice, step 2 returns the first revision. If two workers race, both usually
  send the same parent, so the loser cannot rely on the HEAD check: by the time
  it gets the project lock the winner has already moved HEAD. The transaction
  therefore looks for a revision with this `turn_id` right after taking the lock
  and, if it finds one, returns it as already committed. A `23505` unique
  violation on `turn_id` is still caught as a safety net.

### What the transaction does

```sql
BEGIN;
SELECT head_revision_id FROM project WHERE id = $1 FOR UPDATE;  -- lock the row
SELECT * FROM revision WHERE turn_id = $3;  -- found: return it, skip the rest
-- HEAD check: head_revision_id must equal the parent, else RevisionConflictError
SELECT COALESCE(MAX(number), 0) + 1 FROM revision WHERE project_id = $1;
INSERT INTO revision (...) VALUES (...) RETURNING *;
UPDATE project SET head_revision_id = $2, updated_at = now() WHERE id = $1;
COMMIT;
```

`FOR UPDATE` locks the project row until the transaction ends. A second commit
for the same project waits at that line, so two commits can never pick the same
`number`. If HEAD is no longer the parent the caller started from (a revert
raced an edit), the store throws `RevisionConflictError` and HEAD stays put.
This is **optimistic concurrency**: do the work, then check nobody moved HEAD.

### Loading

`loadRevisionFiles` finds the row inside the given project (else
`RevisionNotFoundError`), reads and gunzips the snapshot and compares its sha256
with the row. A missing, non-gzip or altered snapshot raises
`RevisionIntegrityError` (with the original error as `cause`). Any other storage
failure, such as an S3 outage, is thrown unchanged so the caller can retry.

## 5. Try it locally

```
bun test packages/project-revisions
docker compose up -d postgres
bun run --cwd packages/database db:migrate
bun test packages/project-revisions/src/revision-repository.integration.test.ts
```

With `REVISION_STORAGE_DRIVER=local`, revisions land in `.data/revisions`:

```
ls .data/revisions/projects/<projectId>/revisions/
gunzip -c .data/revisions/projects/<projectId>/revisions/<revisionId>/snapshot.xml.gz | head
cat .data/revisions/projects/<projectId>/revisions/<revisionId>/manifest.json
```

The real S3 test writes objects, so it only runs when you opt in:
`RUN_S3_INTEGRATION_TESTS=1 S3_INTEGRATION_TEST_BUCKET=<bucket> bun test packages/project-revisions/src/storage/s3-blob-storage.integration.test.ts`.

## 6. Glossary

- **Immutable** — never changed after it is written.
- **HEAD** — the newest revision of a project; `project.head_revision_id`.
- **sha256** — a 64-character fingerprint of some bytes; any change gives a
  different fingerprint.
- **gzip** — a compression format; the snapshot is stored gzipped to save space.
- **Idempotent** — doing it twice has the same effect as doing it once.
- **Optimistic concurrency** — do the work without a long lock, then refuse the
  save if someone else changed the thing in the meantime.
- **Row lock (`FOR UPDATE`)** — makes other transactions wait before touching
  the same row until this transaction ends.
- **Orphan object** — a stored object no database row points to.
