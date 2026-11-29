# Spec 04 test manifest — review phase (25 green, + 2 fixer tests)

Worktree `../Unlovable-worktrees/001-architecture-revamp-04`, base `347f6ea`
(spec 00). Snapshot: `tests/04-tests.sha` (9 test files, 7 fixtures, 1 fixture
loader).

- TP01 · R4 ·
  packages/project-revisions/src/search-replace/levenshtein-distance.test.ts::TP01
  kitten/empty/identical distance + similarity · green · levenshtein, fuzzy
  modules not created
- TP02 · R8 ·
  packages/project-revisions/src/search-replace/edit-file-paths.test.ts::TP02
  strip ./, backslashes; reject empty/absolute/parent · green · edit-file-paths
  module not created
- TP03 · R1, R2 ·
  packages/project-revisions/src/search-replace/exact-matcher.test.ts::TP03
  single found, repeat ambiguous, missing not found · green · exact-matcher
  module not created
- TP04 · R3 ·
  packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts::TP04
  indentation-drift, tabs-file, two-window ambiguous · green · whitespace
  matcher module not created
- TP05 · R3, R9 ·
  packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts::TP05
  trailing-space and CRLF fixtures · green · dispute resolved review 04 F1
  (engine CRLF → exact)
- TP06 · R4 ·
  packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts::TP06
  near-miss typo at 0.9 found, 0.99 not · green · fuzzy-matcher module not
  created
- TP07 · R4 ·
  packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts::TP07 tie,
  over-limit file, over-limit search not found · green · fuzzy-matcher module
  not created
- TP08 · R5, R6 ·
  packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts::TP08
  middle block fails, empty SEARCH, weakest strategy · green · per-file apply
  module not created
- TP09 · R1, R5 ·
  packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts::TP09
  block-order-dependency fixture applies in order · green · per-file apply
  module not created
- TP10 · R7 ·
  packages/project-revisions/src/search-replace/apply-file-edits.test.ts::TP10
  create/rewrite/delete/patch success and failure reasons · green ·
  applyFileEditsToFiles stub throws NotImplementedYetError
- TP11 · R8, R9 ·
  packages/project-revisions/src/search-replace/apply-file-edits.test.ts::TP11
  mixed reply sorted, ordered, real changes only · green · applyFileEditsToFiles
  stub throws NotImplementedYetError
- TP12 · R2 ·
  packages/project-revisions/src/search-replace/apply-file-edits.test.ts::TP12
  ambiguous anchor leaves base content · green · applyFileEditsToFiles stub
  throws NotImplementedYetError
- TP13 · R10 · packages/project-revisions/src/unified-diff.test.ts::TP13 three
  sorted git sections, /dev/null sides · green · diff stub throws
  NotImplementedYetError
- TP14 · R11 · packages/project-revisions/src/unified-diff.test.ts::TP14
  sections round-trip, no trailing newline · green · diff stub throws
  NotImplementedYetError
- TP15 · R1, R9 ·
  packages/project-revisions/src/search-replace/apply-file-edits.property.test.ts::TP15
  200 seeded one-line changes apply exactly · green · applyFileEditsToFiles stub
  throws NotImplementedYetError
- TP16 · R10, R11 ·
  packages/project-revisions/src/search-replace/apply-file-edits.property.test.ts::TP16
  200 seeded file-set pairs round-trip · green · diff stub throws
  NotImplementedYetError
- TP17 · R3 ·
  packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts::TP17
  trailing newline adds no blank line · green · whitespace matcher module not
  created
- TP18 · R3 ·
  packages/project-revisions/src/search-replace/whitespace-tolerant-matcher.test.ts::TP18
  leading blank SEARCH line re-indents correctly · green · whitespace matcher
  module not created
- TP19 · R2 ·
  packages/project-revisions/src/search-replace/exact-matcher.test.ts::TP19
  overlapping repeats are ambiguous · green · exact-matcher module not created
- TP20 · R1 ·
  packages/project-revisions/src/search-replace/exact-matcher.test.ts::TP20
  dollar patterns inserted literally · green · exact-matcher module not created
- TP21 · R2, R3 ·
  packages/project-revisions/src/search-replace/apply-patch-edit-to-file.test.ts::TP21
  whitespace double hit is ambiguous · green · per-file apply module not created
- TP22 · R9 ·
  packages/project-revisions/src/search-replace/apply-file-edits.test.ts::TP22
  CRLF create/rewrite/base/block normalized to LF · green ·
  applyFileEditsToFiles stub throws NotImplementedYetError
- TP23 · R4 ·
  packages/project-revisions/src/search-replace/fuzzy-matcher.test.ts::TP23
  SEARCH longer than file; single window · green · fuzzy-matcher module not
  created
- TP24 · R8 ·
  packages/project-revisions/src/search-replace/edit-file-paths.test.ts::TP24 ..
  rejected only as whole segment · green · edit-file-paths module not created
- TP25 · R10, R11 · packages/project-revisions/src/unified-diff.test.ts::TP25
  added/removed empty file sections · green · diff stub throws
  NotImplementedYetError
- F2 · R3 ·
  packages/project-revisions/src/search-replace/line-window-blank-lines.test.ts::
  blank lines copied into SEARCH and REPLACE (2 tests) · green · review 04
  fixer, red before fix
