# Spec 17 — Web wiring for edits and presence (optional)

Feature: 001-architecture-revamp · Task: T17 · Tier: light · P: P3,P4,P11 ·
Depends: T00

> **Optional.** Skip this spec if you want zero frontend change; every backend
> feature still works through the HTTP API and `@repo/backend-api-client`. It is
> kept deliberately small (two hooks, two pure utility files, two call-site
> swaps).

## Problem

The backend gains an edit API and a presence heartbeat in wave 1, but the web
playground cannot use them:

- The "Ask for a change…" composer only echoes the user's text back as an
  assistant message and never calls the backend
  (`apps/web/features/playground/components/code-playground.tsx:851-881`,
  rendered at `:1160-1170`).
- Heartbeats go to the codeGeneration control server
  (`code-playground.tsx:550-584`), keyed by `codeGenerationId`, every 60 s, and
  keep firing while the tab is hidden — so a sandbox stays alive for a user who
  left the tab open in the background.
- Opening a project re-posts `restore-preview` (`code-playground.tsx:530-541`)
  instead of asking the backend to ensure the project's single preview.

When this task is done, for a code generation that has a `projectId` (every
generation created after spec 13), the composer creates an edit turn, the chat
shows turn progress from the project event stream, finished revisions refresh
the file tree, the preview is ensured once on open, and heartbeats go to the
backend only while the tab is visible. Generations without a `projectId` keep
today's behaviour exactly.

## Requirements

- **R1** (P4) When the user submits a non-empty message in the composer and the
  code generation has a `projectId`, the web playground shall call
  `POST /api/projects/:projectId/turns` with `{ message }` and show the user's
  message plus an assistant message "Working on your change…" instead of echoing
  the text.
- **R2** (P4) If creating the turn answers `409`, then the web playground shall
  show the assistant message "A change is already in progress. Wait for it to
  finish, then try again." and keep the composer text; any other non-2xx answer
  shall show "Could not start your change. Please try again."
- **R3** (P4, P11) While the playground for a project is open, the web
  playground shall listen to `GET /api/projects/:projectId/events` with
  credentials and turn `turn_started`, `turn_completed` and `turn_failed` events
  into chat messages using the pure reducer `applyProjectEventToChatMessages`.
- **R4** (P4) When a `revision_committed` event arrives, the web playground
  shall fetch `GET /api/projects/:projectId/revisions/:revisionId` and replace
  the displayed files with the returned files.
- **R5** (P3) When the playground for a project opens, the web playground shall
  call `POST /api/projects/:projectId/preview` once (ensure) and not call
  `restore-preview`.
- **R6** (P3) While the document is visible, the web playground shall send
  `POST /api/projects/:projectId/preview/heartbeat` immediately and then every
  `nextHeartbeatInMs` from the last response (default 30 000 ms); while the
  document is hidden it shall send none; when it becomes visible again it shall
  send one immediately.
- **R7** (P11) Where the code generation has no `projectId`, the web playground
  shall keep the existing composer, restore and control-server heartbeat
  behaviour unchanged.

## Decisions

- **Visibility = presence.** `document.visibilityState === 'visible'` is the
  simplest signal that the user is actually on the page; it is what makes the
  backend's presence window (spec 12) mean "actively present" (P3). Hidden tabs
  stop heartbeating, so the sandbox pauses ~5–6.5 min after the user leaves
  (D9).
- **Pure logic in `utils/`, side effects in hooks.**
  `applyProjectEventToChatMessages` and `decideWhetherToSendHeartbeat` are plain
  functions tested with `bun test` and no DOM; the hooks only wire
  `fetchBackend`, `EventSource` and timers (`.claude/rules/frontend.md`: thin
  client).
- **Backend calls go through `fetchBackend` / `getBackendUrl`**
  (`apps/web/shared/api/backend-api.ts:19-32`), never raw `fetch`, per
  `.claude/rules/frontend.md`.
- **`EventSource` reconnects by itself and resends `Last-Event-ID`**, so resume
  needs no client code (spec 10 reads that header).
- **No new UI components.** Messages reuse the existing `ChatMessage` list
  (`code-playground.tsx:167-172`); preview state reuses existing `sandboxStatus`
  / `sandboxPreviewUrl` setters.
