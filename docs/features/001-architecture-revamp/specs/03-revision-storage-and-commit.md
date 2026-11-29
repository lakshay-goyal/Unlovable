# Spec 03 — Revision storage and commit

Feature: 001-architecture-revamp · Task: T03 · Tier: deep · P: P4,P5,P6 ·
Depends: T00

## Problem

Generated code is stored three or four times and none of the copies is
trustworthy. `markCompleted` writes the full XML into
`code_generation.artifact_xml`, the parsed files into `files` and `actions`
(jsonb), and the same XML to S3
(`apps/code-generation-worker/src/features/code-generation/repository.ts:38-71`).
The S3 key is fixed per generation,
`codegen/{userId}/{codeGenerationId}/artifact.xml`
(`packages/service-integrations/src/storage/s3-artifact-storage.ts:27-31`), so
any later write overwrites history, and there is no checksum, compression or
encryption (`:33-48`). Repairs only reach the sandbox
(`sandbox-preview-runner.ts:607`), so what is stored is not what runs. There is
no notion of a version: no parent, no diff, no HEAD, so an app can never be
edited or reverted.

When this task is done, `@repo/project-revisions` can commit an immutable
revision of a whole app: files are validated, a manifest and a canonical unified
diff against the parent are built, a `unlovable/snapshot@2` XML document is
gzipped and written once to S3 (or to local disk in development) together with
the manifest and the patch, and then one database transaction inserts the
`revision` row and moves `project.head_revision_id` — refusing if HEAD moved in
the meantime and returning the earlier result when the same turn commits twice.
Revisions can be loaded back with an integrity check.

## Requirements

- **R1** (P5) When `commitRevision` is called, the revision store shall
  normalize every file path (backslashes to `/`, strip leading `./`), drop
  duplicate paths keeping the last, sort files by path, and reject an empty,
  absolute or `..`-containing path with `InvalidRevisionFilePathError`.
- **R2** (P6) When a revision already exists for the input `turnId`, the
  revision store shall write nothing and return that revision with
  `wasAlreadyCommitted: true`.
- **R3** (P4) When the input has a `parentRevisionId`, the revision store shall
  load the parent's files, compute the unified patch and changed paths with the
  injected `createPatch`, and store the patch; when it has no parent, every file
  is a changed path and no patch is stored.
- **R4** (P4) If a revision with a parent would change no file, then the
  revision store shall throw `EmptyRevisionError` and write nothing.
- **R5** (P5) The revision store shall write the snapshot (gzipped
  `unlovable/snapshot@2` XML), the manifest JSON and the patch to blob storage
  under the keys of Contracts before touching the database, and never overwrite
  an existing object.
- **R6** (P6) When the database step runs, the revision store shall, in one
  transaction, lock the project row, check that `head_revision_id` equals
  `parentRevisionId`, insert the revision with the next per-project `number`,
  and set `project.head_revision_id` and `updated_at`.
- **R7** (P6) If HEAD no longer equals `parentRevisionId` (or the project row is
  missing), then the revision store shall roll back and throw
  `RevisionConflictError`.
- **R8** (P6) If the revision insert fails with a unique violation on `turn_id`
  (a concurrent commit of the same turn won), then the revision store shall
  return the existing revision with `wasAlreadyCommitted: true`.
- **R9** (P5) When `loadRevisionFiles` is called, the revision store shall find
  the revision inside the given project (else `RevisionNotFoundError`), read and
  gunzip its snapshot, check its sha256 against the row (else
  `RevisionIntegrityError`), and return its files.
- **R10** (P5) When `loadRevisionManifest` or `loadRevisionPatch` is called, the
  revision store shall return the parsed manifest, or the patch text (`null`
  when the revision has no patch).
- **R11** (P5) When `saveTurnTranscriptXml` is called, the revision store shall
  write the XML once under the turn key and return the key, also when the object
  already exists.
