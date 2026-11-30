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

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Internal layout

Plan and playground effects live in feature `hooks/` directories. The playground
renders separate chat, code, and preview panels; plan review renders small
detail cards. Landing sections are grouped by hero, product, architecture,
history, and API reference. The OpenAPI document composes feature path modules.
