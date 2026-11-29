# Review 02 — artifact-xml-package

Base 347f6ea · files 33 (10 modified, 23 untracked incl. 12 fixtures) · tier
standard

## Findings

- **F1 · blocker · spec coverage (R8, Q6)**
  `packages/generated-artifact-xml/src/incremental-bolt-parser.ts:105-112, 182-188`
  — intent: R8 requires the incremental parser to "scan each character only
  once". The spec's Q6 default says the parser remembers where its `]]>` search
  inside the open action stopped. · failure: the parser does not remember that
  position. While an action is open, every chunk that contains `>` restarts
  `readCdataContentUntilClosingTag` and `findOpeningTagEndIndex` from the
  action's start. The skip for chunks with no `>` does not help with JSX/TS,
  because almost every streamed chunk contains `>` (`=>`, `/>`, `</div>`).
  Measured on this worktree: one 480 KB `.tsx` file action pushed in 8-char
  chunks takes 1 838 ms through `pushChunk`, against 0.1 ms through
  `parseBoltArtifactXml` on the same text. That is the O(n²) the spec's Problem
  section names as the bug to fix. decisions.md "Spec 02 · Execute" says the
  Contracts signature prevents a resume index. Contracts only list internal
  shapes, so an added optional field is additive.
  `docs/learn/02-artifact-xml-package.md:63-70` (the table that says "~100 KB"
  scanned) also states that finished text is never re-read, which is wrong for a
  single large file. · fix: keep the open action's scan state on the parser:
  `openActionContentSoFar`, `openActionPieceStartIndex`,
  `openActionSearchFromIndex`. Let the scanner accept an optional resume state,
  for example
  `readCdataContentUntilClosingTag({ text, startIndex, closingTagName, resumeFrom? })`,
  and return the state when it answers `not_closed_yet`. The next chunk then
  resumes at the last undecided `]]>`, not at the action start. Add a test that
  counts scanner work, or one that checks a resumed parse gives the same result
  as a fresh one. Then correct the learning-note table. → fixed in
  packages/generated-artifact-xml/src/incremental-bolt-parser.ts:258 (+
  packages/generated-artifact-xml/src/xml-scanner.ts:100, :186) (test:
  packages/generated-artifact-xml/src/review-fixes.test.ts::F1 (R8, Q6) the open
  action is not rescanned from its start > one ~1 MB JSX file pushed in
  8-character chunks parses in linear time and matches one-shot parsing)

- **F2 · blocker · correctness (R12)**
  `packages/generated-artifact-xml/src/edits-xml-parser.ts:186` — intent: ignore
  prose before `<edits` and read `base` from the element. · failure:
  `findElementStartIndex(reply, 'edits', 0)` takes the first `<edits` followed
  by whitespace, `>` or `/`, and that includes prose that mentions the tag.
  Input
  `'I will return an <edits> element.\n<edits base="rev_1"><edit path="a.ts" op="delete"/></edits>'`
  returns `baseRevisionId: null` with `problems: []`. The prose `<edits>` is
  taken as the element, so the real `base="rev_1"` is never read. A model asked
  to reply in `<edits>` easily writes such a sentence. Spec 04 then loses the
  base revision the edits were written against, and no problem tells it so. ·
  fix: when more than one `<edits` candidate exists, pick the first opening tag
  that has a `base` attribute, falling back to the last candidate. Add a fixture
  or test with prose naming `<edits>` before the real element. → fixed in
  packages/generated-artifact-xml/src/edits-xml-parser.ts:202 (test:
  packages/generated-artifact-xml/src/review-fixes.test.ts::F2 (R12) prose that
  names <edits> before the real element > reads base from the real <edits>
  element, not from a prose mention)