- **R12** (P6) The S3 blob storage shall write with `IfNoneMatch: '*'`,
  `ChecksumAlgorithm: 'SHA256'` and `ServerSideEncryption: 'AES256'`, and treat
  HTTP 412 as "already exists".
- **R13** (P6) The local-disk blob storage shall write to a temporary file and
  hard-link it to the final path so a reader never sees a half-written object,
  and treat an existing final path as "already exists".
- **R14** (P5) When `createRevisionStoreFromEnvironment` is called, the package
  shall build the blob storage for the configured driver (`s3` or `local`) and a
  Postgres revision repository and return a working store.

## Decisions

- Blob storage first, database second, no outbox — `decisions.md` D7. If the
  process dies after the uploads, the objects are orphans under a fresh
  `revisionId` nobody points to; they are harmless and a later lifecycle rule
  can delete them. The database never points to a missing object.
- The snapshot is the whole app (starter + generated) — D5. Its `sha256` is of
  the uncompressed XML, so it does not depend on gzip settings.
- Cross-spec functions are injected: `snapshotCodec` (default
  `serializeRevisionSnapshotXml` / `parseRevisionSnapshotXml` from spec 02),
  `createPatch` (default `createUnifiedPatchBetweenFileSets` from spec 04),
  `getLanguage` (default `getLanguageFromFilePath` from spec 02). Tests use
  simple fakes — workflow "Wave-1 rules".
- The store does not touch the `turn` row. Callers (specs 06, 07, 11) mark the
  turn completed with `resultRevisionId`; the commit stays one job.
- The revision `number` is `MAX(number) + 1` read inside the transaction while
  the project row is locked (`FOR UPDATE`), so two commits for one project
  cannot pick the same number; `revision_project_number_idx` is the safety net.
- No in-process cache of loaded files — simpler, and snapshots are small.
- Error classes set `this.name` to their class name so callers in other packages
  can recognise them even before `index.ts` re-exports them (see Open
  questions).

## Contracts

Shared types (`RevisionStore`, `CommitRevisionInput`, `CommittedRevision`,
`RevisionFile`, `RevisionManifest`, `RevisionConflictError`) — spec 00 § G.
Configuration — `readRevisionStorageConfiguration()` from spec 00 § G.

