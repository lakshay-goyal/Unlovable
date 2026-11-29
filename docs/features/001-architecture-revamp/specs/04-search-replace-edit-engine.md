# Spec 04 — SEARCH/REPLACE edit engine and unified diff

Feature: 001-architecture-revamp · Task: T04 · Tier: standard · P: P4 · Depends:
T00

## Problem

There is no way to change an existing app. The playground's "Ask for a change"
box only echoes text on the client
(`apps/web/features/playground/components/code-playground.tsx:1164`), and the
only "edit" the system ever makes is the repair loop, which asks the model for
whole files and writes them into the sandbox
(`apps/code-generation-worker/src/features/code-generation/sandbox-preview-runner.ts:521-614`):
expensive, prone to unrelated drift, and unable to touch a file that was clipped
from the context (`:524-531`). There is no stored diff of what changed between
two versions. `docs/architecture-revamp.html` § Diff-based updates recommends
SEARCH/REPLACE blocks as the model's edit format (no line numbers to miscount)
and a server-computed unified diff as the stored format.

When this task is done, `@repo/project-revisions` implements the two pure
functions spec 00 § G declared: `applyFileEditsToFiles`, which applies parsed
edits to a file set with exact, then whitespace-tolerant, then fuzzy matching,
file by file and all-or-nothing per file; and
`createUnifiedPatchBetweenFileSets`, which produces a canonical `git`-style
unified diff and the list of changed paths.

## Requirements

- **R1** (P4) When `applyFileEditsToFiles` receives a `patch` edit whose every
  SEARCH text appears exactly once in the current file content, the engine shall
  replace each occurrence with its REPLACE text, in block order, and report the
  file `applied` with strategy `exact`.
- **R2** (P4) If a SEARCH text appears more than once, then the engine shall
  leave the file unchanged and report it `failed` with reason `search_ambiguous`
  and the block's index.
- **R3** (P4) If a SEARCH text does not appear exactly, then the engine shall
  look for exactly one window of lines whose trimmed lines equal the SEARCH's
  trimmed lines, replace those lines with the REPLACE lines re-indented by the
  indentation difference, and report strategy `whitespace`.
- **R4** (P4) If neither exact nor whitespace matching finds a single place, and
  the file has at most `FUZZY_MATCH_MAXIMUM_FILE_LINES` lines and the SEARCH at
  most `FUZZY_MATCH_MAXIMUM_SEARCH_LINES` lines, then the engine shall pick the
  window of the same line count with the highest similarity, and use it only if
  the similarity is at least `fuzzyMinimumSimilarity` and beats the second-best
  window by at least `FUZZY_MATCH_MINIMUM_LEAD`, reporting strategy `fuzzy`;
  otherwise it shall report `search_not_found`.
- **R5** (P4) If any block of a patch edit fails, or a SEARCH is empty, then the
  engine shall leave that whole file exactly as it was before the edit and
  report it `failed` with the index of the failing block.
- **R6** (P4) When a patch edit's blocks use different strategies, the engine
  shall report the weakest one (`exact` < `whitespace` < `fuzzy`).
- **R7** (P4) The engine shall handle `create` (fails `file_already_exists` if
  the file exists), `rewrite` (replaces or creates), and `delete` (fails
  `file_missing` if absent); a `patch` on a missing file fails `file_missing`.
- **R8** (P4) If an edit's path is empty, absolute, or contains `..` after
  normalization, then the engine shall report it `failed` with reason
  `invalid_path` and change nothing.
- **R9** (P4) The engine shall normalize `\r\n` to `\n` in files and edits
  before matching, apply edits in the given order (a later edit sees earlier
  results), return files sorted by path and `changedPaths` sorted, listing only
  paths whose final content differs from the base (added, removed or modified).
- **R10** (P4) When `createUnifiedPatchBetweenFileSets` is called, it shall
  return one `diff --git a/<path> b/<path>` section per added, removed or
  modified path (sorted, unchanged files skipped) using `createTwoFilesPatch`
  with 3 lines of context and `/dev/null` for the missing side, plus the sorted
  `changedPaths`.
- **R11** (P4) Applying each file's section of the produced patch to the base
  content with `applyPatch` from `diff` shall reproduce the next content.

## Decisions

