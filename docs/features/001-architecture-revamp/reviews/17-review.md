# Review 17 — Web wiring for edits and presence

Base 347f6ea · files 8 (2 modified, 6 untracked) · tier light

## Findings

- **F1 · blocker · correctness · confirmed** (lead: R5 + § Decisions require
  preview state through `sandboxStatus`/`sandboxPreviewUrl`; nothing in project
  mode sets them)
  `apps/web/features/playground/components/code-playground.tsx:572` (with
  `hooks/use-project-edit-turns.ts:136-150`,
  `hooks/use-project-preview-presence.ts:40-50`) — intent: in project mode,
  ensure the project's single preview and show it in the preview pane, reusing
  the existing `sandboxStatus` / `sandboxPreviewUrl` setters (spec § Decisions).
  · failure: when a project generation is reopened in replay mode,
  `sandboxStatus` starts at `'creating'` and `sandboxPreviewUrl` at `null`
  (`:363-367`). `restore-preview` is now skipped (`:572`). The ensure response
  (`EnsurePreviewResponseData.preview.previewUrl`) is discarded
  (`use-project-preview-presence.ts:41-45`). `lastHeartbeat.preview` is never
  read by the component (`:422`). The project stream's `preview_status` /
  `preview_ready` / `preview_failed` events reach
  `applyProjectEventToChatMessages`, which returns them unchanged. So nothing
  ever sets the preview URL or status, and the preview pane stays on "creating"
  forever. Because `shouldConnectStream` (`:643-646`) waits for
  `sandboxStatus === 'ready'` in replay mode, the legacy codegen SSE also stays
  open for the whole session. After an edit, a new `preview_ready` URL (for
  example after a resume onto a new sandbox) is ignored too. · fix: add a pure
  helper in `utils/` (for example
  `applyProjectEventToPreviewState(state, event)`) that maps `preview_status` →
  status, `preview_ready` → `'ready'` + `previewUrl`, and `preview_failed` →
  `'failed'` + error, and test it. Let `useProjectEditTurns` take an
  `onPreviewStateChange` callback, or have the component subscribe. Seed the
  same state from the ensure and heartbeat `preview` summaries. Then the
  codegen-stream condition at `:643` settles once the project preview is ready.

- **F2 · blocker · correctness · confirmed** (lead: spec 10 E7 replays from
  `0-0` with no `Last-Event-ID`; `replaceFilesWithRevision` has no ordering or
  abort) `apps/web/features/playground/hooks/use-project-edit-turns.ts:147-148`
  (fetch at `:103-128`) — intent: when a revision is committed, show that
  revision's files (R4). · failure: a new `EventSource` has no `Last-Event-ID`,
  so spec 10 R9 replays the project stream from the beginning. A project with
  revisions r1…r5 sends five `revision_committed` events in a burst. Each one
  starts an independent `fetchBackend`, and whichever response resolves last
  calls `onFilesReplaced`. If r3's response arrives after r5's, the file tree
  shows r3 instead of HEAD. The same race happens live when two commits land
  close together. Also, cleanup (`:152-154`) only closes the source. A fetch
  still in flight after unmount or a `projectId` change still calls
  `onFilesReplacedRef.current`, which writes another project's files into the
  current view. · fix: track the highest `revisionNumber` you have applied or
  requested in a ref. Ignore events at or below it, and check it again before
  applying a response. Add a `cancelled` flag or an `AbortController` that the
  effect cleanup sets or aborts.

- **F3 · blocker · correctness · confirmed** (lead: replay interval at
  `code-playground.tsx:544` calls `setFiles` per chunk after revision fetch
  resolves)
  `apps/web/features/playground/components/code-playground.tsx:544-558` —
  intent: after an edit, the file tree shows the project's latest revision (R4).
  · failure: reopen a project that has had edits, in replay mode. The replay
  interval keeps calling
  `setFiles(mergeTemplateAndGeneratedFiles(starterFiles, parsed.files))` every
  180 ms from `initialCodeGeneration.artifactXml`, which is the create
  generation's XML, until all chunks are replayed. The revision fetches
  triggered by the replayed `revision_committed` events (F2) usually finish
  before the replay does. The replay's last `setFiles` then overwrites them, so
  the tree ends up showing generation 1's files rather than HEAD, while the chat
  says the later changes are ready. · fix: in project mode, either skip the XML
  replay and load HEAD through the revisions API, or have the replay interval
  stop writing `files` once a revision has been applied (for example a
  `revisionAppliedRef` checked inside the interval).

- **F4 · minor · correctness**
  `apps/web/features/playground/components/code-playground.tsx:902-905` —
  intent: clear the composer once the turn has started (R1). · failure: the
  composer stays editable while `isSubmitting` is true (only the button is
  disabled). If the user starts typing the next request during the POST,
  `setComposerValue('')` runs after the await and erases that new text. · fix:
  `setComposerValue((current) => (current.trim() === value ? '' : current))`.