```ts
// storage/blob-storage.ts
export interface BlobStorage {
  putObjectIfAbsent(input: { key: string; body: Uint8Array; contentType: string }): Promise<'created' | 'already_exists'>;
  getObject(key: string): Promise<Uint8Array>;   // throws BlobNotFoundError
}
export class BlobNotFoundError extends Error {}

// storage/s3-blob-storage.ts
export class S3BlobStorage implements BlobStorage {
  constructor(options: { bucket: string; region: string; s3Client?: S3Client });
}
// storage/local-disk-blob-storage.ts
export class LocalDiskBlobStorage implements BlobStorage {
  constructor(options: { rootDirectory: string });
}
// storage/in-memory-blob-storage.ts (tests)
export class InMemoryBlobStorage implements BlobStorage { objects: Map<string, Uint8Array>; failNextPutWith(error: Error): void }
// storage/create-blob-storage.ts
export function createBlobStorageFromConfiguration(configuration: RevisionStorageConfiguration): BlobStorage;

// revision-keys.ts
export function buildRevisionSnapshotKey(input: { prefix: string; projectId: string; revisionId: string }): string;  // `${prefix}/${projectId}/revisions/${revisionId}/snapshot.xml.gz`
export function buildRevisionManifestKey(...): string;   // …/manifest.json
export function buildRevisionPatchKey(...): string;      // …/patch.diff
export function buildTurnTranscriptKey(input: { prefix: string; projectId: string; threadId: string; turnId: string }): string; // `${prefix}/${projectId}/threads/${threadId}/turns/${turnId}.xml`

// revision-manifest.ts
export function calculateSha256Hex(text: string): string;
export function buildRevisionManifest(input: { projectId: string; revisionId: string; files: RevisionFile[]; getLanguage(path: string): string }): RevisionManifest;

// revision-repository.ts
export type RevisionRecord = typeof revision.$inferSelect;
export type NewRevisionValues = {
  id: string; projectId: string; parentRevisionId: string | null; turnId: string; source: RevisionSource;
  snapshotKey: string; manifestKey: string; patchKey: string | null; sha256: string; bytes: number; fileCount: number;
};
export interface RevisionRepository {
  findRevisionByTurnId(turnId: string): Promise<RevisionRecord | null>;
  findRevisionInProject(input: { projectId: string; revisionId: string }): Promise<RevisionRecord | null>;
  insertRevisionAndMoveProjectHead(values: NewRevisionValues): Promise<{ status: 'inserted'; revision: RevisionRecord } | { status: 'turn_already_committed'; revision: RevisionRecord }>; // throws RevisionConflictError
}
export class PostgresRevisionRepository implements RevisionRepository { constructor(database = db) }

// storage-backed-revision-store.ts
export type RevisionSnapshotCodec = {
  serialize(input: SnapshotXmlInput): string;
  parse(xml: string): ParsedRevisionSnapshot;
};
export type StorageBackedRevisionStoreDependencies = {
  blobStorage: BlobStorage; revisionRepository: RevisionRepository; keyPrefix: string;
  snapshotCodec?: RevisionSnapshotCodec;
  createPatch?: (input: { baseFiles: RevisionFile[]; nextFiles: RevisionFile[] }) => { patchText: string; changedPaths: string[] };
  getLanguage?: (path: string) => string;
  clock?: Clock;
};
export class StorageBackedRevisionStore implements RevisionStore { constructor(dependencies: StorageBackedRevisionStoreDependencies) }
// Error classes are defined by spec 00 in revision-types.ts (exported from @repo/project-revisions); this spec throws them with these messages:
// InvalidRevisionFilePathError: 'The file path "<path>" is not allowed in a revision.'
// EmptyRevisionError: 'This change does not modify any file, so no new revision was created.'
// RevisionNotFoundError: 'Revision <id> was not found in project <projectId>.'
// RevisionIntegrityError: 'Revision <id> failed its integrity check: the stored snapshot does not match its checksum.'
export function createRevisionStoreFromEnvironment(): RevisionStore;
```

Database transaction (drizzle, inside `insertRevisionAndMoveProjectHead`):

```sql
BEGIN;
SELECT head_revision_id FROM project WHERE id = $projectId FOR UPDATE;      -- no row or mismatch → RevisionConflictError
SELECT COALESCE(MAX(number), 0) + 1 AS next_number FROM revision WHERE project_id = $projectId;
INSERT INTO revision (id, project_id, number, parent_revision_id, turn_id, source, snapshot_key, manifest_key,
                      patch_key, sha256, bytes, file_count) VALUES (…) RETURNING *;
UPDATE project SET head_revision_id = $revisionId, updated_at = now() WHERE id = $projectId;
COMMIT;
```

Postgres error code `23505` on constraint `revision_turn_id_unique` → leave the
transaction, `findRevisionByTurnId` → `turn_already_committed`. A missing
project row and a head mismatch use the message
`'The project changed while this revision was being saved. Please try again.'`
(`RevisionConflictError` from spec 00).

Content types: snapshot `application/gzip`, manifest `application/json`, patch
`text/x-diff; charset=utf-8`, transcript `application/xml; charset=utf-8`.

Log stages: `revisions.commit.started`, `.commit.already_committed`,
`.commit.blobs_written`, `.commit.completed` (`projectId`, `revisionId`,
`revisionNumber`, `fileCount`, `changedFiles`, `bytes`), `.commit.conflict`,
`.load.integrity_failed`.

## Changes

1. `packages/project-revisions/src/storage/blob-storage.ts` (new) — interface
   and `BlobNotFoundError`.