- SEARCH/REPLACE as the model format, unified diff as the stored format —
  `decisions.md` D10.
- Apply is pure and synchronous: no I/O, no model calls. The self-correct retry
  and the full-file rewrite fallback live in the worker (spec 07); this engine
  only says which files failed and why.
- Per-file all-or-nothing: a half-applied file is worse than an unchanged one
  because the next self-correct prompt would show the model inconsistent code.
- Whitespace-tolerant matching compares `line.trim()` per line; re-indentation
  adds or removes the difference in leading whitespace between the file's first
  matched line and the SEARCH's first line on every REPLACE line (lines that
  would go negative lose only what they have). Simple and predictable.
- Fuzzy matching uses Levenshtein distance on the trimmed, `\n`-joined window
  text. It is bounded (file ≤ 3000 lines, search ≤ 120 lines) so a huge file
  cannot stall a worker; outside the bound the block simply fails and spec 07
  falls back to a rewrite.
- `diff@8.0.4` (already declared by spec 00) is used with
  `headerOptions: FILE_HEADERS_ONLY`, so each section starts with `--- a/…` /
  `+++ b/…` and no `Index:`/`====` lines; this spec adds the `diff --git` line
  itself so the text reads like `git diff`.
- Path normalization here mirrors spec 03 (backslashes → `/`, strip `./`) but is
  written separately — the two packages' files are owned by different specs
  (workflow D2); spec 99 may merge them.

## Contracts

Public signatures and the result types (`FileEditOutcome`,
`ApplyFileEditsResult`, `EditMatchStrategy`, `RevisionFile`) — spec 00 § G;
`FileEdit` / `SearchReplaceBlock` — spec 00 § F. Internal shapes:

```ts
// search-replace/search-replace-constants.ts
export const FUZZY_MATCH_MAXIMUM_FILE_LINES = 3_000;
export const FUZZY_MATCH_MAXIMUM_SEARCH_LINES = 120;
export const FUZZY_MATCH_MINIMUM_LEAD = 0.02;

// search-replace/block-match.ts
export type BlockMatch =
  | {
      status: 'found';
      startIndex: number;
      endIndex: number;
      replacementText: string;
      strategy: EditMatchStrategy;
    }
  | { status: 'ambiguous' }
  | { status: 'not_found' };

// search-replace/exact-matcher.ts
export function findExactMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
}): BlockMatch;
export function countOccurrences(text: string, part: string): number;
// search-replace/whitespace-tolerant-matcher.ts
export function findWhitespaceTolerantMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
}): BlockMatch;
export function reindentReplacementLines(input: {
  replaceLines: string[];
  searchFirstLine: string;
  fileFirstMatchedLine: string;
}): string[];
// search-replace/fuzzy-matcher.ts
export function findFuzzyMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
  minimumSimilarity: number;
}): BlockMatch;
export function calculateTextSimilarity(first: string, second: string): number; // 1 - distance / max(length), 1 when both empty
// search-replace/levenshtein-distance.ts
export function calculateLevenshteinDistance(
  first: string,
  second: string
): number;
// search-replace/apply-patch-edit-to-file.ts
export function applyPatchEditToFileContent(input: {
  fileContent: string;
  blocks: SearchReplaceBlock[];
  fuzzyMinimumSimilarity: number;
}):
  | { status: 'applied'; content: string; strategy: EditMatchStrategy }
  | {
      status: 'failed';
      reason: 'search_not_found' | 'search_ambiguous';
      failedBlockIndex: number;
    };
// search-replace/edit-file-paths.ts
export function normalizeEditFilePath(path: string): string | null; // null = invalid
```

`index` offsets in `BlockMatch` are character offsets in `fileContent`; the
caller does
`fileContent.slice(0, startIndex) + replacementText + fileContent.slice(endIndex)`.

## Changes

1. `packages/project-revisions/src/search-replace/search-replace-constants.ts`
   (new).
2. `packages/project-revisions/src/search-replace/edit-file-paths.ts` (new) —
   `normalizeEditFilePath`: replace `\\` with `/`, strip leading `./` (repeat),
   `path.posix.normalize`; return `null` for empty, `.`, absolute, `..`,
   starting with `../` or containing `/../`.
