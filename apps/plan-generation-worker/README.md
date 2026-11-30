# Plan generation worker

`plan-generation-worker` — Consumes durable plan jobs, analyzes prompts,
retrieves component examples, and generates design plans.

## Where to start

| Path                                              | Responsibility                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `src/index.ts`                                    | Validates startup secrets and starts the durable job consumer.          |
| `src/features/plans/worker/plan-job-consumer.ts`  | Claims queued plan jobs and manages their processing lifecycle.         |
| `src/features/plans/worker/plan-job-processor.ts` | Runs one plan job and persists its outcome.                             |
| `src/features/plans/prompt-analysis/`             | Validates a prompt, improves its brief, and extracts intent metadata.   |
| `src/features/plans/design-plan-generation/`      | Retrieves and ranks component examples, then streams a design document. |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.
