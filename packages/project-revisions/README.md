# Project revisions

`@repo/project-revisions` — Stores generated project file history, commits
revisions, computes diffs, and applies search/replace edits.

## Where to start

| Path                                   | Responsibility                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/storage-backed-revision-store.ts` | StorageBackedRevisionStore writes file blobs and manifests, then commits revision metadata. |
| `src/revision-repository.ts`           | PostgresRevisionRepository persists revision metadata and checks the expected project head. |
| `src/revision-file-paths.ts`           | Validates paths before files are read or written.                                           |
| `src/storage/`                         | Local disk and S3 blob storage adapters plus in-memory adapters.                            |
| `src/search-replace/`                  | Matches search blocks and applies validated edits to revision files.                        |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