3. `packages/project-revisions/src/search-replace/levenshtein-distance.ts` (new)
   — two rows of numbers (`previousRow`, `currentRow`), nested `for` loops, a
   header comment explaining "the fewest single-character insertions, deletions
   or substitutions to turn one text into the other" with a 3×3 worked example.
4. `packages/project-revisions/src/search-replace/block-match.ts` (new) — the
   type.
5. `packages/project-revisions/src/search-replace/exact-matcher.ts` (new) —
   `countOccurrences` with an `indexOf` loop (advance by 1, so overlapping
   repeats count — TP19); insert REPLACE by slicing, never `String.replace`
   (TP20); `findExactMatch`: count 0 → `not_found`; >1 → `ambiguous`; 1 →
   `found` with `strategy: 'exact'` and the REPLACE text unchanged.
6. `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.ts`
   (new) — Step 1 split file and search into lines; drop leading and trailing
   blank lines from the search (`searchFirstLine` is the first non-blank line —
   TP18); drop up to the same number of blank lines from the start and end of
   REPLACE, removing only lines that are blank (TP17; review 04 F2); Step 2
   `trimmedSearch = searchLines.map(trim)`; Step 3 for every start line `i`
   where `i + searchLines.length <= fileLines.length`, compare trimmed file
   lines one by one; collect matching starts; Step 4 0 → `not_found`, >1 →
   `ambiguous`; Step 5 one → compute character offsets of that line window
   (start of line `i` to end of the last matched line, without its trailing
   `\n`), `replacementText = reindentReplacementLines(…).join('\n')`.
   `reindentReplacementLines`: `difference =
   leadingWhitespace(fileFirstMatchedLine).length
   - leadingWhitespace(searchFirstLine).length`; positive → prefix that many
     characters of the file line's own indentation style (copy from the file
     line: tabs stay tabs); negative → remove up to that many leading whitespace
     characters; blank lines stay blank.
7. `packages/project-revisions/src/search-replace/fuzzy-matcher.ts` (new) —
   guard the size limits first (`not_found` when exceeded); for each window of
   `searchLines.length` lines compute
   `calculateTextSimilarity(windowLines.map(trim).join('\n'), searchLines.map(trim).join('\n'))`;
   remember best and second best; accept when `best >= minimumSimilarity` and
   `best - secondBest >= FUZZY_MATCH_MINIMUM_LEAD`; replacement re-indented like
   step 6.
8. `packages/project-revisions/src/search-replace/apply-patch-edit-to-file.ts`
   (new) — `applyPatchEditToFileContent`: `workingContent = fileContent`;
   `weakestStrategy = 'exact'`; for each block (index `blockIndex`): empty
   SEARCH (after trimming) → failed `search_not_found`; try exact, then
   whitespace, then fuzzy (stop at the first that is not `not_found`;
   `ambiguous` stops the chain and fails `search_ambiguous`); apply the match to
   `workingContent`; update `weakestStrategy` with `chooseWeakerStrategy`.
   Return applied with the final content. Nothing is written back unless every
   block succeeded (R5).
9. `packages/project-revisions/src/search-replace/apply-file-edits.ts` — replace
   the stub.
   `applyFileEditsToFiles({ baseFiles, edits, fuzzyMinimumSimilarity })`:
   1. `currentFilesByPath = new Map()` from `baseFiles` (paths normalized,
      content CRLF → LF); keep `baseContentByPath` as a copy.
   2. For each edit in order: `path = normalizeEditFilePath(edit.path)`; `null`
      → outcome `failed invalid_path`; continue.
   3. `switch (edit.operation)`: `create` → exists? `file_already_exists` : set
      content, outcome `applied create`; `rewrite` → set content, outcome
      `applied rewrite`; `delete` → missing? `file_missing` : delete, outcome
      `applied delete`; `patch` → missing? `file_missing` :
      `applyPatchEditToFileContent` (blocks normalized CRLF → LF) → applied
      writes the content back, failed records the reason and block index.
   4. Build `files` sorted by path; `changedPaths` = sorted union of paths where
      the base and final content differ or exist on one side only.
   5. Return `{ files, outcomes, changedPaths }` (outcomes in edit order).