- **F3 · major · correctness (R7)**
  `packages/generated-artifact-xml/src/incremental-bolt-parser.ts:143` — intent:
  read `artifactId` and `title` from the `<boltArtifact>` tag and ignore prose
  before it (E6). · failure: the same first-match problem as F2. Input
  `'I will write a <boltArtifact> for you.\n<boltArtifact id="x" title="T">…</boltArtifact>'`
  returns `artifactId: null, title: null`. The prose tag is announced through
  `onArtifactMetadata` and the real tag is skipped. Files still parse. · fix:
  accept an artifact start only when its opening tag carries an `id` attribute,
  or else keep searching. Add the case to TP09. → fixed in
  packages/generated-artifact-xml/src/incremental-bolt-parser.ts:181 (test:
  packages/generated-artifact-xml/src/review-fixes.test.ts::F3 (R7, E6) prose
  that names <boltArtifact> before the real element > one-shot parsing reads id
  and title from the real <boltArtifact> tag)

- **F4 · major · correctness (R12, R13)**
  `packages/generated-artifact-xml/src/edits-xml-parser.ts:203, 208` — intent:
  the `<summary>` is free text, and edits are the `<edit>` elements after it. ·
  failure: `readSummary` reads the summary, but the edit loop starts again at
  `editsTagEndIndex + 1`, which is before the summary. Any `<edit …>` text
  inside the summary's CDATA is then parsed as a real edit. Input
  `'<edits base="r"><summary><![CDATA[see <edit path="x.ts" op="delete"/> note]]></summary><edit path="a.ts" op="delete"/></edits>'`
  returns two edits, including a phantom `delete x.ts`, and no problem. A
  summary that only mentions `<edit>` adds a false "has no path" problem. · fix:
  have `readSummary` return its `endIndex`, and start `scanPosition` there when
  a summary was read. Add a test with a summary that contains `<edit` text. →
  fixed in packages/generated-artifact-xml/src/edits-xml-parser.ts:253 (test:
  packages/generated-artifact-xml/src/review-fixes.test.ts::F4 (R12, R13) <edit>
  text inside the summary > an <edit> written inside the summary CDATA is not
  parsed as an edit)

- **F5 · major · errors and validation (R13)**
  `packages/generated-artifact-xml/src/edits-xml-parser.ts:104-113, 146-147` —
  intent: Changes step 8.3 allows a self-closing or empty `<edit>` for `delete`
  only. Edits parsing should skip malformed edits with a problem. · failure:
  `<edit path="a.ts" op="rewrite"/>` (or `op="rewrite"></edit>`) is accepted as
  `{ operation: 'rewrite', content: '\n' }` with no problem. The probe
  `'<edits base="r"><edit path="a.ts" op="create"/></edits>'` returns a create
  with content `'\n'` and `problems: []`. Spec 04 would replace a whole file
  with an empty one when the model drops the body. · fix: in `convertRawEdit`,
  when op is `create` or `rewrite` and `rawEdit.content.trim() === ''`, skip the
  edit with a problem such as
  `'Edit for <path> has op="rewrite" but no content.'`. Add a test. → fixed in
  packages/generated-artifact-xml/src/edits-xml-parser.ts:112 (test:
  packages/generated-artifact-xml/src/review-fixes.test.ts::F5 (R13) create or
  rewrite without content > a self-closing rewrite is skipped with a problem,
  and the next edit is kept)

## Checked and fine

- Spec coverage: R1–R7 and R9–R16 built. Every TP01–TP26 row has asserting tests
  (99 pass, 0 fail). Nothing from Out of scope was built: the web replay parser
  and `artifact-parser.ts` are untouched.
- index.test.ts: the change is spec-authorized by Changes step 10 and was
  written at TDD stage. `shasum -c tests/02-tests.sha` passes for all 21 test
  and fixture files, so no test was changed during execute to make it pass.
- Layers: pure package. The scanner, normalization and CDATA helpers are each
  shared and used in one way only (`generated-file-normalization.ts` is used by
  both the Bolt and edits parsers).
- Errors and validation: `SnapshotXmlFormatError` is thrown for wrong schema,
  missing project, unclosed file or files element, and count mismatch. The
  probes found no swallowed errors.
- Security and tenancy: no entry points, secrets or I/O (path safety is deferred
  to spec 04 by Q4).
- Data: no migrations or queries.
- Tests: names describe scenarios. TP11/TP23 assert handler call logs, which the
  spec sets as the observable contract. No skip/only, no mock-call assertions.
