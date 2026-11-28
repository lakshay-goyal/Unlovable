# 11 — Asking for changes and going back

Feature `001-architecture-revamp`, spec 11. This spec adds two endpoints: one
asks for a change to a generated app, the other goes back to an earlier version.

## 1. What a turn is

A **turn** is one round of "the user asks, the system answers" inside a
project's thread. Every change to the code starts from a turn:

| kind     | who starts it                  | who does the work                 |
| -------- | ------------------------------ | --------------------------------- |
| `create` | approving a plan               | codegen worker (spec 06)          |
| `edit`   | `POST /api/projects/:id/turns` | codegen worker (spec 07)          |
| `repair` | a failed preview build         | codegen worker (spec 07)          |
| `revert` | `POST …/revisions/:id/revert`  | the backend itself, synchronously |

A turn remembers the revision it started from (`baseRevisionId`) and the
revision it produced (`resultRevisionId`).

## 2. The life of an edit turn

```
  POST /turns
      │
      ▼
  ┌────────┐  worker claims job   ┌─────────┐  commit ok   ┌───────────┐
  │ queued │ ───────────────────▶ │ running │ ───────────▶ │ completed │
  └────────┘                      └─────────┘              └───────────┘
      │                               │
      │ queue down (503)              │ LLM/edit/commit error
      ▼                               ▼
  ┌────────┐                      ┌────────┐
  │ failed │                      │ failed │
  └────────┘                      └────────┘
```

The backend only does the first arrow: it inserts the turn as `queued`, puts a
`codegen.edit` job on the codegen stream with the same `jobId`, publishes
`turn_queued` and answers `202` with the turn and the URL of the project's event
stream. The worker (spec 07) moves it on.

If the queue is down, the backend marks the turn `failed` (`internal_error`)
right away. That matters: a turn left `queued` would block the project forever.

## 3. Why the database guarantees one change at a time

Two changes to the same app at the same moment would both start from the same
HEAD and the second commit would overwrite the first. The code could check "is
there an active turn?" before inserting, but two requests can both pass that
check before either inserts (a read-then-write race).

Instead the database has a **partial unique index**:
`turn_one_active_per_project_idx` on
`project_id WHERE status IN ('queued', 'running')`. A second insert fails with
Postgres error `23505`. The repository turns that into
`ActiveTurnAlreadyExistsError`, and the service answers `409`. Only the
repository knows about Postgres error codes.

Status writes are conditional too (`WHERE status = 'running'`), so a late write
can never move a finished turn backwards.

## 4. Why a revert is a new revision

Going back to revision #2 while HEAD is #4 does **not** delete #3 and #4. It
copies #2's files into a new revision #5 (`source: 'revert'`, parent #4) and
moves HEAD to it:

```
 #1 ── #2 ── #3 ── #4 ── #5   (#5 has #2's files)
                           ▲
                          HEAD
```

History only grows, so nothing is lost: the user can go "forward" again by
reverting to #4. Every revision stays reproducible from storage.

A revert needs no LLM, so the backend does it in the request: it inserts the
turn directly as `running` (so it still blocks a concurrent edit), commits,
completes the turn, publishes `revision_committed` and `turn_completed`, and
asks the Preview Manager to show the new revision. If the preview queue is down,
HEAD has already moved, so the answer is still `202`; the next heartbeat fixes
the preview.

## 5. Errors you will see

| situation                                   | answer                      |
| ------------------------------------------- | --------------------------- |
| no session                                  | 401                         |
| another user's, archived or missing project | 404 `Project not found.`    |
| project without code yet                    | 409 no code yet             |
| another change already queued or running    | 409 change in progress      |
| revert to HEAD (or to files equal to HEAD)  | 409 already current         |
| HEAD moved during the revert                | 409 changed while reverting |
| codegen queue down                          | 503                         |