2. `packages/project-revisions/src/storage/in-memory-blob-storage.ts` (new) —
   `Map` based, copies bytes on put/get, `failNextPutWith`.
3. `packages/project-revisions/src/storage/s3-blob-storage.ts` (new) —
   `S3BlobStorage`. `putObjectIfAbsent`:
   `PutObjectCommand({ Bucket, Key, Body, ContentType, IfNoneMatch: '*', ChecksumAlgorithm: 'SHA256', ServerSideEncryption: 'AES256' })`;
   catch an error with `$metadata.httpStatusCode === 412` (or name
   `PreconditionFailed`) → `'already_exists'`; any other error rethrown.
   `getObject`: `GetObjectCommand`; `NoSuchKey` / 404 → `BlobNotFoundError`;
   body via `transformToByteArray()`. Modelled on
   `packages/service-integrations/src/storage/s3-artifact-storage.ts:13-69`.
4. `packages/project-revisions/src/storage/local-disk-blob-storage.ts` (new) —
   `putObjectIfAbsent`: Step 1 `finalPath = path.join(rootDirectory, key)`,
   refuse keys containing `..`; Step 2 `mkdir(dirname, { recursive: true })`;
   Step 3 write the body to `${finalPath}.${randomUUID()}.tmp`; Step 4
   `link(temporaryPath, finalPath)` — `EEXIST` → `'already_exists'`; Step 5
   always `unlink` the temporary file (in `finally`). `getObject`: `readFile`;
   `ENOENT` → `BlobNotFoundError`.
5. `packages/project-revisions/src/storage/create-blob-storage.ts` (new) —
   `driver === 's3'` →
   `S3BlobStorage({ bucket: configuration.s3Bucket, region: configuration.awsRegion })`
   (a missing bucket throws
   `Error('Revision storage driver is "s3" but no bucket is configured. Set S3_ARTIFACT_BUCKET or use REVISION_STORAGE_DRIVER=local.')`);
   `'local'` → `LocalDiskBlobStorage`.
6. `packages/project-revisions/src/revision-keys.ts` (new) — the four key
   builders.
7. `packages/project-revisions/src/revision-manifest.ts` (new) —
   `calculateSha256Hex` with `createHash('sha256')` from `node:crypto`;
   `buildRevisionManifest` with `bytes = Buffer.byteLength(content, 'utf8')`.
8. `packages/project-revisions/src/revision-repository.ts` (new) — interface and
   `PostgresRevisionRepository` running the transaction above with
   `database.transaction(async (transaction) => { … })`, `.for('update')` on the
   project select, and `sql<number>\`coalesce(max(${revision.number}), 0) +
   1\``for the next number. Unique violation detected by`error.code ===
   '23505'`(check`error.cause?.code` too, drizzle may wrap).
9. `packages/project-revisions/src/storage/in-memory-revision-repository.ts`
   (new, test helper) — same rules in memory, `headRevisionIdByProject` map,
   `setProjectHead(projectId, revisionId)`,
   `simulateConcurrentCommitOnNextInsert()` (makes the next insert behave as if
   another writer inserted the same turn first).
