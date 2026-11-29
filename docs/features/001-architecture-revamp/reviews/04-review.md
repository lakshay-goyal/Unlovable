# Review 04 — SEARCH/REPLACE edit engine and unified diff

Base 347f6ea · files 28 (2 modified, 26 untracked: 9 source, 9 tests, 7
fixtures + loader, 1 learning note) · tier standard

Commands run in the worktree:

- `bun test packages/project-revisions/src/search-replace packages/project-revisions/src/unified-diff.test.ts`
  — 53 pass, 1 fail (TP05 engine-level CRLF, see F1)
- `bunx turbo run check-types --filter=@repo/project-revisions` — pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` — `OK`
- `bunx prettier --check` on changed files — pass
- Lint: the package has no lint script, so lint does not cover it.

## Findings

- **F1 · major · tests (TP05 dispute)**
  `packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts:90`
  — intent: TP05 says the CRLF fixture "match[es] through the whitespace
  strategy". · failure: the test sends the `crlf-file` fixture (`\r\n` base, LF
  SEARCH) through `applyFileEditsToFiles` and expects `strategy: 'whitespace'`.
  The engine returns `exact` with the correct LF content, so the suite is red. ·
  assessment: the spec supports `exact` (Reading B). R9 says the engine "shall
  normalize `\r\n` to `\n` in files and edits **before matching**". Changes 9.1
  and 9.3 put that normalization ahead of the matcher call. E10 says "matched as
  if LF". The fixture's own `description` says "The engine matches it as if the
  file were LF". TP22 (`apply-file-edits.test.ts:207-222`) relies on the same
  normalization to get `exact`. After normalization the LF SEARCH occurs once,
  and R1 then requires `exact`. Reaching `whitespace` would mean breaking R9 and
  R1. The TP05 row wording only holds when the matcher is called directly on raw
  CRLF text. The test at lines 63-76 already covers that case. · fix: change
  line 90 to `strategy: 'exact'` and keep the content assertion on line 92. In
  the spec, change the TP05 row to: "the trailing-space fixture matches through
  the whitespace strategy; the CRLF fixture matches by trimmed lines when given
  to the matcher raw, and exactly through the engine after R9 normalization".
  Re-snapshot `tests/04-tests.sha` and flip TP05 to green in the manifest.
  Recommendation: accept Reading B. The engine stays as built.

- **F2 · major · correctness**
  `packages/project-revisions/src/search-replace/line-window.ts:26-36` — intent:
  drop blank lines at the start and end of SEARCH so the whitespace and fuzzy
  matchers anchor on real code (spec Change 6, TP17/TP18). · failure: the code
  drops leading and trailing blank lines from SEARCH. It removes at most one
  trailing `\n` from REPLACE and never removes the matching blank lines from
  REPLACE. Models usually copy the same blank-line context into both sides, and
  each copied blank line is then inserted again next to the blank line still in
  the file. Checked with a probe script:
  - file `"  a\n  b\n\nc\n"`, SEARCH `"a\nb\n\n"`, REPLACE `"x\ny\n\n"` →
    `"  x\n  y\n\n\nc\n"`. The single blank line becomes two.
  - file `"b\n\n    a\nc\n"`, SEARCH `"\n  a\n"`, REPLACE `"\n  x\n"` →
    `"b\n\n\n    x\nc\n"`. An extra blank line appears above `x`.
  - file `"    a\n    b\n"`, SEARCH `"  a\n  b"`, REPLACE `"  x\n  y\n"` →
    `"    x\n    y\n\n"`. A blank line is added at the end.

  This is the "unrelated drift" the spec's Problem section names. It also feeds
  a noisy diff into the stored patch. The code follows the spec's literal text,
  so this is a spec gap as well. It is rated major, not blocker, because the
  code still parses. · fix: in `prepareSearchAndReplaceLines`, count the blank
  lines dropped from the start and end of SEARCH. Remove up to that many blank
  lines from the start and end of `replaceLines` too, removing a line only when
  it is blank. This replaces the one-off `endsWith('\n')` trim and still covers
  TP17. Add tests for the first two inputs above, expecting `"  x\n  y\n\nc\n"`
  and `"b\n\n    x\nc\n"`. Amend spec Change 6 to match. → fixed in
  packages/project-revisions/src/search-replace/line-window.ts:24 (test:
  packages/project-revisions/src/search-replace/line-window-blank-lines.test.ts::a
  trailing blank line in both SEARCH and REPLACE keeps the single blank line in
  the file; ::a leading blank line in both SEARCH and REPLACE adds no blank line
  above the edit). Third input (SEARCH without trailing newline, REPLACE with
  one) left as is: SEARCH drops no trailing blank line, so REPLACE keeps its
  newline, the same result the exact matcher gives for that block. Spec Change 6
  amendment not made (spec frozen for the fixer).

- **F3 · minor · tests**
  `packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts:68-79` —
  intent: show E5 "finishes quickly". · failure: the test asserts
  `performance.now()` elapsed time `< 1_000` ms. `.claude/rules/tests.md`
  requires deterministic tests with injected time, and a loaded CI runner can
  make this assertion fail at random. The `not_found` result already proves the
  guard ran. Per the comment on line 71, the SEARCH is one typo away from line
  2500, so it would match if fuzzy matching had run. · fix: remove the timing
  assertion (lines 68, 76, 79) and keep the `not_found` assertion plus the
  comment that explains why it proves the guard.

## Checked and fine

- Spec coverage — R1–R11 all built. TP01–TP25 each have a named test that
  asserts behaviour (TP05 aside, see F1). All 7 fixtures from Change 11 are
  present. Nothing out of scope was built: no self-correct, no XML parsing, no
  storage. The extra `line-window.ts` is recorded in decisions.md.
- Layers — pure package code with one matcher per file. Whitespace and fuzzy
  share a single re-indent and window-offset implementation.
  `reindentReplacementLines` is re-exported from the contract path.
- Errors and validation — pure and synchronous with no throws on the paths
  checked. `invalid_path`, `file_missing`, `file_already_exists`,
  `search_not_found` and `search_ambiguous` are all reported per edit, and an
  empty or blank SEARCH fails before matching.
- Security and tenancy — `normalizeEditFilePath` rejects empty, `.`, `..`,
  absolute paths, and paths that start with `../` or contain `/../` after
  `posix.normalize`. Backslash traversal (`..\\x`) is rejected. No entry points,
  queries or secrets are involved. Q7 (drive letters, trailing slash) is an open
  question the spec already lists.
- Data — no migrations, queries or consumers.
- Blast radius — `applyFileEditsToFiles` and `createUnifiedPatchBetweenFileSets`
  keep the signatures from spec 00. Nothing outside `@repo/project-revisions`
  calls them yet, and `check-types` passes.
- Repo checks — `repo-checks.sh` prints `OK`.

## Lead verification

- **F1 · confirmed (spec/test defect, not code)** — R9 (spec line 57) says
  normalize "before matching"; TP05 row (line 298) contradicts it for the engine
  path. Engine is correct. Fix needs an edit to a frozen test and the spec row,
  which the fixer may not make; held for the owner's decision. → not fixed: held
  for owner decision (frozen test + spec row).
- **F2 · confirmed (code)** — reproduced in a probe against the worktree:
  `"  a\n  b\n\nc\n"` + SEARCH `"a\nb\n\n"` / REPLACE `"x\ny\n\n"` →
  `"  x\n  y\n\n\nc\n"`; `"b\n\n    a\nc\n"` + SEARCH `"\n  a\n"` / REPLACE
  `"\n  x\n"` → `"b\n\n\n    x\nc\n"`. Sent to fixer. → fixed in
  packages/project-revisions/src/search-replace/line-window.ts:24 (test:
  packages/project-revisions/src/search-replace/line-window-blank-lines.test.ts::a
  trailing blank line in both SEARCH and REPLACE keeps the single blank line in
  the file, ::a leading blank line in both SEARCH and REPLACE adds no blank line
  above the edit).
- **F3 · minor** — stays as written (edits an existing test; not for fixer).