- Types (`ProjectStreamEvent`, `CreateTurnResponseData`,
  `RevisionFilesResponseData`, `PreviewHeartbeatResponseData`,
  `EnsurePreviewResponseData`) come from `@repo/shared-types` (spec 00 § B).

## Contracts

Shapes introduced here (web-internal):

```ts
// apps/web/features/playground/utils/project-turn-chat.ts (new)
export type PlaygroundChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
};
export const WORKING_ON_CHANGE_MESSAGE = 'Working on your change…';
export const CHANGE_ALREADY_IN_PROGRESS_MESSAGE =
  'A change is already in progress. Wait for it to finish, then try again.';
export const COULD_NOT_START_CHANGE_MESSAGE =
  'Could not start your change. Please try again.';
export function applyProjectEventToChatMessages(
  messages: PlaygroundChatMessage[],
  event: ProjectStreamEvent
): PlaygroundChatMessage[];
// turn_started   → append 'Applying your change…' (id `turn-<turnId>-started`, skipped if already present)
// turn_completed → append summary, or 'Your change is ready.' when summary is null/blank (id `turn-<turnId>-completed`)
// turn_failed    → append `The change failed: <message>` (id `turn-<turnId>-failed`)
// every append is skipped when a message with that id is already present (same array returned)
// any other type → messages returned unchanged (same array)
export function describeCreateTurnFailure(status: number): string; // 409 → CHANGE_ALREADY_IN_PROGRESS_MESSAGE, else COULD_NOT_START_CHANGE_MESSAGE

// apps/web/features/playground/utils/preview-presence.ts (new)
export const DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS = 30_000;
export function decideWhetherToSendHeartbeat(input: {
  visibilityState: 'visible' | 'hidden';
  lastHeartbeatSentAtMs: number | null;
  nowMs: number;
  nextHeartbeatInMs: number;
}): boolean; // hidden → false; never sent → true; clock went backwards (nowMs < last) → true; else nowMs - last >= nextHeartbeatInMs
export function readNextHeartbeatDelay(
  response: PreviewHeartbeatResponseData | null
): number; // null or non-finite/non-number nextHeartbeatInMs → default; else max(value, 5_000)

// apps/web/features/playground/hooks/use-project-edit-turns.ts (new)
export function useProjectEditTurns(input: {
  projectId: string | null;
  onChatMessagesChange(
    update: (messages: PlaygroundChatMessage[]) => PlaygroundChatMessage[]
  ): void;
  onFilesReplaced(files: GeneratedCodeFile[]): void;
}): {
  submitChange(message: string): Promise<'started' | 'rejected'>;
  isSubmitting: boolean;
};

// apps/web/features/playground/hooks/use-project-preview-presence.ts (new)
export function useProjectPreviewPresence(input: {
  projectId: string | null;
}): {
  lastHeartbeat: PreviewHeartbeatResponseData | null;
  heartbeatError: string | null;
};
```

HTTP used (owned by specs 10/11/12): `POST /api/projects/:id/turns`,
`GET /api/projects/:id/events`, `GET /api/projects/:id/revisions/:revisionId`,
`POST /api/projects/:id/preview`, `POST /api/projects/:id/preview/heartbeat`.

## Changes

1. `apps/web/features/playground/utils/project-turn-chat.ts` (new) — reducer and
   failure-message helper above.
2. `apps/web/features/playground/utils/project-turn-chat.test.ts` (new).
3. `apps/web/features/playground/utils/preview-presence.ts` (new) — decision
   helpers above.
