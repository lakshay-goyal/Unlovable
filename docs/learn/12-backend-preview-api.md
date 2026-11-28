# 12 — Preview API: ensure, heartbeat, status, stop

Feature `001-architecture-revamp`, spec 12. The backend gets four endpoints that
manage a project's live preview. The backend never talks to E2B itself: it reads
`preview_session` rows and puts jobs on `stream:jobs:preview` for the Preview
Manager worker (spec 08).

## 1. The problem

Before this spec, a client could only ask for a preview through
`POST /api/code-generations/:id/restore-preview`. Every click pushed a new
restore job, so every click built a brand-new sandbox. Presence ("the tab is
still open") went to a different service, the codeGeneration control server,
with one bearer token that stayed valid for 24 hours. That heartbeat made an E2B
call on every request, which is slow and costs money. And nothing noticed when a
preview kept showing an old revision after new code was committed. Now the
client talks only to the backend, the backend only writes rows and queues jobs,
and the same job id makes repeated asks cost nothing.

## 2. The flow in one picture

```
 browser / mobile app
        |  GET | POST /api/projects/:id/preview[/heartbeat|/stop]
        v
 backend (:3002)
   routes -> controller -> service -> repository --> Postgres
                              |                      preview_session
                              | enqueueJob (deduplicated)
                              v
                     Redis stream:jobs:preview
                              |
                              v
                 Preview Manager worker (spec 08)
                   builds / resumes / stops the E2B sandbox
                   and writes the preview_session row
```

The backend only reads `preview_session`, plus one write: the heartbeat time.
Every other write to that table belongs to the Preview Manager.

## 3. Files in reading order

All under `apps/backend/src/modules/projects/`:

1. `repositories/project-preview.repository.ts` — two queries on the active
   `preview_session` row: read it, and stamp the heartbeat time.
2. `services/project-preview.service.ts` — the rules: ownership, "no code yet",
   `decideHeartbeatFollowUp`, and every queue push.
3. `controllers/project-preview.controller.ts` — read user id and params, call
   one service method, answer through `ResponseWriter`.
4. `routes/projects.routes.ts` — the four URLs, param validation, rate limits.

## 4. The four endpoints

All four need a signed-in user (`401` otherwise) and a project that belongs to
that user (`404 Project not found.` otherwise — a missing project and someone
else's project look the same on purpose).

| Endpoint                                   | Answer                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| `GET /api/projects/:id/preview`            | `200` `{ preview }` — the creating / ready / paused session, or `null` |
| `POST /api/projects/:id/preview`           | `200` `{ preview, queued: false }` when already ready at HEAD          |
|                                            | `202` `{ preview, queued: true }` when a job was queued                |
|                                            | `409` when the project has no code yet; `503` when Redis is down       |
| `POST /api/projects/:id/preview/heartbeat` | `200` `{ preview, action, nextHeartbeatInMs }`                         |
| `POST /api/projects/:id/preview/stop`      | `202` `{ queued: true }`; `503` when Redis is down                     |

## 5. Walk-through: a heartbeat that resumes a paused preview

The user left the tab open, the keep-alive loop (spec 09) paused the sandbox,
and the user comes back. The client sends
`POST /api/projects/p-1/preview/heartbeat`.

1. **Route.** `validateRequest(ProjectIdParamsSchema, 'params')` checks the id,
   `rateLimitRequests('preview.heartbeat')` checks the rate, and `asyncHandler`
   calls `sendProjectPreviewHeartbeatController`.
2. **Controller.** `readUserId` reads the session user (no session → `401`). It
   calls `service.recordProjectPreviewHeartbeat({ userId, projectId })`.
3. **Ownership.** The service calls `findOwnedProject`. A missing project or
   another user's project throws `NotFoundError` (`404`). Here it returns
   `{ id: 'p-1', headRevisionId: 'rev-9' }`.
4. **Presence.** `repository.recordPreviewHeartbeat` runs one
   `UPDATE … SET last_heartbeat_at = now WHERE project_id = 'p-1' AND status IN ('creating','ready','paused') RETURNING …`.
   Stopped and failed rows are skipped by the `WHERE`. It returns the paused
   row. No E2B call happens.
5. **Decide.** `decideHeartbeatFollowUp` gets the paused row and HEAD `rev-9`
   and answers `{ action: 'resume_queued', shouldEnqueueEnsure: true }`.
6. **Act.** The service enqueues `preview.ensure` with job id
   `preview-ensure:p-1:rev-9`, reason `heartbeat_resume`, and a 60-second
   deduplication window. If another tab already asked, the queue answers
   `duplicate`; that is fine, the job is already on its way.
7. **Answer.** `200 Heartbeat recorded.` with
   `{ preview, action: 'resume_queued', nextHeartbeatInMs: 30000 }`. The client
   waits that long before the next beat.

If Redis is down in step 6, the service logs
`backend.preview.heartbeat.enqueue_failed` and answers `200` with action `none`.
Presence was recorded, and the next beat retries. Ensure and stop do the
opposite: they answer `503`, because the user asked for something and nothing
else will retry it for them.

### The decision table

| HEAD | active session                 | action          | queue a job? |
| ---- | ------------------------------ | --------------- | ------------ |
| none | any                            | `none`          | no           |
| set  | none                           | `ensure_queued` | yes          |
| set  | `paused`                       | `resume_queued` | yes          |
| set  | `ready` at an older revision   | `ensure_queued` | yes          |
| set  | `ready` at HEAD, or `creating` | `none`          | no           |

The fourth row is the safety net. If a revision was committed but the worker's
preview job was lost, the next heartbeat sees the preview is behind HEAD and
asks again. No outbox table is needed.

### One job id, many askers

The page open (maybe in three tabs), the heartbeat, and the codegen worker after
a commit (specs 06/07) all build the same id,
`preview-ensure:<projectId>:<revisionId>`. Inside the 60-second window only the
first ask is `enqueued`, so only one sandbox gets built.

## 6. Try it locally

```sh
bun install
bun test apps/backend/src/modules/projects
bunx turbo run check-types --filter=backend
docker compose up -d postgres redis
bun test apps/backend/src/modules/projects/repositories/project-preview.repository.integration.test.ts
bun run --cwd apps/backend dev
# sign in through the web app, copy the session cookie, then:
curl -b <cookie> localhost:3002/api/projects/<id>/preview
curl -b <cookie> -X POST localhost:3002/api/projects/<id>/preview
curl -b <cookie> -X POST localhost:3002/api/projects/<id>/preview/heartbeat
curl -b <cookie> -X POST localhost:3002/api/projects/<id>/preview/stop
```

The heartbeat should answer `Heartbeat recorded.`, and the row's
`last_heartbeat_at` should move. Without a cookie every call answers `401`.

## 7. Glossary

- **Heartbeat** — a small request the client repeats on a timer to say "I am
  still looking at this preview".
- **Active session** — the one `preview_session` row of a project whose status
  is `creating`, `ready` or `paused`. A partial unique index allows only one.
- **HEAD** — the project's current revision (`headRevisionId`). No HEAD means no
  code has been generated yet.
- **Idempotent** — asking twice has the same effect as asking once. Ensure is
  idempotent: a second call does not build a second sandbox.
- **Deduplication window** — for 60 seconds the queue remembers a job id and
  answers `duplicate` instead of adding the same job again.
- **Reconcile** — bring the preview back in line with HEAD; row 4 of the table.
- **Enqueue** — put a job on a queue (here a Redis stream) for a worker.
