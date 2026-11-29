# Web application

`web` — Next.js client for entering prompts, reviewing plans, editing generated
projects, and viewing live previews.

## Where to start

| Path                   | Responsibility                                                            |
| ---------------------- | ------------------------------------------------------------------------- |
| `app/`                 | Framework routes and layouts; route filenames follow Next.js conventions. |
| `features/landing/`    | Product landing page and initial generation prompt.                       |
| `features/plan/`       | Plan review and streamed planning progress.                               |
| `features/playground/` | Generated files, chat turns, revision history, and sandbox preview.       |
| `shared/api/`          | Backend HTTP access used by web features.                                 |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
