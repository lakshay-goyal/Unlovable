# 13 — Moving old endpoints onto the new model

Feature `001-architecture-revamp`, spec 13. Web and mobile still call the old
plan and code-generation endpoints. This spec keeps every one of those endpoints
working for them, but moves what happens behind each one onto projects, turns,
revisions and durable job streams.

## 1. What "keeping a contract" means

An old client was written against a set of URLs, status codes and response
bodies. That set is the **contract**. If it changes, the old client breaks, even
when the new server is better.

The rules this spec follows:

- Same URL, same method, same status codes, same messages.
- Response bodies keep every field they had. New fields (`projectId`, `turnId`
  on `codeGeneration`) may be **added**: old clients ignore fields they do not
  know.
- Only the inside changes: which tables are written, which queue gets the job.

The one visible difference: a request without a session now says
`Please sign in to continue.` instead of `Unauthorized` (the same 401). It comes
from the shared `requireSessionUserId` helper the new project routes use.

## 2. Approve, before and after

Before:

```
POST /api/plans/:id/approve
  insert code_generation (no project)
  RPUSH codegen:requests   ← lost if the orchestrator or worker crashes
  202
```

After:

```
POST /api/plans/:id/approve
  quota check                              (429 when over)
  BEGIN
    lock on the plan id                    (two clicks wait for each other)
    reuse the plan's head-less project, or insert project + "Main" thread
    insert code_generation (projectId, turnId)
    insert turn { kind: create, status: queued }   ← unique "one active turn"
  COMMIT
  XADD stream:jobs:codegen  codegen.create        ← durable, retried
  append "queued" to the codegen stream and "turn_queued" to the project stream
  202 (today's body + projectId, turnId)
```

The four rows are written in one transaction so there is never a generation
without its turn, or a turn without its project. If Redis refuses the job, the
generation and the turn are marked `failed`, so they do not block the project
forever, and the client gets 503.

A second approve that arrives while the first is still running finds the queued
generation and returns it with 200. If both arrive at the same moment, the
database index "one queued or running turn per project" lets only one turn in;
the other request gets 409.

## 3. Why restore is now idempotent

Before, every click on "restore preview" pushed a new restore job and started a
new sandbox; old sandboxes were never stopped.

Now restore enqueues `preview.ensure` with a job id built from the project and
its HEAD revision (`buildPreviewEnsureJobId(projectId, headRevisionId)`) and a
deduplication window. Five clicks in ten seconds give the same job id, so the
queue keeps one job and the preview worker keeps one sandbox per project. Every
click still gets its 202.

## 4. Lazy backfill

Generations made before this feature have no project. Instead of a big migration
job, the first restore of such a generation creates its project:

1. Load the old code: the S3 XML, else the XML column, else the `files` column.
2. In one transaction, insert project, thread and a running create turn, then
   claim the row:
   `UPDATE code_generation SET project_id = … WHERE id = … AND project_id IS NULL`.
3. Commit revision 1 with those files and complete the turn.

If two restores race, only one `UPDATE` changes the row. The loser rolls back
its own project and reuses the winner's. If the old code cannot be read or the
commit fails, the turn is marked failed and restore answers 409
`Stored project artifact is unavailable.`

"Lazy" means the work happens only for rows somebody actually opens, one at a
time, with no downtime.

## 5. The code view shows what the preview runs

`GET /api/code-generations/:id` used to return the XML the model first wrote. If
a repair turn later fixed a file, the code view and the running preview
disagreed. Now a completed generation with a project returns the files of the
project's HEAD revision, plus Bolt XML built from them. If the revision store is
down, it falls back to the old artifact, so the page still loads.

## 6. How the controller shrank

`plans.controller.ts` was 647 lines: auth checks, guards, queue pushes, SSE
handling and response shaping in one file. Now each controller is three steps:

```ts
const userId = await requireSessionUserId(request);
const body = await previewRestoreService.restorePreviewForCodeGeneration({
  userId,
  codeGenerationId,
});
ResponseWriter.accepted(response, body, 'Preview restore queued.');
```

The logic lives in one service per job (`plan-submission`, `generation-start`,
`preview-restore`, `legacy-project-backfill`, `codegen-events-sse`,
`code-generation-read`) and the SQL in three repositories (`plans`,
`code-generations`, `generation-start`). Each service takes its dependencies in
the constructor, so tests pass in-memory fakes and production passes the real
ones.