4. `apps/web/features/playground/utils/preview-presence.test.ts` (new).
5. `apps/web/features/playground/hooks/use-project-edit-turns.ts` (new) —
   `'use client'`.
   - `submitChange(message)`: Step 1 append user + `WORKING_ON_CHANGE_MESSAGE`;
     Step 2
     `fetchBackend(`/api/projects/${encodeURIComponent(projectId)}/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) })`;
     Step 3 non-2xx → append `describeCreateTurnFailure(status)`, return
     `'rejected'`; network error → same as non-2xx; else `'started'`.
     `isSubmitting` is true between steps 2 and 3.
   - Effect (when `projectId` set):
     `new EventSource(getBackendUrl(`/api/projects/${id}/events`), { withCredentials: true })`;
     `onmessage` → `JSON.parse` inside `try/catch` (bad JSON ignored) →
     `onChatMessagesChange((m) => applyProjectEventToChatMessages(m, event))`;
     on `revision_committed` → `fetchBackend` the revision →
     `onFilesReplaced(data.revision files)` (ignore failures with a console
     warning). Cleanup closes the source.
6. `apps/web/features/playground/hooks/use-project-preview-presence.ts` (new) —
   `'use client'`.
   - On mount (when `projectId` set): one `POST /api/projects/:id/preview`.
   - A 5-second ticker checks `decideWhetherToSendHeartbeat(...)` with
     `document.visibilityState` and `Date.now()`; when true,
     `POST …/preview/heartbeat`, store the response, update `nextHeartbeatInMs`
     via `readNextHeartbeatDelay`.
   - `visibilitychange` listener: on `visible`, reset `lastHeartbeatSentAtMs` to
     `null` so the next tick (run immediately) sends at once.
   - Errors set `heartbeatError` and never throw; cleanup removes the listener
     and clears the ticker.
7. `apps/web/features/playground/components/code-playground.tsx` — minimal
   edits:
   - `const projectId = codeGeneration?.projectId ?? null;`
   - Call both hooks; pass `setChatMessages` and the existing files setter
     (`setFiles` with `mergeTemplateAndGeneratedFiles(starterFiles, files)`, as
     used at `:787-790`).
   - `handleSubmitChatMessage`: if `projectId` → `void submitChange(value)` then
     clear the composer only when the result is `'started'`; else keep the
     current echo branch (R7).
   - Restore effect (`:530-541`): skip when `projectId` is set (the presence
     hook ensures instead).
   - Control-server heartbeat effect (`:550-584`): skip when `projectId` is set.
   - Disable the composer submit button while `isSubmitting`; show
     `heartbeatError` in the existing debug event list as a `warn` entry
     (loading/empty/error/success states: submitting = loading; no messages =
     existing welcome; error = assistant error message; success = turn
     messages).
8. `docs/learn/17-web-edit-and-presence-wiring.md` (new).

## Edge cases

- **E1** Empty / whitespace-only composer text → nothing sent (existing guard
  `:854-858`) (R1).
- **E2** Second submit while a turn runs → backend 409 → friendly message, text
  kept (R2).
- **E3** Same `turn_completed` event delivered twice after a reconnect → one
  chat message (stable ids) (R3).
- **E4** Malformed SSE data → ignored, stream keeps running (R3).
- **E5** Revision fetch fails → files unchanged, warning logged, chat still says
  the change is ready (R4).
- **E6** Tab hidden for 10 minutes → zero heartbeats; on return one immediate
  heartbeat (backend resumes the paused sandbox) (R6).
- **E7** Heartbeat response missing or `nextHeartbeatInMs` below 5 s → default /
  5 s floor (R6).
- **E8** Old generation without `projectId` → old restore + control-server
  heartbeat + echo composer (R7).

## Test plan

- **TP01** (R3, E3) Reducer: `turn_started`, `turn_completed` with a summary,
  then the same `turn_completed` again → two assistant messages, second
  completion ignored ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP02** (R3) Reducer: `turn_failed` → `The change failed: <message>`;
  `llm_delta` → same array returned ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP03** (R2, E2) `describeCreateTurnFailure(409)` → in-progress message;
  `500` → could-not-start message ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP04** (R1) Reducer is not used for the user's own submission: helper
  `buildOptimisticSubmissionMessages(message, now)` returns user message +
  `WORKING_ON_CHANGE_MESSAGE` with ids derived from the timestamp ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP05** (R6, E6) `decideWhetherToSendHeartbeat`: hidden → false; visible
  never sent → true; visible 29 s after last with 30 s interval → false; 30 s →
  true · `apps/web/features/playground/utils/preview-presence.test.ts`
- **TP06** (R6, E7) `readNextHeartbeatDelay(null)` → 30 000;
  `{ nextHeartbeatInMs: 1000 }` → 5 000; `{ nextHeartbeatInMs: 45000 }` → 45 000
  · `apps/web/features/playground/utils/preview-presence.test.ts`
- **TP07** (R4, R5, R7, E4, E5, E8) Pure helper
  `selectPlaygroundBackendMode(codeGeneration)` → `'project'` when `projectId`
  is set, `'legacy'` otherwise; `parseProjectStreamEventData('not json')` →
  `null` (used by both hooks and the component's branch) ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`