10. `packages/project-revisions/src/storage-backed-revision-store.ts` — replace
    the stub. `commitRevision(input)`:
    1. `normalizedFiles = normalizeAndValidateRevisionFiles(input.files)` (R1).
    2. `existing = findRevisionByTurnId(input.turnId)` → if found return
       `describeExistingRevision(existing, wasAlreadyCommitted: true)`, which
       loads the manifests of the revision and its parent and lists paths whose
       sha256 differs (added, removed or changed), sorted.
    3. Parent:
       `parentFiles = parentRevisionId ? await loadRevisionFiles({ projectId, revisionId: parentRevisionId }) : []`.
    4. `{ patchText, changedPaths } = parentRevisionId ? createPatch({ baseFiles: parentFiles, nextFiles: normalizedFiles }) : { patchText: '', changedPaths: all paths }`;
       empty `changedPaths` with a parent → `EmptyRevisionError`.
    5. `revisionId = randomUUID()`; manifest; snapshot XML via
       `snapshotCodec.serialize({ projectId, revisionId, parentRevisionId, techStack, title, createdAt: clock.now().toISOString(), files: with sha256 })`;
       `sha256 = calculateSha256Hex(xml)`;
       `gzipped = Bun.gzipSync(Buffer.from(xml, 'utf8'))`.
    6. Write snapshot, manifest (`JSON.stringify(manifest, null, 2)`), and the
       patch when there is a parent — one `await` after another, each through
       `putObjectIfAbsent`. Log `.commit.blobs_written`.
    7. `insertRevisionAndMoveProjectHead({ …, bytes: gzipped.byteLength, fileCount })`;
       `turn_already_committed` → return `describeExistingRevision(…, true)`.
    8. Return `CommittedRevision` with `wasAlreadyCommitted: false`.
       `loadRevisionFiles`: find → get snapshot → `Bun.gunzipSync` → UTF-8
       decode → sha256 check → `snapshotCodec.parse(xml).files`.
       `loadRevisionManifest`: find → get `manifestKey` → `JSON.parse`.
       `loadRevisionPatch`: find → `patchKey === null` → `null`, else get as
       text. `saveTurnTranscriptXml`: key builder → `putObjectIfAbsent` → return
       key. `createRevisionStoreFromEnvironment()`:
       `configuration = readRevisionStorageConfiguration()`;
       `new StorageBackedRevisionStore({ blobStorage: createBlobStorageFromConfiguration(configuration), revisionRepository: new PostgresRevisionRepository(), keyPrefix: configuration.s3Prefix })`.
11. Tests (new):
    `packages/project-revisions/src/storage/local-disk-blob-storage.test.ts`,
    `storage/s3-blob-storage.integration.test.ts`,
    `storage/create-blob-storage.test.ts`, `revision-keys.test.ts`,
    `revision-manifest.test.ts`, `storage-backed-revision-store.test.ts`,
    `revision-repository.integration.test.ts`.
12. `docs/learn/03-revision-storage-and-commit.md` (new) — learning note.

## Edge cases

- **E1** Path `../secrets.env`, `/etc/passwd` or `''` →
  `InvalidRevisionFilePathError`, nothing written (R1).
- **E2** Same turn committed twice in a row (job redelivered) → second call
  returns the first revision, no new objects (R2).
- **E3** Two processes commit the same turn at the same time → one inserts, the
  other gets `turn_already_committed` and returns the same revision (R8).
- **E4** Edit that changes nothing → `EmptyRevisionError`, no objects, no row
  (R4).
- **E5** HEAD moved between read and commit (a revert raced an edit) →
  `RevisionConflictError`, HEAD unchanged, orphan blobs left behind (R7).
- **E6** Blob write fails (S3 down) → error thrown, no database row (R5).
- **E7** Snapshot bytes corrupted in storage → `RevisionIntegrityError` (R9).
- **E8** Revision id from another project → `RevisionNotFoundError` (R9).
- **E9** First revision of a project (no parent) → all files are changed paths,
  `patchKey` null, `loadRevisionPatch` returns `null` (R3, R10).
- **E10** Object already exists in S3 (412) or on disk → treated as written
  (R12, R13).
- **E11** Driver `s3` without a bucket → clear configuration error (R14).

## Test plan

TDD order: keys → manifest → blob storages → store with fakes → integrations.

- **TP01** (R5) Key builders produce the documented layout for sample ids →
  exact strings · `packages/project-revisions/src/revision-keys.test.ts`
- **TP02** (R5) The manifest lists every file with sha256, UTF-8 byte size and
  language from the injected function → manifest object ·
  `packages/project-revisions/src/revision-manifest.test.ts`
- **TP03** (R13, E10) Writing a new object to a temp directory creates it,
  writing the same key again reports it already exists and keeps the first
  bytes, and no temporary files are left → results and directory listing ·
  `packages/project-revisions/src/storage/local-disk-blob-storage.test.ts`
