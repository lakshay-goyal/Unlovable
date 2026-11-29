# 07 — Edit and repair worker

Feature `001-architecture-revamp`, spec 07. After this spec a generated app can
be changed: "make the hero background darker" becomes a small set of edits, a
new immutable revision, and a fresh preview. A preview that fails to start
becomes a repair turn that goes through the same pipeline.

## 1. The problem

Before, the playground's "Ask for a change…" box only echoed the text back. The
only thing that ever changed code was the build-repair loop, which re-asked the
model for whole files with no streaming and no timeout, filled its 60 000
character budget with starter boilerplate in whatever order the files came, cut
files off in the middle, and wrote the result only into the sandbox — so the fix
was lost the next time the sandbox restarted.

## 2. The flow

```
codegen.edit / codegen.repair job
        │
        ▼
 mark turn running ── finished already? ──► skip (replay)
        │
 HEAD still the base revision? ── no ──► fail: conflict
        │
 load base files ─► context builder ─► providers (today: repository files)
        │                 │
        │                 └─ repo map + relevant files in full (never clipped)
        ▼
 model call (streamed; each delta ─► llm_delta event)
        │
 parse <edits> ─► apply pipeline (fallback ladder per failed file)
        │
 all files applied and something changed?
        ├── no ──► fail: edit_apply_failed / no_changes (nothing committed)
        ▼
 commit revision (server computes the diff) ─► transcript ─► turn completed
        │
        └─► enqueue preview.ensure for the new revision
```

## 3. Files in reading order

All under `apps/code-generation-worker/src/features/edits/`.

1. `context/context-source-provider.ts` — the `ContextSourceProvider` seam.
2. `context/relevance-scoring.ts` — scores files against the request.
3. `context/import-graph.ts` — which project files a file imports.
4. `context/repo-map.ts` — one line per file with its exported names.
5. `context/error-path-extraction.ts` — file paths named in error output.
6. `context/repository-files-context-provider.ts` — picks whole files to show.
7. `context/edit-context-builder.ts` — runs providers, builds the context.
8. `edit-prompts.ts` — every prompt the model sees, as named constants.
9. `edit-apply-pipeline.ts` — the fallback ladder.
10. `edit-turn-shared-steps.ts` — replay guard, HEAD check, history, model call,
    failure mapping.
11. `edit-turn-commit-steps.ts` — parse, apply, commit, transcript, preview.
12. `edit-job-processor.ts` / `repair-job-processor.ts` — the two short recipes.

## 4. What a SEARCH/REPLACE block is

The model does not resend whole files. It copies a few exact lines it wants to
change (SEARCH) and gives their replacement (REPLACE):

```
<edit path="src/components/hero.tsx" op="patch"><![CDATA[
<<<<<<< SEARCH
    <section className={cn('px-6 py-24 bg-white')}>
=======
    <section className={cn('relative px-6 py-24 bg-slate-900 text-white')}>
>>>>>>> REPLACE
]]></edit>
```

Small edits are cheap to generate and hard to get subtly wrong elsewhere in the
file. The stored `patch.diff` is **not** taken from the model: the revision
store computes it from the before and after files. The model can describe a
change; only the server can say exactly what changed.

## 5. The fallback ladder

```
exact ─► whitespace ─► fuzzy      (the matcher, spec 04; no model call)
   │ still failing
   ▼
self-correct call   (the model sees the file's full current content)
   │ still failing
   ▼
file-rewrite call   (the model returns the complete file)
   │ still failing
   ▼
file failed ─► whole turn fails with edit_apply_failed, nothing committed
```

Limits keep a confused model from looping: at most two extra calls per file, and
if more than `MAXIMUM_FILES_WITH_FALLBACK_CALLS = 5` files need the model, none
of them get calls. Cheap cases skip the model: creating a file that exists
becomes a rewrite, deleting a file that is already gone is ignored.

## 6. How the context builder picks files

1. Every message word of three or more letters that is not a stopword counts.
2. Each file scores: +100 named in the error (repair), +50 mentioned by name, +5
   per shared word (up to 40), +10 entry file (`src/App.tsx`, `app/page.tsx` …).
3. The three best files (plus error files) give +15 to files they import and
   files that import them.
4. Files are taken in order (error files first for a repair) while they fit the
   budget `editContextMaxCharacters`. A file that does not fit is **skipped,
   never cut**: half a file makes the model write SEARCH text that does not
   exist. Lock files never appear in full. Every file still appears in the repo
   map.

## 7. Context providers

A `ContextSourceProvider` has a name and one method, `collectContext(request)`,
returning snippets. A snippet with a `filePath` becomes an editable file; one
without becomes "Extra context". A future MCP or web-crawl provider is one new
class added to the list in `buildProductionEditDependencies` — nothing else
changes. A provider that throws is logged and skipped.

## 8. From a failing preview to a repair turn

The preview manager (spec 08) sees the start fail, creates a repair turn and
enqueues `codegen.repair` with the error text. The repair processor pulls the
project paths out of that text, puts those files first, uses
`REPAIR_SYSTEM_PROMPT`, commits a `repair` revision and enqueues a new preview.
The preview manager, not this worker, decides when to stop repairing.

## 9. Try it

```
bun test apps/code-generation-worker/src/features/edits
bunx turbo run check-types --filter=code-generation-worker
```

End-to-end needs specs 01–05, 08 and 11 merged: send "make the hero background
darker" to `POST /api/projects/:id/turns`, then read the diff with
`GET /api/projects/:id/revisions/:revisionId/diff`.

## 10. Glossary

- **Repository map** — one line per file with its exported names; shows the
  model the whole project cheaply.
- **Context budget** — the most characters of file content the prompt may hold.
- **Self-correct** — a second model call showing the exact file so it can copy
  SEARCH text correctly.
- **Atomic turn** — every proposed file applies and one revision is committed,
  or nothing is.
- **Provider** — one source of context (repository files today; MCP, web, skills
  later).