- **TP08** (R3, E4) `parseProjectStreamEventData` returns `null` for JSON that
  is not an event object: `'null'`, `'42'`, `'"hello"'`, `'[]'`, `'{}'`,
  `'{"type":123}'` ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP09** (R6, E7) `readNextHeartbeatDelay` with a missing, `NaN` or string
  `nextHeartbeatInMs` → 30 000; `0` and `-1` → 5 000 ·
  `apps/web/features/playground/utils/preview-presence.test.ts`
- **TP10** (R6) `decideWhetherToSendHeartbeat` when `nowMs` is earlier than
  `lastHeartbeatSentAtMs` (clock moved back) → true ·
  `apps/web/features/playground/utils/preview-presence.test.ts`
- **TP11** (R3) `turn_completed` with summary `''` or `'   '` → "Your change is
  ready." · `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP12** (R3, E3) the same `turn_failed` applied twice → one failure message,
  same array returned the second time ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP13** (R7, E8) `selectPlaygroundBackendMode` with `{ projectId: '' }` or
  `{ projectId: undefined }` → `'legacy'` ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`
- **TP14** (R2) `describeCreateTurnFailure` for `0` (network error), `401` and
  `4090` → could-not-start message; only exactly `409` → in-progress ·
  `apps/web/features/playground/utils/project-turn-chat.test.ts`

`buildOptimisticSubmissionMessages`, `selectPlaygroundBackendMode` and
`parseProjectStreamEventData` are small exported helpers in
`project-turn-chat.ts` so the branch logic is tested without rendering React.
The hooks and the component edits are verified manually (Verification) because
the repo has no React test setup and adding one is out of scope (no new
dependencies).

## Out of scope

- Mobile app wiring — later (mobile keeps the control-server heartbeat and
  WebSockets).
- Diff review view, revision history list, revert button — later frontend work
  (APIs exist from specs 10/11).
- Showing `llm_delta` live text for edits — later.
- Any backend change.

## Open questions

- **Q1** Should a hidden-but-playing tab (e.g. user watching the preview in
  another window) count as present? — default: no; visibility is the presence
  signal; the sandbox resumes within seconds on return — blocks: nothing.
- **Q2** Should the composer be disabled until the first generation completes
  (HEAD exists)? — default: no; the backend answers 409 with a clear message —
  blocks: nothing.

- **Q3** Shape of `buildOptimisticSubmissionMessages(message, now)`: `now` is a
  `Date`; both ids contain `now.getTime()` and differ; `createdAt` is
  `now.toISOString()`. Must two calls with the same `now` give distinct ids? —
  default: no (one submit per click; `isSubmitting` blocks a second) — blocks:
  nothing.
- **Q4** Should a `401` from creating a turn say "sign in again" instead of the
  generic message? — default: no, generic message (TP14) — blocks: nothing.
- **Q5** Input of `selectPlaygroundBackendMode`:
  `{ projectId?: string | null } | null | undefined` (a `CodeGeneration` fits) —
  default: as stated — blocks: nothing.

## Verification

```
bun test apps/web/features/playground
bunx turbo run check-types lint --filter=web
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-17 <base-sha>
```

Manual (after wave 1 is merged): open a project, type "make the hero darker",
watch the chat show "Applying your change…" then the summary and the file tree
update; switch tabs for 10 minutes and confirm in the backend logs that
heartbeats stopped; switch back and see the preview resume.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, and write it so a first-year student building their
first project can read it top to bottom. For this spec in particular:

- Keep the JSX change in `code-playground.tsx` to a few `if (projectId)`
  branches; do not restructure the component or add new UI components.
- All decisions (should I send a heartbeat? what message do I show?) live in the
  pure `utils/` functions with plain `if` statements; hooks only call them.
- No new state libraries, no custom event bus, no context providers.
- Long descriptive names (`useProjectPreviewPresence`,
  `applyProjectEventToChatMessages`, `decideWhetherToSendHeartbeat`).

## Learning note

Write `docs/learn/17-web-edit-and-presence-wiring.md`: how the browser tells the
backend "I am still here" (visibility + heartbeat timeline drawn in ASCII), how
`EventSource` reconnects and resumes with `Last-Event-ID`, how a chat message
travels from the composer to an edit turn and back as events, and how to try it
in the browser dev tools (Network tab, filter `heartbeat`, switch tabs).