- **TP04** (R13) Reading a missing key raises `BlobNotFoundError`, and a key
  with `..` is refused → errors ·
  `packages/project-revisions/src/storage/local-disk-blob-storage.test.ts`
- **TP05** (R14, E11) The factory picks local storage for the local driver and
  refuses the s3 driver without a bucket → instance type / error message ·
  `packages/project-revisions/src/storage/create-blob-storage.test.ts`
- **TP06** (R12, E10) Against a real bucket a first write succeeds and a second
  reports already-exists (skips without bucket credentials) → results ·
  `packages/project-revisions/src/storage/s3-blob-storage.integration.test.ts`
- **TP07** (R1, E1) Committing files with `./`-prefixed and duplicate paths
  stores one sorted copy, and a `..` path is rejected with nothing written →
  stored files / error and empty storage ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP08** (R3, R5, R6, E9) A first commit writes snapshot and manifest (no
  patch), inserts revision number 1 and moves HEAD → blob keys, repository head,
  result values ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP09** (R3, R5, R6) A second commit with a parent stores the patch from the
  injected patch function, gets number 2 and moves HEAD → patch blob, changed
  paths, head ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP10** (R2, E2) Committing the same turn twice returns the first revision
  marked already committed and writes no new blobs → blob count unchanged ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP11** (R8, E3) When the repository reports the turn was committed
  concurrently, the store returns that revision marked already committed →
  result ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP12** (R4, E4) An edit that changes no file is refused with
  `EmptyRevisionError` and nothing is written → error, empty storage beyond the
  parent ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP13** (R7, E5) When HEAD moved before the commit, `RevisionConflictError`
  is thrown and HEAD stays put → error, head unchanged ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP14** (R5, E6) A failing blob write throws before any database row exists →
  repository empty ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP15** (R9, E7, E8) Loading returns the committed files; a corrupted
  snapshot raises `RevisionIntegrityError`; another project's id raises
  `RevisionNotFoundError` → files / errors ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP16** (R10, R11) Manifest and patch load back, the root revision's patch is
  null, and saving a transcript twice returns the same key → values ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP17** (R6, R7, R8) Against Postgres: numbers increase per project, a stale
  parent is refused, and a second insert for the same turn returns the existing
  row (skips without Postgres) → rows and statuses ·
  `packages/project-revisions/src/revision-repository.integration.test.ts`
- **TP18** (R14) The environment factory with the local driver commits and loads
  a revision end to end using the real repository (skips without Postgres) →
  loaded files equal committed files ·
  `packages/project-revisions/src/revision-repository.integration.test.ts`
- **TP19** (R12, E10) With a fake S3 client, a put sends `IfNoneMatch: '*'`,
  `ChecksumAlgorithm: 'SHA256'` and `ServerSideEncryption: 'AES256'`; a 412
  status or `PreconditionFailed` name returns `'already_exists'`, a 500 is
  rethrown, and a `NoSuchKey` get raises `BlobNotFoundError` → results, sent
  input, errors ·
  `packages/project-revisions/src/storage/s3-blob-storage.test.ts`
- **TP20** (R2, E2) A turn redelivered after HEAD moved on returns its first
  revision marked already committed, with no conflict, HEAD unchanged and no new
  blobs → result, head, blob count ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP21** (R2) Replaying a child turn returns the same `revisionId`,
  `revisionNumber`, `sha256`, `patchKey` and `changedPaths` as the first call →
  result fields ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP22** (R3, R9) A `parentRevisionId` that belongs to another project raises
  `RevisionNotFoundError` with nothing written and HEAD unchanged → error,
  storage, head ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP23** (R7) A null parent while the project already has a HEAD, and a named
  parent while the project has no HEAD or no row, each raise
  `RevisionConflictError` with HEAD unchanged → errors, head ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP24** (R9, E7) Snapshot bytes that are not gzip at all raise
  `RevisionIntegrityError`, not a zlib error → error ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP25** (R13) A write into a read-only directory surfaces the original
  `EACCES` error and leaves no temporary file, and two concurrent writes of one
  key give one `'created'` and one `'already_exists'` with the winner's bytes
  stored → errors, results, file content ·
  `packages/project-revisions/src/storage/local-disk-blob-storage.test.ts`