- **F5 · minor · repo-rule** `apps/web/next-env.d.ts:3` — intent: none (this
  file is generated). · failure: the diff switches
  `./.next/dev/types/routes.d.ts` to `./.next/types/routes.d.ts`. This is Next
  typegen churn from running `next typegen`/`build` rather than `next dev`. It
  is not part of this spec and would flip back on the next `next dev`. · fix:
  `git checkout 347f6ea -- apps/web/next-env.d.ts` before committing.

## Checked and fine

- Spec coverage: R1, R2, R3 (turn messages), R6 and R7 are wired. TP01–TP14 all
  exist in `project-turn-chat.test.ts` / `preview-presence.test.ts`;
  `bun test apps/web/features/playground/utils` gives 33 pass / 0 fail, matching
  the manifest. Nothing out of scope was built. The R4/R5 gaps are F1–F3.
- Layers: hooks only do wiring, and decisions sit in pure `utils/`. Backend
  calls go through `fetchBackend` / `getBackendUrl`, and types come from
  `@repo/shared-types`.
- Errors and validation: the SSE JSON is parsed in a guarded
  `parseProjectStreamEventData`. Failed turn creation, failed revision fetches
  and failed heartbeats are caught and shown or logged, never thrown.
- Security and tenancy: `withCredentials: true` on the EventSource, cookies via
  `fetchBackend`, ids are `encodeURIComponent`-escaped, and no secrets are
  added.
- Data: not applicable (no schema, queue or query changes).
- Tests: names describe scenarios, there are no assertions on mock calls and no
  skip/only. Leaving the hooks without tests is a deliberate spec decision (no
  React test setup).
- Blast radius: the new modules have no external importers. The legacy path (no
  `projectId`) keeps the echo composer, `restore-preview` and the control-server
  heartbeat. The effects add `projectId` to their deps, which is `null` for
  legacy, so behaviour does not change. Presence-hook cleanup clears the ticker
  and removes the `visibilitychange` listener. The edit-turns hook closes its
  EventSource, and callback refs prevent reopening it on every render.
  `check-types --filter=web` passes.
- Repo checks: `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` prints `OK`
  (covers untracked files).

## Fixes

- **F1** → fixed in
  `apps/web/features/playground/utils/project-preview-state.ts`
  (`previewPatchFromProjectEvent`, `previewPatchFromSummary`). The pane state is
  wired at `components/code-playground.tsx:444` (`applyPreviewPatch` feeds
  `sandboxStatus`/`sandboxPreviewUrl`/`sandboxError`). Stream events come from
  `hooks/use-project-edit-turns.ts:187`; the ensure and heartbeat `preview`
  summaries come from `hooks/use-project-preview-presence.ts:63,90`. The legacy
  codegen SSE no longer opens for a reopened project generation
  (`utils/codegen-stream.ts` `shouldConnectCodegenStream`, used at
  `code-playground.tsx:688`). (tests: `utils/project-preview-state.test.ts` —
  "project stream preview events update the preview pane", "ensure and heartbeat
  preview summaries seed the preview pane";
  `utils/codegen-stream.test.ts::a reopened project generation does not open the legacy stream at all`)
- **F2** → fixed in `utils/revision-load-tracker.ts`
  (`createRevisionLoadTracker`), used at
  `hooks/use-project-edit-turns.ts:112-152,192`. A revision is fetched only if
  its number is above the highest one already requested. The previous fetch is
  aborted through an `AbortController`. A response is applied only if it is
  still the newest. Cleanup cancels the tracker and aborts the in-flight fetch.
  (tests:
  `utils/revision-load-tracker.test.ts::a replayed burst r1..r5 whose r3 response lands last still shows r5`,
  `::after cleanup an in-flight response is not applied to the view`,
  `::an older revision_committed after a newer one is not fetched`)
- **F3** → fixed in `utils/codegen-stream.ts` (`shouldApplyGenerationXmlFiles`).
  `code-playground.tsx:417-442` records the applied revision number in
  `appliedRevisionNumberRef`. All writes of generation-XML files (replay
  interval, the replay reset, legacy `xml_chunk`, legacy `completed`) go through
  `applyGenerationXmlFiles`, which skips the write once a revision is shown.
  (test:
  `utils/codegen-stream.test.ts::replay chunks after HEAD revision files loaded leave the file tree alone`)
- **F4** → fixed in `utils/composer.ts` (`clearComposerIfUnchanged`), used at
  `code-playground.tsx:956`. (test:
  `utils/composer.test.ts::keeps text the user typed while the request was in flight`)
- **F5** → fixed: reverted `apps/web/next-env.d.ts` to 347f6ea. Note:
  `check-types --filter=web` runs `next typegen`, which rewrites the file again,
  so it was reverted after the checks as well. Re-check it before committing.
- Docs: `docs/learn/17-web-edit-and-presence-wiring.md` now covers preview
  events/summaries, revision ordering, the replay guard and the composer rule.
- Verify: `bun test apps/web/features/playground` 57 pass / 0 fail (33
  existing + 24 new; new files were red first with missing modules).
  `bunx turbo run check-types lint --filter=web` pass. `prettier --check` on
  touched files pass. `repo-checks.sh <wt> 347f6ea` OK. The hooks have no tests
  (no React test setup), so the hook and component wiring was checked by types
  and lint only, not in a browser.