10. `packages/project-revisions/src/unified-diff.ts` — replace the stub.
    `createUnifiedPatchBetweenFileSets({ baseFiles, nextFiles })`: maps by path;
    `allPaths` sorted union; for each path: same content → skip; otherwise
    `oldName = base has it ? 'a/' + path : '/dev/null'`,
    `newName = next has it ? 'b/' + path : '/dev/null'`,
    `section = createTwoFilesPatch(oldName, newName, baseContent ?? '', nextContent ?? '', undefined, undefined, { context: 3, headerOptions: FILE_HEADERS_ONLY })`;
    push `diff --git a/${path} b/${path}\n${section}`;
    `changedPaths.push(path)`. `patchText = sections.join('')`.
11. `packages/project-revisions/src/search-replace/__fixtures__/` (new) — JSON
    files, each
    `{ "description", "baseFile", "blocks": [{ "search", "replace" }], "expectedContent" | "expectedFailure" }`:
    `indentation-drift.json` (model used 2 spaces, file uses 4),
    `trailing-space-drift.json`, `ambiguous-anchor.json` (`</div>` twice),
    `near-miss-typo.json` (one misspelled identifier → fuzzy),
    `block-order-dependency.json` (second block searches text produced by the
    first), `tabs-file.json`, `crlf-file.json`.
12. Tests (new):
    `packages/project-revisions/src/search-replace/levenshtein-distance.test.ts`,
    `exact-matcher.test.ts`, `whitespace-tolerant-matcher.test.ts`,
    `fuzzy-matcher.test.ts`, `apply-patch-edit-to-file.test.ts`,
    `apply-file-edits.test.ts`, `apply-file-edits.property.test.ts`,
    `edit-file-paths.test.ts`;
    `packages/project-revisions/src/unified-diff.test.ts`.
13. `docs/learn/04-search-replace-edit-engine.md` (new) — learning note.

## Edge cases

- **E1** Model copied the lines with 2-space indent, file uses 4 → whitespace
  match, REPLACE re-indented to 4 (R3).
- **E2** Anchor `</div>` appears three times → `search_ambiguous`, file
  unchanged (R2).
- **E3** One identifier misspelled in SEARCH → fuzzy match when similarity ≥ 0.9
  and clearly best (R4).
- **E4** Two windows equally similar → `search_not_found` (no guessing) (R4).
- **E5** 5000-line file with a non-matching block → fuzzy skipped,
  `search_not_found`, finishes quickly (R4).
- **E6** Block 2 of 3 fails → blocks 1 and 3 are not applied either (R5).
- **E7** Empty SEARCH in a patch → failed (R5).
- **E8** `create` on an existing file, `delete`/`patch` on a missing file →
  failed with the right reason (R7).
- **E9** Path `../../etc/hosts` or `/abs.ts` → `invalid_path` (R8).
- **E10** Windows line endings in file or block → matched as if LF (R9).
- **E11** Edit then delete of the same file in one reply → file absent, path in
  `changedPaths` (R9).
- **E12** Edit that ends with identical content → not in `changedPaths` (R9).
- **E13** Added and deleted files → `/dev/null` on the missing side (R10).
- **E14** File without a trailing newline → patch includes
  `\ No newline at end of file` and still round-trips (R11).

## Test plan

TDD order: helpers → matchers → per-file apply → whole-set apply → diff →
property tests.

- **TP01** (R4) Levenshtein distance of known pairs (`kitten`/`sitting` = 3,
  empty strings, identical text) and similarity of empty texts is 1 → numbers ·
  `packages/project-revisions/src/search-replace/levenshtein-distance.test.ts`
- **TP02** (R8, E9) Path normalization accepts `./src/a.ts` and `src\\b.ts` and
  rejects empty, absolute and parent paths → normalized strings / null ·
  `packages/project-revisions/src/search-replace/edit-file-paths.test.ts`
- **TP03** (R1, R2) Exact matching finds a single occurrence and reports
  ambiguity for repeats → match results ·
  `packages/project-revisions/src/search-replace/exact-matcher.test.ts`
- **TP04** (R3, E1) The indentation-drift and tabs fixtures match by trimmed
  lines and the replacement takes the file's indentation → expected content ·
  `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts`
