# 08 — Preview manager

Feature `001-architecture-revamp`, spec 08. This spec gives every project one
live preview sandbox, owned by a small worker called the **Preview Manager**.
Code: `apps/code-generation-worker/src/features/preview/`.

## 1. The problem

Before this spec, whichever job happened to run created a sandbox. A page reload
started a restore job, and every restore made a brand-new E2B sandbox without
killing the old one. Three reloads meant three paid sandboxes. Restores also
waited behind 10-minute generations because one loop served both queues, and
every preview ran a full install and a production build, even when one file
changed.

## 2. The sandbox is a disposable copy of HEAD

The source of truth is the project's **HEAD revision** in storage (spec 03), not
the sandbox. The sandbox only shows HEAD. If it dies, we make a new one and
write HEAD into it. Nothing is lost.

That gives one simple rule for every `preview.ensure` job: _make the sandbox
show HEAD_. The job may name an older revision (it was enqueued a while ago),
but the processor always uses the project's current `headRevisionId`. A late or
duplicate job can never roll the preview back.

## 3. The decision tree

```
preview.ensure(projectId)
  │
  ├─ lock busy? ───────────────► throw PreviewLockBusyError (queue retries)
  ├─ project missing/archived ─► stop
  ├─ stack not React/Next ─────► preview_failed "only React and Next.js"
  │
  ├─ active session?
  │    ├─ no sandbox, recent ───► keep row, create sandbox into it
  │    ├─ no sandbox, stale ────► mark failed, create new
  │    ├─ sandbox running ──────► reuse (connect)
  │    ├─ sandbox paused ───────► "Resuming…", connect (resumes it)
  │    └─ sandbox missing ──────► mark stopped, create new
  │
  ├─ create: kill leftovers first → at most ONE sandbox per project
  ├─ warm mode (revisionId null) ► stop here, session stays "creating"
  │
  ├─ write only changed files, delete removed ones
  ├─ install only if package.json changed
  ├─ restart dev server only if new/resumed sandbox, install ran, or not ready
  └─ probe → healthy / up / down → report
```

## 4. A distributed lock, backed by the database

Several preview workers run at once (`PREVIEW_WORKER_CONCURRENCY`). Two jobs for
the same project must not both create a sandbox. So each job first takes a
**Redis lock** named `lock:preview:<projectId>` with a time limit (TTL). A
second job finds the lock taken and throws `PreviewLockBusyError`; the queue
tries it again a few seconds later.

A lock with a TTL can expire while a slow install runs. Every 30 seconds a
keep-alive (`PreviewJobLock`) extends the lock, the job lease and the sandbox
timeout. If extending the lock fails, another worker may own the preview now, so
the job throws `PreviewLockLostError` before its next database write and the
other worker's result wins.

The database is the last line of defence: the partial unique index
`preview_session_one_active_per_project_idx` allows only one `creating`, `ready`
or `paused` session per project, even if a lock went wrong.

The lock is freed in a `finally` block, so a crash in the middle (S3 down, E2B
error) never leaves it held.

## 5. Fast edits: write the diff, install only when needed

The session remembers which revision the sandbox shows and the sha256 of its
`package.json`. For a new edit:

1. `calculatePreviewFileChanges` compares the shown revision with HEAD and
   returns only files that changed, were added or were removed. Paths go through
   `sanitizeGeneratedFilePath`, so `../../etc/passwd` is skipped.
2. If the `package.json` fingerprint is the same, install is skipped. A failed
   install keeps the old fingerprint, so the next job tries again.
3. If the sandbox was already `ready` and its last probe was healthy, the dev
   server is not restarted: Vite or Next hot-reloads the written files. A
   session left `ready` by an `up` probe keeps an error message, so the next job
   restarts the server. If a job that did not restart gets an unhealthy probe,
   it restarts once and probes again, so the repair gets real stderr.

A one-line change becomes "write one file, probe" instead of "install, build,
start".

## 6. A broken preview becomes a repair turn, with a limit

The probe answers `healthy` (2xx/3xx), `up` (answers with an error) or `down`
(no answer; a refused connection is no answer). It polls until a deadline 15 s
before `PREVIEW_PROBE_TIMEOUT_MS`, so it always prints its verdict before E2B
aborts the command. For `up` the session is still `ready`, so the user sees the
in-app error overlay. For `down` it is `failed` and its sandbox is killed, so a
broken edit never leaves a second sandbox behind.

When the preview is not healthy and the job came from a turn, the processor may
start an automatic **repair turn**:

- no triggering turn → no repair (`no_trigger`);
- the triggering turn produced another revision than HEAD (a late job) → no
  repair (`stale_trigger`); the turn that produced HEAD has its own job;
- out-of-memory or `SIGKILL` → code cannot fix it (`unfixable`);
- attempt = parent's attempt + 1 (parent is a repair) or 1; above
  `PREVIEW_MAX_REPAIR_ATTEMPTS` → stop (`limit`);
- the user already started another turn → no repair (`turn_active`).

Otherwise it creates the repair turn, enqueues a `codegen.repair` job with the
error text, and publishes `preview_failed { willRepair: true }`. The revision's
`build_status` becomes `failing` either way, and `passing` on a healthy probe.

## 7. Keeping the old playground working

Projects that came from the old plan flow still have a `code_generation` row.
`LegacyCodegenPreviewMirror` copies every preview status onto that row's
`sandbox_*` columns and publishes the old `sandbox_status` / `sandbox_ready` /
`sandbox_error` events, so the current web playground keeps working. Projects
without a row are left alone.

## 8. Where to look

- `preview-ensure-job-processor.ts` — the recipe above, one method per step.
- `preview-job-lock.ts` — lock + keep-alive.
- `e2b-sandbox-gateway.ts` — the only file that imports `e2b`.
- `dev-server-controller.ts` — restart, stderr tail, probe.
- Tests use in-memory fakes and a hand-fired timer, so nothing waits 30 seconds.
