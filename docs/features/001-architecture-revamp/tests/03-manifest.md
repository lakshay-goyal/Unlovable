# Spec 03 test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-03` · base
`feat/001-architecture-revamp-00` @ 347f6ea · snapshot `tests/03-tests.sha`.
Format: TP · R-ids · path::test name · state · failure reason.

- TP01 · R5 · packages/project-revisions/src/revision-keys.test.ts::TP01
  snapshot/manifest/patch keys; TP01 transcript key · green · passes
- TP02 · R5 · packages/project-revisions/src/revision-manifest.test.ts::TP02
  calculateSha256Hex; TP02 manifest lists every file · green · passes
- TP03 · R13, E10 ·
  packages/project-revisions/src/storage/local-disk-blob-storage.test.ts::TP03
  new object created, second write keeps first · green · passes
- TP04 · R13 ·
  packages/project-revisions/src/storage/local-disk-blob-storage.test.ts::TP04
  missing key; TP04 ".." key refused · green · passes
- TP05 · R14, E11 ·
  packages/project-revisions/src/storage/create-blob-storage.test.ts::TP05 local
  driver; s3 with bucket; s3 without bucket · green · passes
- TP06 · R12, E10 ·
  packages/project-revisions/src/storage/s3-blob-storage.integration.test.ts::TP06
  first write created, second already exists · skipped · module built; skips
  without RUN_S3_INTEGRATION_TESTS=1 opt-in
- TP07 · R1, E1 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP07 (3
  tests: dedupe+sort, "..", absolute/empty) · green · passes
- TP08 · R3, R5, R6, E9 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP08
  first commit writes snapshot and manifest only · green · passes
- TP09 · R3, R5, R6 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP09
  commit on a parent stores patch · green · passes
- TP10 · R2, E2 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP10
  same turn twice returns first revision · green · passes
- TP11 · R8, E3 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP11
  concurrent writer committed same turn · green · passes
- TP12 · R4, E4 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP12
  edit changing no file refused · green · passes
- TP13 · R7, E5 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP13
  HEAD moved, conflict, HEAD stays · green · passes
- TP14 · R5, E6 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP14
  failing blob write, no row · green · passes
- TP15 · R9, E7, E8 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP15
  load files; corrupted snapshot; other project · green · passes
- TP16 · R10, R11 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP16
  manifest; root/child patch; transcript twice · green · passes
- TP17 · R6, R7, R8 ·
  packages/project-revisions/src/revision-repository.integration.test.ts::TP17
  (3 tests: numbering, stale parent, duplicate turn) · green · passes against
  Postgres (3 tests)
- TP18 · R14 ·
  packages/project-revisions/src/revision-repository.integration.test.ts::TP18
  environment factory end to end · skipped · skips while spec 02 snapshot codec
  is a stub (Postgres up)
- TP19 · R12, E10 ·
  packages/project-revisions/src/storage/s3-blob-storage.test.ts::TP19 (6 tests:
  put headers, 412, PreconditionFailed, 500, NoSuchKey, get body) · green ·
  passes
- TP20 · R2, E2 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP20
  redelivered turn after HEAD moved · green · passes
- TP21 · R2 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP21
  replay returns same fields · green · passes
- TP22 · R3, R9 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP22
  parent from another project · green · passes
- TP23 · R7 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP23 (3
  tests: null parent with HEAD, parent without HEAD, no project row) · green ·
  passes
- TP24 · R9, E7 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP24
  non-gzip snapshot is integrity error · green · passes
- TP25 · R13 ·
  packages/project-revisions/src/storage/local-disk-blob-storage.test.ts::TP25
  read-only dir EACCES; concurrent writes · green · passes
- TP26 · R1, E1 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP26 (3
  tests: backslash collapse, normalized bad paths, code-unit sort) · green ·
  passes
- TP27 · R5, E6 ·
  packages/project-revisions/src/storage-backed-revision-store.test.ts::TP27
  retry after failed manifest write · green · passes