- **TP26** (R1, E1) `.\\src\\a.ts` and `src/a.ts` collapse to one `src/a.ts`
  keeping the last content; `\\etc\\passwd`, `.\\..\\x` and `./` are rejected;
  files sort by code unit (`B.ts`, `a.ts`, `b.ts`) → stored files / errors ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`
- **TP27** (R5, E6) When the manifest write fails after the snapshot was
  written, retrying the same turn commits revision 1 under a new `revisionId`
  and the first snapshot stays as an orphan → result, blob keys ·
  `packages/project-revisions/src/storage-backed-revision-store.test.ts`

## Out of scope

- The SEARCH/REPLACE engine and the real `createUnifiedPatchBetweenFileSets` —
  spec 04.
- Marking turns completed or failed — specs 06, 07, 11.
- Backfilling old generations into revisions — spec 13.
- S3 lifecycle rules, KMS keys, presigned URLs — infrastructure, later.
- Content-addressed `blobs/sha256/…` dedupe store — later.

## Open questions

- **Q1** (resolved) The four error classes now live in spec 00's
  `revision-types.ts` and are exported from `@repo/project-revisions`; this spec
  only throws them — blocks: nothing.
- **Q2** S3 conditional writes (`IfNoneMatch`) need a bucket in a region that
  supports them (all AWS regions since 2024). Use a different check for
  S3-compatible stores (MinIO)? — default: no; MinIO also supports it — blocks:
  R12 only for non-AWS stores.
- **Q3** When a revision row exists but its snapshot object is missing, should
  loading raise `RevisionIntegrityError` or let `BlobNotFoundError` through? —
  default: `RevisionIntegrityError` (the row promises an object that is gone) —
  blocks: nothing; no test asserts it until answered.
- **Q4** Does the R1 `..` check reject any path containing `..` (so
  `foo..bar.ts` fails) or only a `..` path segment? — default: segment only —
  blocks: nothing; no test asserts `foo..bar.ts` until answered.

## Verification

```
bun test packages/project-revisions
bunx turbo run check-types --filter=@repo/project-revisions
docker compose up -d postgres && bun run --cwd packages/database db:migrate && bun test packages/project-revisions/src/revision-repository.integration.test.ts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-03 <base-sha>
```

The package has no lint script; say so in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. The code must read like a first-year student's
first real project. For this spec in particular:

- `commitRevision` is the heart of the feature: write it as eight numbered steps
  that each call one helper with a long name
  (`normalizeAndValidateRevisionFiles`, `writeRevisionBlobsToStorage`,
  `saveRevisionRowAndMoveProjectHead`). The method itself stays under 40 lines.
- Explain in a comment why blobs are written before the database and why that is
  safe (orphans are harmless, dangling pointers are not).
- The SQL transaction is one function with the five statements in the same order
  as the Contracts block and a comment per statement.
- No generic "storage driver" abstraction beyond the two-method `BlobStorage`
  interface.

## Learning note

Write `docs/learn/03-revision-storage-and-commit.md`: what an immutable revision
is (a picture of rev_1 → rev_2 → rev_3 with HEAD pointing at the last), the S3
key layout, the commit steps, why "write once" plus "turn id is unique" makes a
retried commit safe, what a row lock (`FOR UPDATE`) does, how to look at a
revision on disk (`ls .data/revisions/projects/<id>/revisions/`,
`gunzip -c snapshot.xml.gz | head`), and a glossary (immutable, HEAD, sha256,
gzip, idempotent, optimistic concurrency, orphan object).
