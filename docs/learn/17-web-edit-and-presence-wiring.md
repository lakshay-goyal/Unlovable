# 17 — Web wiring for edits and presence

Feature `001-architecture-revamp`, spec 17. This spec connects the web
playground to the project APIs from specs 10, 11 and 12: the chat composer
starts real edit turns, the chat shows turn progress, finished revisions refresh
the file tree, and the preview is kept alive only while the user is looking at
the tab.

## 1. Two kinds of generation

A code generation created after spec 13 has a `projectId`. Older ones do not.

```
selectPlaygroundBackendMode(codeGeneration)
  projectId is a non-empty string → 'project'
  anything else                    → 'legacy'
```

- **project**: composer calls `POST /api/projects/:id/turns`, chat listens to
  `GET /api/projects/:id/events`, preview is ensured with
  `POST /api/projects/:id/preview` and kept alive with
  `POST /api/projects/:id/preview/heartbeat`.
- **legacy**: exactly what the playground did before — the composer echoes the
  text, opening the page posts `restore-preview`, and heartbeats go to the
  codeGeneration control server.

## 2. How the browser says "I am still here"

The backend (spec 12) treats a project as "present" while heartbeats keep
arriving. The web page only heartbeats while `document.visibilityState` is
`visible`.

```
time ──────────────────────────────────────────────────────────────────▶
tab      visible              hidden (10 min)                visible
ticks    │    │    │    │    │    │    │ … │    │    │    │    │    │
sent     ♥              ♥                                  ♥              ♥
         0 s           30 s     (no heartbeats)        on return      +30 s
backend  ready ───────────────── paused after ~5–6.5 min ── resume_queued ─ ready
```

- A ticker runs every 5 seconds and asks the pure function
  `decideWhetherToSendHeartbeat` (in
  `features/playground/utils/preview-presence.ts`): hidden → no; never sent →
  yes; clock moved backwards → yes; otherwise yes once `nextHeartbeatInMs` has
  passed since the last one.
- The server answers with `nextHeartbeatInMs`. `readNextHeartbeatDelay` uses it
  but falls back to 30 000 ms when it is missing or not a number, and never goes
  below 5 000 ms.
- When the tab becomes visible again, the hook forgets when it last sent, so the
  next check sends at once and the backend can resume a paused sandbox.

## 3. How a chat message becomes an edit turn and comes back

```
composer ──submit──▶ useProjectEditTurns.submitChange(message)
   │                    1. chat += [user message, "Working on your change…"]
   │                    2. POST /api/projects/:id/turns { message }
   │                    3. 2xx → 'started' (composer cleared, unless the user
   │                       typed something new while the request ran)
   │                       409 → "A change is already in progress…" (text kept)
   │                       other / network error → "Could not start your change…"
   ▼
codeGeneration worker runs the edit turn and publishes project events
   ▼
EventSource /api/projects/:id/events ──▶ parseProjectStreamEventData
   turn_started        → "Applying your change…"
   revision_committed  → GET /revisions/:revisionId → replace the file tree
                         (newest revisionNumber only; older fetches aborted)
   turn_completed      → the summary, or "Your change is ready."
   turn_failed         → "The change failed: <message>"
   preview_status      → preview pane status (applying → syncing, paused → stopped)
   preview_ready       → preview pane 'ready' + the new preview url
   preview_failed      → preview pane 'failed' + the message
```

The preview pane reuses the legacy `sandboxStatus` / `sandboxPreviewUrl` /
`sandboxError` state. Besides stream events, the `preview` summary returned by
the ensure call and by every heartbeat seeds the same state
(`utils/project-preview-state.ts`). A reopened project generation does not open
the legacy codegen stream at all (`utils/codegen-stream.ts`).

Revision ordering: a fresh `EventSource` has no `Last-Event-ID`, so the backend
replays every past `revision_committed` in a burst.
`utils/revision-load-tracker.ts` fetches only revisions newer than the highest
one requested, applies a response only if it is still the newest, and drops
everything after the hook's cleanup. Once a revision is shown, the replay of the
first generation's XML stops writing the file tree, so HEAD is never overwritten
by generation 1.

`applyProjectEventToChatMessages` gives each message a stable id such as
`turn-<turnId>-completed`. If the same event arrives twice (for example after a
reconnect), the second one finds the id already present and the chat does not
change.

## 4. How `EventSource` resumes

The browser's `EventSource` reconnects by itself when the connection drops, and
sends the id of the last event it saw in the `Last-Event-ID` header. The backend
(spec 10) reads that header and replays only the newer events. That is why the
hook has no reconnect code — and why stable message ids matter when an event is
replayed anyway.

## 5. Files in reading order

1. `apps/web/features/playground/utils/project-turn-chat.ts` — messages, the
   event reducer, the failure-message helper, the backend-mode switch and the
   safe event parser.
2. `apps/web/features/playground/utils/preview-presence.ts` — the heartbeat
   decision and delay helpers. `utils/project-preview-state.ts` (preview
   events/summaries → pane state), `utils/revision-load-tracker.ts` (newest
   revision wins), `utils/codegen-stream.ts` (legacy stream and XML-replay
   guards) and `utils/composer.ts` (clear only unchanged text).
3. `apps/web/features/playground/hooks/use-project-edit-turns.ts` — submit and
   event-stream wiring.
4. `apps/web/features/playground/hooks/use-project-preview-presence.ts` —
   ensure-on-open, ticker and visibility listener.
5. `apps/web/features/playground/components/code-playground.tsx` — a few
   `if (projectId)` branches that pick the new path or the old one.

The pure files have unit tests beside them
(`bun test apps/web/features/playground`); the hooks are checked by hand because
the repo has no React test setup.

## 6. Try it in the browser

1. Open a project in the playground and open dev tools → Network.
2. Filter by `heartbeat`: one request at once, then about every 30 s.
3. Switch to another tab for a minute: no new heartbeat requests.
4. Switch back: one heartbeat right away.
5. Type "make the hero darker" and press Enter: a `turns` request (202), then
   the `events` stream shows `turn_started`, `revision_committed`,
   `turn_completed`, and the file tree updates.
6. Submit again while the first change runs: the `turns` request answers 409 and
   the chat explains a change is already in progress.
