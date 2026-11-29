# Code generation worker

`code-generation-worker` — Consumes code creation, edit, repair, and preview
jobs, stores project revisions, and manages E2B previews.

## Where to start

| Path                                      | Responsibility                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/index.ts`                            | Starts the configured code-generation, preview, and presence roles.                                    |
| `src/features/jobs/codegen-job-router.ts` | Dispatches create, edit, and repair jobs to their processors.                                          |
| `src/features/code-generation/`           | Creates the initial application from a plan and starter files; also contains the legacy worker bridge. |
| `src/features/edits/`                     | Builds edit context, applies generated edits, and repairs failed builds.                               |
| `src/features/llm/`                       | Streams model responses with timeout, continuation, fallback, and usage recording.                     |
| `src/features/preview/`                   | Creates, syncs, starts, and stops sandbox preview sessions.                                            |
| `src/features/preview-presence/`          | Extends sandbox lifetime while users are viewing a preview.                                            |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