- **TP05** (R3, E10) The trailing-space fixture matches through the whitespace
  strategy; the CRLF fixture matches by trimmed lines when given to the matcher
  raw, and exactly (`exact`) through the engine after R9 normalization →
  expected content ·
  `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts`
- **TP06** (R4, E3) The near-miss typo fixture is matched fuzzily at 0.9 and not
  at 0.99 → applied / not found ·
  `packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts`
- **TP07** (R4, E4, E5) Two equally similar windows and an over-limit file both
  give not found → `not_found` ·
  `packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts`
- **TP08** (R5, R6, E6, E7) A three-block patch whose middle block fails leaves
  the file unchanged with failed block index 1; an empty SEARCH fails; a patch
  using exact then whitespace reports `whitespace` → results ·
  `packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts`
- **TP09** (R1, R5) The block-order-dependency fixture applies when blocks run
  in order → expected content ·
  `packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts`
- **TP10** (R7, E8) Create, rewrite and delete succeed or fail with the right
  reasons, including patch on a missing file → outcomes ·
  `packages/project-revisions/src/search-replace/apply-file-edits.test.ts`
- **TP11** (R8, R9, E11, E12) A mixed edit list returns sorted files, outcomes
  in edit order, and changed paths only for real differences → result ·
  `packages/project-revisions/src/search-replace/apply-file-edits.test.ts`
- **TP12** (R2, E2) The ambiguous-anchor fixture through the whole-set function
  reports `search_ambiguous` and leaves the base content → outcome and file ·
  `packages/project-revisions/src/search-replace/apply-file-edits.test.ts`
- **TP13** (R10, E13) Added, removed, modified and unchanged files produce three
  sorted `diff --git` sections with `/dev/null` sides and the right changed
  paths → patch text snapshot-free assertions (section headers and `+`/`-`
  lines) · `packages/project-revisions/src/unified-diff.test.ts`
- **TP14** (R11, E14) Each file section applied to its base with `applyPatch`
  gives the next content, also without trailing newlines → equal strings ·
  `packages/project-revisions/src/unified-diff.test.ts`
- **TP15** (R1, R9) Property test: 200 seeded random files with one random line
  change each; a SEARCH/REPLACE block built from the known change applies and
  equals the expected file → all equal ·
  `packages/project-revisions/src/search-replace/apply-file-edits.property.test.ts`
- **TP16** (R10, R11) Property test: 200 seeded random file-set pairs; the
  generated patch round-trips through `applyPatch` for every changed file → all
  equal ·
  `packages/project-revisions/src/search-replace/apply-file-edits.property.test.ts`
- **TP17** (R3) Whitespace match where SEARCH and REPLACE both end with `\n`
  (file `"    a\n    b\n"`, SEARCH `"  a\n  b\n"`, REPLACE `"  x\n  y\n"`) gives
  `"    x\n    y\n"` with no extra blank line → expected content ·
  `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts`
- **TP18** (R3) A SEARCH starting with a blank line re-indents from its first
  non-blank line → expected content ·
  `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts`
- **TP19** (R2) Overlapping repeats (`"x\nx\n"` inside `"x\nx\nx\n"`) count as
  two occurrences → `ambiguous` ·
  `packages/project-revisions/src/search-replace/exact-matcher.test.ts`
- **TP20** (R1) REPLACE text containing `$&`, `$'` and `$$` is inserted
  literally → expected content ·
  `packages/project-revisions/src/search-replace/exact-matcher.test.ts`
- **TP21** (R2, R3) A SEARCH with no exact hit and two trimmed-line hits fails
  `search_ambiguous` at the block's index, file unchanged → result ·
  `packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts`
- **TP22** (R9) CRLF in `create`/`rewrite` content is stored as LF; an untouched
  CRLF base file comes back as LF and is not in `changedPaths` → result ·
  `packages/project-revisions/src/search-replace/apply-file-edits.test.ts`
- **TP23** (R4) A SEARCH longer than the file gives `not_found` without
  throwing; a file with exactly one window and a one-character typo is matched
  fuzzily (second best counts as 0) → match results ·
  `packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts`
- **TP24** (R8) `..` is rejected only as a whole path segment: `src/a..b.ts` and
  `..config/x.ts` are accepted, `src/../src/a.ts` becomes `src/a.ts`, `src/..`
  is rejected → normalized strings / null ·
  `packages/project-revisions/src/search-replace/edit-file-paths.test.ts`
