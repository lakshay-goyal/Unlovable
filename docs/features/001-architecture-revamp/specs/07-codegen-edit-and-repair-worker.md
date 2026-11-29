# Spec 07 — Edit and repair worker

Feature: 001-architecture-revamp · Task: T07 · Tier: deep · P: P4,P5,P8 ·
Depends: T00

## Problem

There is no way to change a generated app. The playground's "Ask for a change…"
composer only echoes the user's text on the client
(`apps/web/features/playground/components/code-playground.tsx:1164`), approving
a plan again returns the existing generation
(`apps/backend/src/modules/plans/controllers/plans.controller.ts:397-436`), and
no queue, prompt or worker exists for follow-up edits. The only "edit" today is
the build-repair loop, which re-asks the model for whole files without streaming
or timeouts
(`apps/code-generation-worker/src/features/code-generation/sandbox-preview-runner.ts:521-614`),
fills its 60 000-character budget with starter boilerplate in insertion order
and clips files mid-content (`:521-531`), and writes the result only into the
sandbox (`:607`).

When this task is done, `codegen.edit` and `codegen.repair` jobs (routed by spec
00's `routeCodegenJobToProcessor`) are handled by two processors in
`apps/code-generation-worker/src/features/edits/`. Each loads the base revision,
builds a small, relevant, never-clipped context through `ContextSourceProvider`s
(the seam for future MCP / web-crawl / skill providers), asks the model for
SEARCH/REPLACE edits, applies them with a fallback ladder (self-correct, then
single-file rewrite), commits a new immutable revision with a server-computed
diff, records a transcript, and asks the preview manager to show the new HEAD.
Repairs use the same pipeline with context taken from the error text.

## Requirements

- **R1** (P4) When a `codegen.edit` job arrives for a queued or running turn,
  the edit processor shall load the base revision's files, build the edit
  context, call the model with `EDIT_SYSTEM_PROMPT`, apply the returned edits,
  commit a revision with `source: 'edit'` and `parentRevisionId` equal to the
  base revision, and mark the turn `completed` with the revision id and the
  model's summary.
- **R2** (P4) When a job arrives for a turn that is already finished, the edit
  and repair processors shall log `codegen.edit.replay_skipped` and do nothing
  else; if the turn does not exist they shall throw `PermanentJobFailure`.
- **R3** (P4) If the project's HEAD is not the job's `baseRevisionId` when the
  job starts, then the processor shall fail the turn with reason `conflict` and
  the message `The project changed while this request was waiting.`
- **R4** (P8) The edit context builder shall collect context only through
  `ContextSourceProvider` objects; this spec ships exactly one,
  `RepositoryFilesContextProvider`.
- **R5** (P4) The repository-files provider shall rank files by relevance to the
  message (path or name mentioned, shared words, entry-file bonus, import
  neighbours), include ranked files in full until `editContextMaxCharacters` is
  reached, never include a partial file, and list every file in a repository map
  line with its exported names.
- **R6** (P5) The edit prompt shall include the last `editThreadHistoryTurns`
  turns of the thread (excluding the current one), oldest first, each with its
  kind, status, user message and assistant summary or error.
- **R7** (P4) While the model streams, the processor shall publish each delta as
  a project `llm_delta` event with an increasing `chunkIndex`.
- **R8** (P4) If the parsed reply contains no edit, then the processor shall
  fail the turn with reason `no_changes` and the message
  `The model did not propose any change.`; parser problems shall be published as
  `stage_log` warnings.
- **R9** (P4) If an edit for a file fails to apply because its SEARCH text was
  not found or was ambiguous, then the apply pipeline shall make one
  self-correct model call for that file with its full current content and retry,
  and, if that also fails, one file-rewrite model call asking for the complete
  file, and retry.
- **R10** (P4) If any file still fails after its fallbacks, or more than
  `MAXIMUM_FILES_WITH_FALLBACK_CALLS` files need fallbacks, then the processor
  shall fail the whole turn with reason `edit_apply_failed`, commit nothing, and
  publish `edit_failed` for each failed path.
- **R11** (P4) The processor shall publish one `edit_applied` event per changed
  path with the strategy that worked (`exact`, `whitespace`, `fuzzy`,
  `self_correct`, `file_rewrite`, `create` or `delete`).
- **R12** (P4) If applying the edits leaves every file unchanged, then the
  processor shall fail the turn with reason `no_changes` without committing.
- **R13** (P5) After a successful commit the processor shall save a turn
  transcript XML (context paths, raw model output, per-file outcomes; failure to
  save is logged, not fatal), publish `revision_committed` and `turn_completed`,
  and enqueue `preview.ensure` with the new revision id, reason
  `revision_committed` and `triggeredByTurnId` set to the turn.
- **R14** (P4) When a `codegen.repair` job arrives, the repair processor shall
  put the files named in `errorText` (and their import neighbours) first in the
  context, use `REPAIR_SYSTEM_PROMPT`, commit with `source: 'repair'`, and
  enqueue `preview.ensure` with `triggeredByTurnId` set to the repair turn.
- **R15** (P4) If the model call fails or the commit conflicts, then the
  processors shall fail the turn with `llm_timeout`, `llm_truncated`,
  `llm_provider_error` or `conflict`, publish `turn_failed`, and not rethrow;
  any other unexpected error shall be rethrown so the queue retries the job.
- **R16** (P4) If enqueueing the preview job fails, then the processor shall log
  `codegen.edit.preview_enqueue_failed` and still finish the turn successfully
  (decisions D7).

## Decisions

- SEARCH/REPLACE is the model's edit format; the stored `patch.diff` is computed
  by the revision store from the before/after files — decisions D10,
  architecture doc § Diff-based updates.
- A turn is atomic: either every proposed file applies (directly or after
  fallbacks) and one revision is committed, or nothing is committed. A
  half-applied change would leave HEAD in a state the user never asked for.
- Fallbacks are per file and bounded: at most two extra model calls per failed
  file and at most `MAXIMUM_FILES_WITH_FALLBACK_CALLS = 5` files with fallbacks
  per turn, so a confused model cannot loop.
- Cheap failures skip the model: `file_already_exists` on `create` is applied as
  a rewrite without a model call; `delete` of a missing file is ignored with a
  `stage_log`; `invalid_path` fails at once; `file_missing` on `patch` goes
  straight to the file-rewrite call (which creates the file).
- Context engineering follows doc § Context engineering without embeddings: repo
  map + keyword relevance + import neighbours + budget, never clipped. Embedding
  retrieval, MCP, web crawling and skills are future `ContextSourceProvider`s
  (decisions D13).
- Thread memory = the last N turns (decisions OPEN item "Thread memory", default
  last 6).
- `parseEditsXml` (spec 02), `applyFileEditsToFiles` (spec 04),
  `createRevisionStoreFromEnvironment` (spec 03),
  `createOpenRouterLlmStreamClient` (spec 05) and `RedisStreamJobQueue`
  (spec 01) are injected; tests use small helpers in `__test-helpers__/` —
  workflow "Wave-1 rules".
- The repair processor does **not** decide whether another repair may run after
  this one; the preview manager (spec 08) counts `repairAttempt` and stops at
  `previewMaxRepairAttempts`.
- Prompts put stable content first (system prompt, repository map, files) and
  the variable request last, so provider prompt caching can reuse the prefix in
  long edit sessions.

## Contracts

Shared shapes from spec 00: `CodegenEditJobPayload`, `CodegenRepairJobPayload`,
`JobHandlerContext`, `PermanentJobFailure`, `TurnRepository`/`TurnRecord`,
`RevisionStore`/`RevisionFile`/`RevisionConflictError`, `FileEdit`,
`ParsedEditsResponse`, `ApplyFileEditsResult`, `FileEditOutcome`,
`TurnTranscriptXmlInput`,
`LlmStreamClient`/`LlmChatRequest`/`LlmCallFailedError`, `ProjectStreamEvent`,
`EditApplyStrategy`, `createWorkerEventPublisher`, `buildPreviewEnsureJobId`,
`PREVIEW_ENSURE_DEDUPLICATE_SECONDS`, `serviceConfiguration`. This spec adds:

```ts
// features/edits/context/context-source-provider.ts
export type EditContextRequest = {
  projectId: string;
  turnId: string;
  techStack: TechStack;
  userMessage: string;
  files: RevisionFile[]; // every file of the base revision
  focusPaths: string[]; // repair: paths named in the error text; edit: []
  maxCharacters: number; // serviceConfiguration.editContextMaxCharacters
};
export type ContextSnippet = {
  sourceName: string; // e.g. 'repository-files'
  title: string; // shown as a heading in the prompt
  text: string; // full text, never clipped
  filePath: string | null; // non-null when the snippet is an editable file
};
/** The seam for future context sources (MCP servers, web crawling, skills). */
export interface ContextSourceProvider {
  readonly providerName: string;
  collectContext(request: EditContextRequest): Promise<ContextSnippet[]>;
}

// features/edits/context/relevance-scoring.ts
export const MINIMUM_MESSAGE_WORD_LENGTH = 3;
export const PATH_MENTION_SCORE = 50;
export const SHARED_WORD_SCORE = 5;
export const SHARED_WORD_SCORE_CAP = 40;
export const ENTRY_FILE_SCORE = 10;
export const IMPORT_NEIGHBOUR_SCORE = 15;
export const FOCUS_PATH_SCORE = 100;
export const ENTRY_FILE_PATHS = [
  'app/page.tsx',
  'app/layout.tsx',
  'src/App.tsx',
  'src/main.tsx',
];
export const COMMON_ENGLISH_STOPWORDS: ReadonlySet<string>; // the, and, for, with, make, add, change, please, can, you, this, that, into, from, page, should, would, like, want …
export type ScoredFile = { path: string; score: number; reasons: string[] };
export function extractMeaningfulWordsFromMessage(message: string): string[];
export function scoreFilesByRelevanceToMessage(input: {
  files: RevisionFile[];
  userMessage: string;
  focusPaths: string[];
}): ScoredFile[]; // sorted by score desc, then path asc

// features/edits/context/import-graph.ts
export function findRelativeImportsInFile(input: {
  filePath: string;
  content: string;
  knownPaths: ReadonlySet<string>;
}): string[];
// resolves './x', '../x' and '@/x' (alias for the app root) by trying '', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts'

// features/edits/context/repo-map.ts
export const EXPORTED_NAME_PATTERN =
  /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|type|interface|enum)\s+(\w+)/g;
export function buildRepositoryMapText(files: RevisionFile[]): string;
// one line per file, sorted: "app/page.tsx — exports: Page" or "lib/utils.ts — exports: cn" or "public/robots.txt"

// features/edits/context/error-path-extraction.ts
export const ERROR_FILE_PATH_PATTERN =
  /(?:\/home\/user\/app\/|\.\/)?((?:[\w@.-]+\/)*[\w@.-]+\.(?:tsx|ts|jsx|js|mjs|cjs|css|json))(?::\d+(?::\d+)?|\(\d+,\d+\))?/g;
export function extractKnownFilePathsFromErrorText(input: {
  errorText: string;
  knownPaths: ReadonlySet<string>;
  appDirectory: string | null;
}): string[]; // unique, in order of first mention

// features/edits/context/repository-files-context-provider.ts
export const MAXIMUM_SINGLE_EDITABLE_FILE_CHARACTERS = 40_000;
export const FILES_NEVER_SHOWN_IN_FULL = [
  'bun.lock',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
];
export class RepositoryFilesContextProvider implements ContextSourceProvider {
  readonly providerName = 'repository-files';
}

// features/edits/context/edit-context-builder.ts
export type EditContext = {
  repositoryMapText: string;
  editableFiles: RevisionFile[];
  extraSnippets: ContextSnippet[];
  contextFilePaths: string[];
  usedCharacters: number;
};
export class EditContextBuilder {
  constructor(providers: ContextSourceProvider[]);
  buildEditContext(request: EditContextRequest): Promise<EditContext>;
}

// features/edits/edit-prompts.ts
export const EDIT_PROMPT_VERSION = 'edit@1';
export const REPAIR_PROMPT_VERSION = 'repair@1';
export const EDIT_CONTINUATION_BOUNDARY_TAG = '</edit>';
export const REPAIR_ERROR_TEXT_MAX_CHARACTERS = 6_000;
export const EDIT_SYSTEM_PROMPT: string;
export const REPAIR_SYSTEM_PROMPT: string;
export const SELF_CORRECT_INSTRUCTIONS: string;
export const FILE_REWRITE_INSTRUCTIONS: string;
export function buildEditUserMessage(input: {
  baseRevisionId: string;
  context: EditContext;
  historyText: string;
  userMessage: string;
}): string;
export function buildRepairUserMessage(input: {
  baseRevisionId: string;
  context: EditContext;
  previousChangeMessage: string | null;
  errorText: string;
}): string;
export function buildSelfCorrectUserMessage(input: {
  baseRevisionId: string;
  filePath: string;
  currentContent: string;
  failedEdit: FileEdit;
  failureReason: string;
}): string;
export function buildFileRewriteUserMessage(input: {
  baseRevisionId: string;
  filePath: string;
  currentContent: string | null;
  failedEdit: FileEdit;
  userMessage: string;
}): string;
export function buildThreadHistoryText(turns: TurnRecord[]): string;

// features/edits/edit-apply-pipeline.ts
export const MAXIMUM_FILES_WITH_FALLBACK_CALLS = 5;
export type FileApplyResult =
  | {
      path: string;
      status: 'applied';
      strategy: EditApplyStrategy;
      changed: boolean;
    }
  | { path: string; status: 'failed'; reason: string };
export type EditApplyPipelineResult = {
  files: RevisionFile[];
  fileResults: FileApplyResult[];
  fallbackCallsMade: number;
};
export type EditApplyPipelineDependencies = {
  applyEdits: (input: {
    baseFiles: RevisionFile[];
    edits: FileEdit[];
    fuzzyMinimumSimilarity: number;
  }) => ApplyFileEditsResult;
  parseEdits: (xml: string) => ParsedEditsResponse;
  llmStreamClient: LlmStreamClient;
  fuzzyMinimumSimilarity: number;
  model: string;
  fallbackModel: string | null;
};
export class EditApplyPipeline {
  constructor(dependencies: EditApplyPipelineDependencies);
  applyEditsWithFallbacks(input: {
    baseFiles: RevisionFile[];
    edits: FileEdit[];
    baseRevisionId: string;
    userMessage: string;
    turnId: string;
    systemPrompt: string;
  }): Promise<EditApplyPipelineResult>;
}

// features/edits/edit-turn-shared-steps.ts  (used by both processors)
export class EditApplyFailedError extends Error {} // message lists failed paths
export class NoChangesProposedError extends Error {}
export function mapEditJobErrorToTurnFailure(
  error: unknown
): { reason: TurnFailureReason; message: string } | null; // null = rethrow
export function listChangedPathsBetweenFileSets(
  baseFiles: RevisionFile[],
  nextFiles: RevisionFile[]
): string[];

// features/edits/edit-job-processor.ts
export type EditTurnJobProcessorDependencies = {
  turnRepository: TurnRepository;
  revisionStore: RevisionStore;
  llmStreamClient: LlmStreamClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: ReturnType<typeof createWorkerEventPublisher>;
  contextBuilder: EditContextBuilder;
  applyPipeline: EditApplyPipeline;
  parseEdits: (xml: string) => ParsedEditsResponse;
  serializeTranscript: (input: TurnTranscriptXmlInput) => string;
  configuration: Pick<
    ServiceConfiguration,
    | 'editModel'
    | 'fallbackModel'
    | 'codegenTemperature'
    | 'editContextMaxCharacters'
    | 'editThreadHistoryTurns'
  >;
  clock: Clock;
};
export class EditTurnJobProcessor {
  constructor(d: EditTurnJobProcessorDependencies);
  processEditJob(
    payload: CodegenEditJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
}
export async function processEditJob(
  payload: CodegenEditJobPayload,
  context: JobHandlerContext
): Promise<void>; // replaces the spec 00 stub

// features/edits/repair-job-processor.ts
export class RepairTurnJobProcessor {
  constructor(d: EditTurnJobProcessorDependencies);
  processRepairJob(
    payload: CodegenRepairJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
}
export async function processRepairJob(
  payload: CodegenRepairJobPayload,
  context: JobHandlerContext
): Promise<void>; // replaces the spec 00 stub
```

### Prompt text

`EDIT_SYSTEM_PROMPT` (store verbatim as a template literal):

```
You are the editing engine of an app builder. You change an existing React or Next.js app by returning small, exact edits.

Return ONLY one XML document, with no prose and no markdown fences, in this shape:
<edits base="BASE_REVISION_ID">
  <summary><![CDATA[One or two sentences describing what you changed, for the user.]]></summary>
  <edit path="relative/path.tsx" op="patch"><![CDATA[
<<<<<<< SEARCH
exact lines copied from the current file
=======
the lines that replace them
>>>>>>> REPLACE
]]></edit>
</edits>

Rules for edits:
- op="patch" changes an existing file. Each SEARCH section must be copied exactly from the file shown to you, including indentation and spacing. Keep each SEARCH short (usually 1 to 8 lines) but unique in the file. One <edit> may hold several SEARCH/REPLACE blocks; they are applied from top to bottom.
- op="create" adds a new file. Put the complete file content in the CDATA, with no SEARCH/REPLACE markers.
- op="rewrite" replaces a whole existing file. Use it only when most of the file changes.
- op="delete" removes a file. Leave the CDATA empty.
- Only patch files whose full content is shown under "Files you can edit". Other files are listed in the repository map; if you must change one of them, use op="rewrite" with its complete new content.
- If any file content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.
- Change only what the request needs. Do not rename things, reformat code or remove features the user did not ask about.
- Style with Tailwind CSS classes and the theme's design tokens (for example bg-primary, text-foreground) instead of raw hex colours.
- Keep the app frontend-only: no databases, no ORMs, no external persistence. Use in-memory state or static data.
```

`REPAIR_SYSTEM_PROMPT` = `EDIT_SYSTEM_PROMPT` with the first paragraph replaced
by:
`You are the repair engine of an app builder. The app below failed to start or threw an error in its preview. Fix only the reported error with the smallest possible change. Do not add features.`

`SELF_CORRECT_INSTRUCTIONS`:
`Your previous edit for FILE_PATH could not be applied because REASON. Below is the exact current content of that file and your previous edit. Return an <edits> document with exactly one <edit> for FILE_PATH. Copy every SEARCH section character for character from the current content.`

`FILE_REWRITE_INSTRUCTIONS`:
`Your edits for FILE_PATH could not be applied. Return an <edits> document with exactly one <edit path="FILE_PATH" op="rewrite"> whose CDATA holds the complete new content of the file, with the intended change applied.`

`buildEditUserMessage` sections, in this order (stable parts first):
`## Base revision` (id) →
`## Repository map (every file; only the files below are shown in full)` →
`## Files you can edit` (each as `--- file: <path> ---` / content /
`--- end of file: <path> ---`) → `## Extra context` (only when `extraSnippets`
is non-empty: `### <title> (from <sourceName>)` + text) →
`## Recent conversation` (`buildThreadHistoryText`, or `No earlier changes.`) →
`## Request` (the user message). `buildRepairUserMessage` uses the same file
sections, then `## The change that caused the error` (parent turn message or
`Unknown.`), then `## Error output` (the last `REPAIR_ERROR_TEXT_MAX_CHARACTERS`
characters of `errorText`).

`buildThreadHistoryText(turns)` (turns already oldest first): one line per turn,
`#<n> [<kind>, <status>] User: <userMessage> | Result: <assistantSummary ?? errorMessage ?? 'no summary'>`,
each message cut to 300 characters with `…` (history is a summary, not editable
code, so shortening is allowed).

### Events and jobs

| When                        | Event (project stream)                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| start                       | `turn_started { projectId, turnId, kind: 'edit' or 'repair' }`                                                                                         |
| each delta (main call only) | `llm_delta { projectId, turnId, chunkIndex, delta }`                                                                                                   |
| parser problem              | `stage_log { turnId, stage: 'edits.parse.problem', level: 'warn', message: <problem> }`                                                                |
| fallback call               | `stage_log { turnId, stage: 'edits.fallback.self_correct' or 'edits.fallback.file_rewrite', level: 'info', message: 'Retrying the edit for <path>.' }` |
| per changed path            | `edit_applied { projectId, turnId, path, strategy }`                                                                                                   |
| per failed path             | `edit_failed { projectId, turnId, path, reason }`                                                                                                      |
| committed                   | `revision_committed { …, source: 'edit' or 'repair', changedPaths }` then `turn_completed { revisionId, summary }`                                     |
| failed                      | `turn_failed { reason, message }`                                                                                                                      |

Preview job after commit
(`deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS`):
`{ jobId: buildPreviewEnsureJobId(projectId, revisionId), payload: { kind: 'preview.ensure', projectId, userId, revisionId, triggeredByTurnId: turnId, reason: 'revision_committed' } }`.

LLM requests: main edit
`{ purpose: 'edit', promptVersion: EDIT_PROMPT_VERSION, model: editModel, continuationBoundaryTag: '</edit>' }`;
main repair
`{ purpose: 'repair', promptVersion: REPAIR_PROMPT_VERSION, model: editModel, continuationBoundaryTag: '</edit>' }`;
self-correct
`{ purpose: 'edit_self_correct', promptVersion: 'edit-self-correct@1' }`;
rewrite
`{ purpose: 'edit_file_rewrite', promptVersion: 'edit-file-rewrite@1' }`; all
with `temperature: codegenTemperature`, `fallbackModel`, `turnId`,
`codeGenerationId: null`, `maxOutputTokens: null`.

Log stages: `codegen.edit.start`, `codegen.edit.replay_skipped`,
`codegen.edit.context.built` (`editableFiles`, `usedCharacters`,
`repositoryFiles`), `codegen.edit.applied` (`changedFiles`,
`fallbackCallsMade`), `codegen.edit.committed` (`revisionId`,
`wasAlreadyCommitted`), `codegen.edit.transcript.save_failed`,
`codegen.edit.preview_enqueue_failed`, `codegen.edit.failed` (`reason`), and the
same names with `repair` for the repair processor. Fields: ids and counts only.

## Changes

1. `apps/code-generation-worker/src/features/edits/context/context-source-provider.ts`
   (new) — types and interface.
2. `apps/code-generation-worker/src/features/edits/context/relevance-scoring.ts`
   (new) — scoring. Algorithm:
   `words = extractMeaningfulWordsFromMessage(message)` (lowercase, split on
   `/[^a-z0-9]+/`, keep length ≥ 3, drop stopwords, unique). For each file:
   `score = 0`; if `focusPaths` has it → `+FOCUS_PATH_SCORE`; if the lowercased
   message contains the lowercased full path, or the basename with extension, or
   the basename without extension when it has ≥ 4 characters →
   `+PATH_MENTION_SCORE`; `fileWords` = lowercased words of path and content
   split the same way; `+SHARED_WORD_SCORE` per message word in `fileWords`,
   capped at `SHARED_WORD_SCORE_CAP`; if in `ENTRY_FILE_PATHS` →
   `+ENTRY_FILE_SCORE`. Then take the three highest-scoring files with score > 0
   (plus every focus path): each file they import, and each file importing them
   (via `findRelativeImportsInFile`), gets `+IMPORT_NEIGHBOUR_SCORE` once.
   Record a human-readable `reasons` entry for every bonus.
3. `apps/code-generation-worker/src/features/edits/context/import-graph.ts`
   (new) — relative import resolution per Contracts; import pattern
   `/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g`.
4. `apps/code-generation-worker/src/features/edits/context/repo-map.ts` (new) —
   repository map text.
5. `apps/code-generation-worker/src/features/edits/context/error-path-extraction.ts`
   (new) — strip `appDirectory + '/'` and leading `./`, normalise backslashes,
   keep only paths in `knownPaths`.
6. `apps/code-generation-worker/src/features/edits/context/repository-files-context-provider.ts`
   (new) — `collectContext`: score files; walk them in score order, skipping
   files with score 0, files in `FILES_NEVER_SHOWN_IN_FULL`, and files longer
   than `MAXIMUM_SINGLE_EDITABLE_FILE_CHARACTERS`; include a file only if
   `usedCharacters + file.content.length <= request.maxCharacters - repositoryMapLength`,
   otherwise skip it and try the next (never clip). If no file scored above 0,
   fall back to the entry files that exist. Each included file becomes a snippet
   `{ sourceName: 'repository-files', title: path, text: content, filePath: path }`.
7. `apps/code-generation-worker/src/features/edits/context/edit-context-builder.ts`
   (new) — runs every provider in order (one after another, not in parallel, so
   the budget is easy to follow); snippets with `filePath` become
   `editableFiles`; others become `extraSnippets`;
   `repositoryMapText = buildRepositoryMapText(request.files)`; a provider that
   throws is logged (`codegen.edit.context.provider_failed`, `providerName`) and
   skipped.
8. `apps/code-generation-worker/src/features/edits/edit-prompts.ts` (new) —
   prompt constants and builders per Contracts.
9. `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.ts` (new)
   — algorithm below.
10. `apps/code-generation-worker/src/features/edits/edit-turn-shared-steps.ts`
    (new) — error classes, `mapEditJobErrorToTurnFailure`,
    `listChangedPathsBetweenFileSets`, plus shared helpers used by both
    processors: `markTurnRunningOrSkipReplay`,
    `assertProjectHeadIsStillTheBaseRevision`, `loadThreadHistoryTurns`,
    `streamEditReplyFromModel`, `commitRevisionAndAnnounce`,
    `failTurnWithReason`, `enqueuePreviewForNewRevisionSafely`.
11. `apps/code-generation-worker/src/features/edits/edit-job-processor.ts` —
    replace the spec 00 stub with `EditTurnJobProcessor` and `processEditJob`.
12. `apps/code-generation-worker/src/features/edits/repair-job-processor.ts` —
    replace the spec 00 stub with `RepairTurnJobProcessor` and
    `processRepairJob`.
13. `apps/code-generation-worker/src/features/edits/__fixtures__/` (new) —
    `hero-dark-edit-reply.xml` (two patches + one create),
    `ambiguous-search-reply.xml`, `self-correct-reply.xml`,
    `file-rewrite-reply.xml`, `no-edits-reply.xml`, `repair-reply.xml`,
    `next-build-error.txt` (real Next.js error output naming
    `./app/page.tsx:12:5`), `vite-error.txt`, `base-app-files.json` (a small
    Vite app of ~8 files).
14. `apps/code-generation-worker/src/features/edits/__test-helpers__/` (new) —
    `exact-match-edit-applier.ts` (test-only `applyEdits`: exact match only,
    per-file atomic, returns `ApplyFileEditsResult`), `fixture-edits-parser.ts`
    (test-only `parseEdits` for the fixtures above), `edit-test-setup.ts` (wires
    processors to spec 00 fakes and returns them).
15. Tests (new): `context/relevance-scoring.test.ts`,
    `context/import-graph.test.ts`, `context/repo-map.test.ts`,
    `context/error-path-extraction.test.ts`,
    `context/repository-files-context-provider.test.ts`,
    `context/edit-context-builder.test.ts`, `edit-prompts.test.ts`,
    `edit-apply-pipeline.test.ts`, `edit-job-processor.test.ts`,
    `repair-job-processor.test.ts`.
16. `docs/learn/07-codegen-edit-and-repair-worker.md` (new) — learning note.

### `EditApplyPipeline.applyEditsWithFallbacks` algorithm

```
Step 1  firstResult = applyEdits({ baseFiles, edits, fuzzyMinimumSimilarity })
        workingFiles = firstResult.files            // successful files already applied
        record an 'applied' FileApplyResult for every applied outcome
          (strategy: exact|whitespace|fuzzy as given; 'create' → 'create'; 'rewrite' → 'file_rewrite'; 'delete' → 'delete')
Step 2  failedOutcomes = outcomes with status 'failed'
        if failedOutcomes.length > MAXIMUM_FILES_WITH_FALLBACK_CALLS → mark them all failed; return
Step 3  for each failed outcome (one at a time, in path order):
          failedEdit = the edit for that path
          reason 'invalid_path'         → failed, no model call
          reason 'file_already_exists'  → applyEdits(workingFiles, [{ operation: 'rewrite', path, content }]) → strategy 'file_rewrite'
          reason 'file_missing' + delete → applied, strategy 'delete', changed false (stage_log 'edits.delete.already_missing')
          reason 'file_missing' + patch → go to Step 3b (rewrite creates the file)
          reason 'search_not_found' | 'search_ambiguous' → Step 3a, then 3b if still failing
  3a self-correct: one LLM call (systemPrompt + buildSelfCorrectUserMessage with the file's current content)
        parsed = parseEdits(text); keep only edits whose path equals this path
        retry = applyEdits(workingFiles, kept edits); applied → workingFiles = retry.files, strategy 'self_correct'
  3b file rewrite: one LLM call (systemPrompt + buildFileRewriteUserMessage)
        keep only the edit for this path with operation 'rewrite' (a 'create' for a missing file is accepted too)
        retry = applyEdits(workingFiles, [that edit]); applied → strategy 'file_rewrite'
        still failing / no usable edit / LLM error → FileApplyResult failed with the last reason
Step 4  return { files: workingFiles, fileResults, fallbackCallsMade }
```

LLM errors inside fallback calls are caught and turned into a failed file result
(`reason: 'fallback model call failed: <message>'`), so one flaky fallback does
not hide the real cause; the turn then fails with `edit_apply_failed`.

### `EditTurnJobProcessor.processEditJob` algorithm

```
Step 1  markTurnRunningOrSkipReplay(turnId)        // R2 (same table as spec 06 Step 1)
Step 2  publish turn_started (kind 'edit'); log codegen.edit.start
Step 3  try:
          project = turnRepository.findProjectById(projectId)  → null: throw PermanentJobFailure
          assertProjectHeadIsStillTheBaseRevision(project, baseRevisionId)   // R3 → RevisionConflictError
          baseFiles = revisionStore.loadRevisionFiles({ projectId, revisionId: baseRevisionId })
          history = loadThreadHistoryTurns(threadId, turnId, editThreadHistoryTurns)   // newest-first query, drop current, take N, reverse
          context = contextBuilder.buildEditContext({ projectId, turnId, techStack, userMessage, files: baseFiles, focusPaths: [], maxCharacters })
          reply = streamEditReplyFromModel(EDIT request, deltas → llm_delta)          // R7
          parsed = parseEdits(reply.text); publish stage_log per parsed.problems
          if parsed.edits.length === 0 → throw new NoChangesProposedError('The model did not propose any change.')
          applied = applyPipeline.applyEditsWithFallbacks({ baseFiles, edits: parsed.edits, baseRevisionId, userMessage, turnId, systemPrompt: EDIT_SYSTEM_PROMPT })
          publish edit_failed for every failed result; if any failed → throw new EditApplyFailedError(`These files could not be changed: ${paths}.`)
          if listChangedPathsBetweenFileSets(baseFiles, applied.files).length === 0 → throw NoChangesProposedError('The proposed edits did not change any file.')
          publish edit_applied for every applied result with changed !== false
          committed = revisionStore.commitRevision({ projectId, turnId, parentRevisionId: baseRevisionId, source: 'edit', techStack, title: parsed.summary ?? userMessage.slice(0, 80), files: applied.files })
          turnXmlKey = save transcript safely (kind 'edit', contextFilePaths, rawModelOutput: reply.text, editOutcomes from fileResults)
          turnRepository.markTurnAsCompleted({ turnId, resultRevisionId: committed.revisionId, assistantSummary: parsed.summary ?? 'Applied the requested change.', turnXmlKey })
          publish revision_committed, turn_completed
          enqueuePreviewForNewRevisionSafely(committed.revisionId)                   // R13, R16
        catch error:
          failure = mapEditJobErrorToTurnFailure(error)
          null → rethrow (infrastructure error, queue retries; PermanentJobFailure goes to dead letter)
          else → failTurnWithReason(failure)                                         // R15
```

`mapEditJobErrorToTurnFailure`: `LlmCallFailedError` idle/total timeout →
`llm_timeout` (`The model took too long to answer. Please try again.`);
`truncated` → `llm_truncated`
(`The model reply was cut off. Try a smaller request.`); other
`LlmCallFailedError` → `llm_provider_error`
(`The model provider failed: <message>`); `RevisionConflictError` → `conflict`
(`The project changed while this request was waiting.`); `EditApplyFailedError`
→ `edit_apply_failed` (its message); `NoChangesProposedError` → `no_changes`
(its message); everything else (including `PermanentJobFailure`) → `null`.

### `RepairTurnJobProcessor.processRepairJob` differences

- `kind` in events and transcript is `repair`; log stages use
  `codegen.repair.*`.
- `focusPaths = extractKnownFilePathsFromErrorText({ errorText, knownPaths, appDirectory: getCodegenPreviewTemplate(techStack)?.appDir ?? null })`;
  if empty, the provider falls back to entry files.
- `previousChangeMessage` =
  `turnRepository.findTurnById(parentTurnId)?.userMessage ?? null`; no thread
  history.
- Main request uses `REPAIR_SYSTEM_PROMPT`, `REPAIR_PROMPT_VERSION`, purpose
  `repair`, user message `buildRepairUserMessage(...)`.
- Commit `source: 'repair'`; summary default `Fixed the preview error.`; the
  preview job's `triggeredByTurnId` is the repair turn id.

### Production wiring

`processEditJob` / `processRepairJob` build one shared set of dependencies
lazily (module-level
`let productionDependencies: EditTurnJobProcessorDependencies | null = null;`
filled by `buildProductionEditDependencies()` on first call): `turnRepository`,
`createRevisionStoreFromEnvironment()`, `createOpenRouterLlmStreamClient()`,
`new RedisStreamJobQueue<PreviewJobPayload>({ redisUrl: serviceConfiguration.redisUrl, streamKey: PREVIEW_JOBS_STREAM, defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS })`,
`workerEventPublisher`,
`new EditContextBuilder([new RepositoryFilesContextProvider()])`,
`new EditApplyPipeline({ applyEdits: applyFileEditsToFiles, parseEdits: parseEditsXml, llmStreamClient, fuzzyMinimumSimilarity: serviceConfiguration.editFuzzyMinimumSimilarity, model: serviceConfiguration.editModel, fallbackModel: serviceConfiguration.fallbackModel ?? null })`,
`parseEditsXml`, `serializeTurnTranscriptXml`, `serviceConfiguration`,
`systemClock`.

## Edge cases

- **E1** User says "make the hero darker" and the repo has
  `src/components/hero.tsx` → that file is in full in the context (basename
  mention) (R5).
- **E2** A message mentions no file at all ("make it prettier") → entry files
  are included (R5).
- **E3** The top file alone is larger than the budget → skipped, never clipped;
  the next file that fits is used; the big file stays in the repo map (R5).
- **E4** `bun.lock` scores high because of shared words → never shown in full
  (R5).
- **E5** SEARCH appears twice in the file → `search_ambiguous` → self-correct
  call succeeds (R9, R11).
- **E6** Self-correct also fails → rewrite call succeeds → `file_rewrite`
  strategy (R9, R11).
- **E7** Both fallbacks fail for one of two files → turn fails, nothing
  committed, `edit_failed` for that file only, no `edit_applied` events (R10).
- **E8** Model proposes edits to 6 files and all fail → no fallback calls at
  all, turn fails with `edit_apply_failed` (R10).
- **E9** Model `create`s a file that exists → applied as rewrite without a model
  call (R9).
- **E10** Model `delete`s a file that does not exist → ignored with a stage log;
  if nothing else changed → `no_changes` (R12).
- **E11** Edits apply but produce identical content (REPLACE equals SEARCH) →
  `no_changes` (R12).
- **E12** User sent another edit while this job waited and HEAD moved (should be
  prevented by one-active-turn, but checked) → `conflict` (R3).
- **E13** Job re-delivered after a crash after commit (turn still `running`) →
  the commit returns the first revision (`wasAlreadyCommitted`), turn completes
  with it (R1, R2).
- **E14** Repair error text names `/home/user/app/app/page.tsx:12:5` and a file
  that is not in the project (`node_modules/next/dist/x.js`) → only
  `app/page.tsx` becomes a focus path (R14).
- **E15** A context provider throws → it is skipped and the edit continues with
  the others (R4).
- **E16** Fallback model call times out → recorded as that file's failure; turn
  fails `edit_apply_failed` (R9, R10).
- **E17** Preview enqueue fails → turn still completed (R16).

## Test plan

TDD order: pure context helpers → prompts → apply pipeline → processors.

- **TP01** (R5, E1) A message naming "hero" ranks `src/components/hero.tsx`
  first with a path-mention reason → ranked paths and reasons ·
  `apps/code-generation-worker/src/features/edits/context/relevance-scoring.test.ts`
- **TP02** (R5) Shared words add 5 points each up to 40, stopwords add nothing,
  and files imported by the top file get the neighbour bonus → scores ·
  `apps/code-generation-worker/src/features/edits/context/relevance-scoring.test.ts`
- **TP03** (R14) Focus paths get the focus bonus and their importers get the
  neighbour bonus → scores ·
  `apps/code-generation-worker/src/features/edits/context/relevance-scoring.test.ts`
- **TP04** (R5) `./x`, `../x`, `@/x` and `index.tsx` imports resolve to known
  paths and unknown packages are ignored → resolved list ·
  `apps/code-generation-worker/src/features/edits/context/import-graph.test.ts`
- **TP05** (R5) The repo map has one sorted line per file listing exported names
  → exact text ·
  `apps/code-generation-worker/src/features/edits/context/repo-map.test.ts`
- **TP06** (R14, E14) Error text from Next.js and Vite fixtures yields only
  known project paths, without the app directory prefix, in order of first
  mention → path list ·
  `apps/code-generation-worker/src/features/edits/context/error-path-extraction.test.ts`
- **TP07** (R5, E3, E4) With a small budget the provider skips a too-large top
  file and lock files, includes the next files whole, and never returns a
  partial file → snippet paths and full texts ·
  `apps/code-generation-worker/src/features/edits/context/repository-files-context-provider.test.ts`
- **TP08** (R5, E2) A message with no useful words returns the existing entry
  files → snippet paths ·
  `apps/code-generation-worker/src/features/edits/context/repository-files-context-provider.test.ts`
- **TP09** (R4, E15) The builder splits file snippets from extra snippets,
  includes the repository map, and skips a throwing provider → context object ·
  `apps/code-generation-worker/src/features/edits/context/edit-context-builder.test.ts`
- **TP10** (R6) Thread history renders oldest first with kind, status, message
  and summary, cutting long text to 300 characters → exact text ·
  `apps/code-generation-worker/src/features/edits/edit-prompts.test.ts`
- **TP11** (R1, R14) Edit and repair user messages contain the sections in the
  documented order, with full file contents and the last 6 000 characters of the
  error → section order and content ·
  `apps/code-generation-worker/src/features/edits/edit-prompts.test.ts`
- **TP12** (R9, E5) An ambiguous SEARCH is fixed by the self-correct call, which
  receives the file's full content → result strategy `self_correct`, recorded
  LLM request ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP13** (R9, E6) When self-correct also fails, the file-rewrite call fixes it
  → strategy `file_rewrite`, two fallback calls ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP14** (R10, E8) Six failing files return all failed without any model call
  → zero fallback calls ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP15** (R9, E9, E10) A create of an existing file becomes a rewrite and a
  delete of a missing file is accepted unchanged, both without model calls →
  results and zero calls ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP16** (R10, E16) A fallback call that throws an LLM timeout becomes that
  file's failure → failed result with the fallback reason ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP17** (R1, R11, R13) A successful edit job commits revision 2 with parent
  revision 1 and source `edit`, completes the turn with the model's summary, and
  enqueues `preview.ensure` for the new revision with the turn as trigger →
  store, turn, queue ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP18** (R7, R11, R13) The successful job publishes `turn_started`,
  `llm_delta` events in order, one `edit_applied` per changed path with its
  strategy, `revision_committed`, `turn_completed` → project stream events ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP19** (R5, R6) The main LLM request uses purpose `edit`, `edit@1`, the edit
  model, the `</edit>` boundary, and its user message contains the thread
  history without the current turn → recorded request ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP20** (R2, E13) A finished turn is skipped without model calls; a missing
  turn throws `PermanentJobFailure`; a running turn whose revision exists
  completes with the first revision → outcomes ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP21** (R3, E12) A HEAD that moved past the base revision fails the turn
  with `conflict` and the exact message, with no model call → turn failure, zero
  requests ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP22** (R8) A reply with no edits fails with `no_changes` "The model did not
  propose any change." and publishes parser problems as stage logs → turn
  failure and events ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP23** (R10, E7) One of two files failing after fallbacks fails the turn
  with `edit_apply_failed`, commits nothing, publishes `edit_failed` for that
  file and no `edit_applied` → store, events ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP24** (R12, E11) Edits that change nothing fail with `no_changes` → turn
  failure, empty store ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP25** (R15) LLM timeout, truncation and provider error map to
  `llm_timeout`, `llm_truncated`, `llm_provider_error` without throwing; a
  commit `RevisionConflictError` maps to `conflict`; a plain
  `Error('connection refused')` from the revision store is rethrown → failures /
  thrown error ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP26** (R13) A transcript save failure is logged and the turn still
  completes with `turnXmlKey` null → turn record ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP27** (R16, E17) A preview enqueue that throws still completes the turn →
  turn state ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP28** (R14) A repair job puts the file named in the error first in the
  context, uses the repair prompt and purpose, commits with source `repair`, and
  enqueues `preview.ensure` with the repair turn as trigger → recorded request,
  store, queue ·
  `apps/code-generation-worker/src/features/edits/repair-job-processor.test.ts`
- **TP29** (R14, R15) A repair job whose model call times out fails the repair
  turn with `llm_timeout` and publishes `turn_failed` → turn and events ·
  `apps/code-generation-worker/src/features/edits/repair-job-processor.test.ts`
- **TP30** (R2, R3, E13) A re-delivered running turn whose revision was already
  committed (project HEAD is that revision, not the job's base) completes with
  the first revision instead of failing with `conflict` → turn record ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP31** (R6) With 8 earlier turns and `editThreadHistoryTurns = 6` the
  request holds exactly turns 3–8 oldest first; with 0 it says
  `No earlier changes.` → recorded request ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP32** (R10) The fallback cap counts only files that need model fallbacks: 4
  unmatched files plus 2 deletes of missing files, and exactly 5 unmatched
  files, both still get fallback calls → fallback call counts ·
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP33** (R12, R15) A commit that throws `EmptyRevisionError` fails the turn
  with `no_changes` without rethrowing and enqueues no preview → turn, queue ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP34** (R11, R12) When one file's edit changes nothing and another's does,
  the turn commits and only the changed path gets `edit_applied` → events ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`
- **TP35** (R9, R11) Two `<edit>` blocks for one path both apply with one
  `edit_applied`; when the second block fails, exactly one self-correct call is
  made for that path → events, recorded requests ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`,
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.test.ts`
- **TP36** (R7) Fallback calls publish no `llm_delta`; delta `chunkIndex` values
  strictly increase and match the main call's chunks → project stream events ·
  `apps/code-generation-worker/src/features/edits/edit-job-processor.test.ts`

## Out of scope

- The real edits parser (spec 02), the real matcher and unified diff (spec 04),
  the real revision store (spec 03), the real LLM client (spec 05), the queue
  runtime (spec 01).
- Creating edit turns and enqueueing `codegen.edit` — spec 11; creating repair
  turns and deciding the repair limit — spec 08.
- Embedding-based retrieval, rolling LLM-written thread summaries, MCP /
  web-crawl / skill context providers, design-token lint and vision checks —
  later features using the `ContextSourceProvider` seam (decisions D13).
- AST codemods (ts-morph) — later.
- Showing diffs in the UI — spec 17 (optional) and later.

## Open questions

- **Q1** Should a turn commit the files that applied when only some files fail
  (partial success)? — default: no, the turn is atomic and fails with
  `edit_apply_failed` — blocks: R10.
- **Q2** Should the edit model default to the codegen model (kimi-k2.5) or a
  stronger editing model? — default: `serviceConfiguration.editModel`, which
  spec 00 defaults to the codegen model — blocks: nothing.
- **Q4** (from edge-case-finder) After a crash that followed the commit, spec 03
  has already moved `project.headRevisionId` to the turn's revision, so the Step
  3 HEAD check would fail the re-delivered job with `conflict` and E13 cannot
  happen. How does the processor recognise "HEAD is the revision this turn
  committed" — a `RevisionStore` lookup by turn id (new shape) or reading the
  revision's `turnId`? — default: treat HEAD as fine when it is the revision
  committed by this turn; TP30 asserts the outcome only — blocks: R2, R3.
- **Q5** (from edge-case-finder) The turn is cancelled while the model call or
  commit runs: `markTurnAsCompleted` returns `false`, yet the algorithm still
  publishes `revision_committed`/`turn_completed` and enqueues a preview. Should
  it stop? — default: untested until decided — blocks: nothing.
- **Q6** (from edge-case-finder) A duplicate delivery while the first is still
  running (`already_running`) commits with `wasAlreadyCommitted` and overwrites
  the transcript and republishes events. Skip transcript and events when
  `wasAlreadyCommitted`? — default: untested until decided — blocks: nothing.
- **Q7** Exact text choices the Contracts leave open, assumed by the tests:
  repo-map names joined with `, `; history text cut as the first 300 characters
  plus `…`; score `reasons` for a path mention contain the word "mention";
  `contextFilePaths` equals the editable file paths in order — default: as
  listed — blocks: nothing.
- **Q3** (resolved) Spec 00 § H now exports
  `type ServiceConfiguration = ReturnType<typeof readServiceConfiguration>` —
  blocks: nothing.

## Verification

```
bun test apps/code-generation-worker/src/features/edits
bunx turbo run check-types --filter=code-generation-worker
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-07 <base-sha>
```

Bun services have no lint script, so lint does not cover
`apps/code-generation-worker`; say so. Manual smoke only after specs 01–05, 08
and 11 are merged: send "make the hero background darker" through
`POST /api/projects/:id/turns`, read the new revision's diff with
`GET /api/projects/:id/revisions/:revisionId/diff`.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. For this spec in particular:

- Write it like a first-year student's first project. The two processors are
  short "recipes": numbered steps calling helpers with long names
  (`loadBaseRevisionFiles`, `buildContextForEditRequest`,
  `askModelForSearchReplaceEdits`, `applyEditsOrFailTheTurn`,
  `commitEditedFilesAsNewRevision`).
- Keep scoring as plain loops and `if` statements with named constants for every
  number; write each reason as a sentence ("mentioned in the request").
- Each prompt is a named constant in one file so a reader can open it and read
  exactly what the model sees.
- The fallback ladder is a simple `for` loop over failed files with early
  `continue`s — no recursion, no generic retry helper.
- No new validation: payloads were validated in the consumer, model output goes
  through the edits parser.

## Learning note

Write `docs/learn/07-codegen-edit-and-repair-worker.md`: what a SEARCH/REPLACE
block is (with the hero example from the architecture doc), why the server
computes the diff instead of trusting the model, a picture of the fallback
ladder (exact → whitespace → fuzzy → self-correct → rewrite → fail), how the
context builder picks files and why it never clips one, what a
`ContextSourceProvider` is and how a future MCP or web-crawl provider would plug
in, and how a failing preview turns into a repair turn. Glossary: repository
map, context budget, self-correct, atomic turn, provider.