- Blast radius: the public types and signatures are unchanged from spec 00. The
  index adds `SNAPSHOT_SCHEMA_NAME` and `SnapshotXmlFormatError`, which is
  additive. Importers are
  `packages/project-revisions/src/search-replace/apply-file-edits.ts` (types
  only) and the declared-dependency tests.
  `bunx turbo run check-types --filter=@repo/generated-artifact-xml` passes. The
  full monorepo check-types, lint, build and format were not run.
- Repo checks: `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` prints `OK`.

## Lead verification

- F1 · confirmed — `incremental-bolt-parser.ts:182-188` leaves `scanPosition`
  before the open action, and `appendTextAndCheckIfScanCanProgress` (:109-112)
  rescans on any chunk with `>`; R8 says "scan each character only once" and
  Q6's default says remember where the `]]>` search stopped.
- F2 · confirmed — probe:
  `'I will return an <edits> element.\n<edits base="rev_1">…'` →
  `baseRevisionId: null`, `problems: []`.
- F3 · confirmed — `readArtifactMetadata` (:143) takes the first `<boltArtifact`
  regardless of whether it is followed by a real element; same shape as F2.
- F4 · confirmed — probe: summary CDATA containing
  `<edit path="x.ts" op="delete"/>` yields a phantom `delete x.ts`; edit loop
  starts at `editsTagEndIndex + 1`, not after the summary.
- F5 · confirmed — probe: `<edit path="a.ts" op="rewrite"/>` → rewrite with
  content `"\n"`, no problem. Spec Changes step (line 266) allows
  self-closing/empty only for `delete`.

## Fixes

All paths below are in the worktree
`../Unlovable-worktrees/001-architecture-revamp-02`. No spec, existing test or
fixture was edited: `shasum -c tests/02-tests.sha` still prints OK for all 21
files. The new tests are in
`packages/generated-artifact-xml/src/review-fixes.test.ts` (14 tests). Red run
before any production change: 12 fail, 2 pass. The 2 that passed are guards that
must stay green: "a read resumed from the returned state gives the same result
as a fresh read" and "a self-closing or empty delete is still accepted without a
problem". Green run after the fixes: 113 pass, 0 fail (99 existing + 14 new).

- **F1** — files: `xml-scanner.ts`, `incremental-bolt-parser.ts`,
  `docs/learn/02-artifact-xml-package.md`.
  - The frozen `readCdataContentUntilClosingTag` keeps its exact signature and
    results. TP02 asserts `toEqual({ status: 'not_closed_yet' })`, so the resume
    state could not be added to its result. It now delegates to a new, additive
    `readCdataContentWithResumeState({ …, resumeFrom? })`, which returns a
    `CdataResumeState` (`mode`, `content`, `pieceStartIndex`, `searchFromIndex`)
    on `not_closed_yet`. The search resumes at the end of the text minus 2, or
    at the last `]]>` the stream has not decided yet.
  - `dropDecidedText` moves decided content into the state and keeps only the
    undecided tail.
  - The parser holds an `openAction`, and `scanNextStep` resumes it directly
    (there is no `</boltArtifact>` search across the open action any more).
    `dropFinishedText` trims the buffer after each push.
  - Root cause found while fixing: a resume index alone was not enough (3.6 s).
    `bufferedText += chunk` followed by `indexOf` flattens the whole rope string
    on every chunk, so the buffer has to be trimmed.
  - The `>`-skip heuristic was removed. It is no longer needed, and it would
    break R8 now that the metadata step waits for `<boltAction`.
  - Tests:
    - "a not-closed CDATA read returns a resume position at the end of the
      text…" (red: `undefined` vs ≥ 1028)
    - "a ]]> that the stream has not decided yet is where the next read resumes"
      (red: `undefined` vs 28)
    - "one ~1 MB JSX file pushed in 8-character chunks parses in linear time…"
      (red: 5 245 ms vs a bound of < 1 500 ms; green: the whole F1 block runs in
      about 60 ms)
    - resume-equals-fresh for every cut point (guard)
  - The timing bound is about 25× the green time and about 3.5× below the red
    time. The two scanner tests are the deterministic check.
  - The learning note §4 now describes the resume state and the buffer trim,
    with the measured row added.
