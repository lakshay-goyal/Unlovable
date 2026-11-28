# 09 — Preview presence, keep-alive and idle sweeper

Feature `001-architecture-revamp`, spec 09. This spec decides how long a preview
sandbox stays awake, and makes the decision cheap.

## 1. What "presence" means

A user is **present** when their browser tab sent a heartbeat recently. The
browser calls `POST /sandbox/heartbeat` every 30 seconds while the preview is
open. Before this spec, every heartbeat called E2B right away
(`Sandbox.setTimeout`), so each tab cost one E2B round-trip every 30 seconds.
When the heartbeats stopped, E2B **killed** the sandbox, and a user back from a
coffee break waited for a full rebuild.

Now a heartbeat only writes one timestamp:
`preview_session.last_heartbeat_at = now`. No E2B call happens on the request
path.

## 2. The keep-alive loop

A background loop (`preview-keepalive-loop.ts`, role `presence`) runs one sweep
every 30 seconds. A sweep reads every preview session that has a sandbox and
asks one pure function what to do with it:

| Session                                       | Action                         |
| --------------------------------------------- | ------------------------------ |
| `creating`                                    | extend: the server is building |
| `ready`, heartbeat within 90 s                | extend: the user is present    |
| `ready`, absent, last seen ≤ 5 min + 90 s ago | wait for the automatic pause   |
| `ready`, absent, last seen > 5 min + 90 s ago | check whether E2B paused it    |
| `paused` for more than 24 h                   | kill it                        |
| `paused` for less                             | leave it alone                 |

The decision lives in `keepalive-decision.ts` with one `if` per row. The sweeper
(`preview-keepalive-sweeper.ts`) only carries the answer out. Keeping "decide"
and "do" apart means the rules are tested without any database or E2B.

If a sweep is still running when the next tick fires, that tick is skipped, so
E2B never gets two sweeps at once. If one session throws (E2B timed out), the
sweep logs it and moves on to the next session.

## 3. Pause instead of kill

Spec 08 creates sandboxes with `lifecycle.onTimeout = 'pause'`. When nobody
extends the timeout, E2B **pauses** the sandbox: memory and files are kept, and
billing stops. Resuming takes seconds instead of a full rebuild.

```
T            user closes the tab (last heartbeat)
≤ T+90 s     last sweep that still sees the user extends the sandbox to "now + 5 min"
≤ T+6.5 min  E2B pauses the sandbox; memory and files are kept
≤ T+7 min    sweep sees last-seen > 5 min + 90 s, reads state 'paused' → session 'paused'
user returns heartbeat → session paused → preview.ensure(heartbeat_resume) → resumed in seconds
pause + 24 h sweep kills the sandbox → session 'stopped'; next visit rebuilds from HEAD
```

If E2B has not paused a sandbox on time (it still runs), the sweep pauses it
itself. If E2B lost it, the session is marked `stopped`.

## 4. Waking up through a queued job

The sweep never resumes a sandbox. Only the Preview Manager (spec 08) creates or
resumes sandboxes, so there is one owner. When a heartbeat finds the session
`paused`, or finds no active session at all, the control server enqueues a
`preview.ensure` job with reason `heartbeat_resume` for the project's HEAD
revision. The job id is `preview-ensure:<projectId>:<revisionId>` and duplicates
are dropped for 60 seconds, so five open tabs still enqueue one job. If Redis is
down, the heartbeat still answers `200`: presence was recorded, and the next
heartbeat tries again.

## 5. Several replicas at once

Every replica may run the loop. Writes are conditional
(`UPDATE … WHERE status = 'ready'`), so when two replicas pause the same
session, only one row moves and only one `preview_status paused` event goes out.

## 6. Old rows

Code generations created before projects existed (`project_id IS NULL`) keep the
old behaviour: the heartbeat extends the sandbox directly through the `e2b`
`Sandbox` class, and a missing sandbox answers `404` and marks the row failed.