- **TP25** (R10, R11) An added or removed empty file gives one `diff --git`
  section with `/dev/null` on the missing side, the path in `changedPaths`, and
  round-trips through `applyPatch` → patch text and equal strings ·
  `packages/project-revisions/src/unified-diff.test.ts`

## Out of scope

- Self-correct prompts and the full-file rewrite fallback — spec 07.
- Parsing the model's `<edits>` reply — spec 02.
- Storing the patch — spec 03.
- AST codemods (ts-morph) — later.

## Open questions

- **Q1** Should whitespace-tolerant matching also ignore blank-line differences
  inside the window? — default: no, only leading/trailing blank lines of the
  SEARCH are dropped; more tolerance comes from fuzzy matching — blocks:
  nothing.
- **Q2** Is 0.02 the right "clear winner" lead for fuzzy matches? — default:
  yes; revisit with the golden-prompt eval suite — blocks: nothing.
- **Q3** Fuzzy matching inside the size bound can still be slow: a 3000-line
  file with a 120-line SEARCH of 80-character lines is ~2.6×10¹¹ Levenshtein
  cell updates. Add a character cap or a length-difference shortcut? — default:
  no test pins a time budget inside the bound yet — blocks: nothing (spec 07
  timeouts).
- **Q4** Tab-indented file with a space-indented SEARCH: the character-count
  difference (1 − 4 = −3) strips spaces from REPLACE and leaves one space where
  the file uses a tab. Convert indentation style? — default: keep the
  character-count rule; no test pins this case — blocks: nothing.
- **Q5** Two base paths that collide after normalization (`./src/a.ts` and
  `src/a.ts`): throw `InvalidRevisionFilePathError` or last wins? — default:
  last wins, untested — blocks: nothing.
- **Q6** A `patch` edit with `blocks: []` reports `applied exact` with no
  change; should it fail? — default: applied, untested — blocks: nothing.
- **Q7** Paths with a trailing slash (`src/dir/`) or a Windows drive
  (`C:\\x.ts`) pass normalization; reject them as `invalid_path`? — default:
  accepted, untested — blocks: nothing.
- **Q8** `countOccurrences(text, '')` would loop forever if called directly;
  return 0? — default: callers never pass empty (empty SEARCH fails first),
  untested — blocks: nothing.
- **Q9** `failedBlockIndex` for `invalid_path`, `file_missing` and
  `file_already_exists` is not pinned; `null`? — default: `null`, not asserted —
  blocks: nothing.
- **Q10** `applyFileEditsToFiles` returns CRLF base files as LF, so diffing the
  raw `baseFiles` against `result.files` lists them as modified while
  `changedPaths` does not. Callers should diff normalized base files — spec 07 —
  blocks: nothing.

## Verification

```
bun test packages/project-revisions/src/search-replace packages/project-revisions/src/unified-diff.test.ts
bunx turbo run check-types --filter=@repo/project-revisions
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-04 <base-sha>
```

The package has no lint script; say so in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. The code must read like a first-year student's
first real project. For this spec in particular:

- One matcher per file, each a single exported function that returns a plain
  `BlockMatch` object. The three matchers are tried in a visible order in
  `applyPatchEditToFileContent` with a comment per step
  (`// Step 2: the model may have changed indentation; compare trimmed lines.`).
- Loops over line windows use plain `for (let startLine = 0; …)` with named
  variables (`startLine`, `searchLineCount`), never `reduce`.
- The property-test random generator (mulberry32) is written out in the test
  file with a comment explaining "same seed, same numbers, so a failure is
  repeatable".
- No regular expressions beyond `/\r\n/g` and a leading-whitespace match.

## Learning note

Write `docs/learn/04-search-replace-edit-engine.md`: why line-number diffs from
a model fail and SEARCH/REPLACE works (with the hero example from the
architecture doc), the three matching strategies as a ladder, a worked
Levenshtein example, why each file is all-or-nothing, how a unified diff reads
(`---`, `+++`, `@@`), how to try it in `bun repl`, and a glossary (anchor,
ambiguity, similarity, unified diff, hunk, context lines, property test).
