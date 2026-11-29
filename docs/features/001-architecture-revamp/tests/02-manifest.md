# Test manifest — spec 02 artifact-xml-package

Worktree: `../Unlovable-worktrees/001-architecture-revamp-02` · base
`feat/001-architecture-revamp-00 @ 347f6ea` · snapshot `tests/02-tests.sha`.
Fixtures: `packages/generated-artifact-xml/src/__fixtures__/` (12 files).

- TP01 · R1, R2, R7 ·
  packages/generated-artifact-xml/src/xml-scanner.test.ts::TP01 (4 tests) ·
  green · module xml-scanner.ts does not exist
- TP02 · R1, R8 · packages/generated-artifact-xml/src/xml-scanner.test.ts::TP02
  answers not closed yet when … (7 cases) · green · module xml-scanner.ts does
  not exist
- TP03 · R16 · packages/generated-artifact-xml/src/file-language.test.ts::TP03
  (21 cases) · green · stub throws NotImplementedYetError
- TP04 · R9 ·
  packages/generated-artifact-xml/src/bolt-xml-serializer.test.ts::TP04 (2
  tests) · green · stub throws NotImplementedYetError
- TP05 · R1, R2 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP05 (2
  tests) · green · stub throws NotImplementedYetError
- TP06 · R3 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP06 shell
  actions become trimmed shell commands… · green · stub throws
  NotImplementedYetError
- TP07 · R4, R5 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP07
  duplicate and ./-prefixed paths collapse… · green · stub throws
  NotImplementedYetError
- TP08 · R6 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP08 a
  stream cut inside a file… · green · stub throws NotImplementedYetError
- TP09 · R7 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP09 (3
  tests) + xml-scanner.test.ts::TP09 (2 tests) · green · stub throws; scanner
  module missing
- TP10 · R8 ·
  packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts::TP10 (14
  cases, 7 fixtures) · green · stub throws NotImplementedYetError
- TP11 · R8 ·
  packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts::TP11 (2
  tests) · green · stub throws NotImplementedYetError
- TP12 · R9 ·
  packages/generated-artifact-xml/src/bolt-xml-serializer.test.ts::TP12 (2
  tests) + xml-scanner.test.ts::TP12 · green · stub throws; scanner module
  missing
- TP13 · R10 · packages/generated-artifact-xml/src/snapshot-xml.test.ts::TP13 (3
  tests) · green · xml-scanner module and snapshot exports missing
- TP14 · R11 · packages/generated-artifact-xml/src/snapshot-xml.test.ts::TP14 (4
  tests) · green · SnapshotXmlFormatError export missing
- TP15 · R12 ·
  packages/generated-artifact-xml/src/edits-xml-parser.test.ts::TP15 (4 tests) ·
  green · stub throws NotImplementedYetError
- TP16 · R12 ·
  packages/generated-artifact-xml/src/edits-xml-parser.test.ts::TP16 a reply
  wrapped in a markdown fence… · green · stub throws NotImplementedYetError
- TP17 · R13 ·
  packages/generated-artifact-xml/src/edits-xml-parser.test.ts::TP17 malformed
  edits are skipped one by one… · green · stub throws NotImplementedYetError
- TP18 · R14 ·
  packages/generated-artifact-xml/src/edits-xml-parser.test.ts::TP18 (2 tests) ·
  green · stub throws NotImplementedYetError
- TP19 · R15 ·
  packages/generated-artifact-xml/src/turn-transcript-xml.test.ts::TP19 (3
  tests) · green · module xml-scanner.ts does not exist
- TP20 · R9 · packages/generated-artifact-xml/src/index.test.ts::TP20 no
  exported function throws NotImplementedYetError… · green · every export is
  still stubbed
- TP21 · R12 ·
  packages/generated-artifact-xml/src/edits-xml-parser.test.ts::TP21 a
  self-closing delete followed by a create… · green · stub throws
  NotImplementedYetError
- TP22 · R3, R5 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP22 a
  self-closing file action does not swallow… · green · stub throws
  NotImplementedYetError
- TP23 · R4, R8 ·
  packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts::TP23 a
  path written twice is announced twice… · green · stub throws
  NotImplementedYetError
- TP24 · R10 · packages/generated-artifact-xml/src/snapshot-xml.test.ts::TP24 (2
  tests) · green · xml-scanner module and snapshot exports missing
- TP25 · R7 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP25 a >
  inside a quoted attribute value… · green · stub throws NotImplementedYetError
- TP26 · R6 ·
  packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts::TP26 (2
  tests) · green · stub throws NotImplementedYetError

Already green by design: the 9 `TP20 <name> is exported as a function or class`
cases (the spec 00 stubs already export every name); see decisions.md. Run:
`bun test packages/generated-artifact-xml` → 76 tests, 67 fail, 9 pass.

Execute (2026-11-28): all 26 rows green.
`bun test packages/generated-artifact-xml` → 99 pass, 0 fail.