- **F2** — files: `edits-xml-parser.ts` (`findEditsOpeningTag`) and
  `xml-scanner.ts` (`findLastOpeningTagBefore`).
  - Rule: take the last `<edits` opening tag before the element's content, which
    is the first `<summary`, `<edit` or `</edits>` after the first candidate (or
    the end of the reply).
  - The fence and prose fixtures (TP16) still pass.
  - Test: "reads base from the real <edits> element, not from a prose mention"
    (red: `baseRevisionId: null`; green: `rev_1`).
- **F3** — files: `incremental-bolt-parser.ts` (`readArtifactMetadata`).
  - Same rule: wait for the first `<boltAction` or `</boltArtifact>`, then take
    the last `<boltArtifact` opening tag before it.
  - Metadata is still announced once and before the first file (TP11 passes).
  - Tests: "one-shot parsing reads id and title from the real <boltArtifact>
    tag" (red: `null` vs `"x"`) and "streaming announces the real metadata once,
    before the file, even one character at a time" (red: an extra
    `metadata null null` entry).
  - Known limit: prose that names `<boltAction>` or `<edit>` before the real
    element is still misread. This was already true before the fix and is not in
    this finding.
- **F4** — files: `edits-xml-parser.ts`.
  - `readSummary` now returns `{ summary, endIndex }`, and the edit loop starts
    at `endIndex`.
  - Tests: "an <edit> written inside the summary CDATA is not parsed as an edit"
    (red: a phantom `delete x.ts`) and "a summary that only mentions <edit> adds
    no false "has no path" problem" (red: a spurious problem).
- **F5** — files: `edits-xml-parser.ts` (`convertRawEdit`).
  - Decision, per spec Changes step 8.3 (line 266): only `delete` may be empty.
    A `create` or `rewrite` whose content is empty or whitespace-only is skipped
    with the problem
    `Edit for <path> has op="<op>" but no content, so it was skipped.`
  - Tests: four cases (self-closing create, self-closing rewrite, empty rewrite
    element, whitespace-only create CDATA) via `test.each`. Red: the edit was
    accepted with content `"\n"` and no problem. A guard checks that an empty
    delete is still accepted.
  - Not recorded in `decisions.md`, because this agent may only edit the
    worktree and the review file. The lead should add it there.
- Verify:
  - `bun test packages/generated-artifact-xml`: pass (113/0).
  - `bunx turbo run check-types --filter=@repo/generated-artifact-xml`: pass.
  - `bash .claude/scripts/repo-checks.sh <wt> 347f6ea`: OK.
  - Prettier was run on the changed files.
  - Lint does not cover this package (it has no lint script).
  - The full monorepo check-types, lint, build and `format:check` were not run
    (they are outside quick verify).

## Result

Findings: 2 blockers (F1, F2), 3 majors (F3, F4, F5), 0 minors. All 5 confirmed
by lead, all 5 fixed by review-fixer with red-then-green tests in
`packages/generated-artifact-xml/src/review-fixes.test.ts` (14 tests). Open: 0
blockers, 0 majors.

Known limit (pre-existing, not a finding): prose that names `<boltAction>` or
`<edit>` before the real element can still be misread.

Verify (in `../Unlovable-worktrees/001-architecture-revamp-02`, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (artifact-xml has no lint
  script, so lint does not cover it)
- `bun run format:check` → fail (`Code style issues found in 45 files`, all
  base-commit files;
  `prettier --check packages/generated-artifact-xml docs/learn/02-artifact-xml-package.md`
  → pass)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` (root) → fail: 261 pass, 3 fail, 1 error, all outside spec 02
  (`codeGeneration dependencies > TP20`, `migrations against Postgres > TP05`,
  `TP38`). Those suites pass when run from their own workspace (codeGeneration
  41/0, db 10/0); spec 02 touches no file there.
- `bun test packages/generated-artifact-xml` → pass (113 pass, 0 fail)
- `bunx turbo run build --filter='!mobile'` → pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen <wt> tests/02-tests.sha` → OK
- Mobile checks → not run (no mobile change)

Ready: yes
