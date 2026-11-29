# Spec 02 — Shared artifact XML package

Feature: 001-architecture-revamp · Task: T02 · Tier: standard · P: P4,P5,P7 ·
Depends: T00

## Problem

The model's Bolt XML is parsed with one regex,
`/<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g`
(`apps/code-generation-worker/src/features/code-generation/artifact-parser.ts:63`).
Any file that contains `]]>` — `matrix[a[i]]>0`, nested generics next to an
index, minified code — ends the CDATA early and the file is cut. Unknown action
types silently become `shell` (`artifact-parser.ts:47-58`), duplicate
`filePath`s are kept as two files (`:80-88`), and a stream cut off mid-file just
drops that file with no signal. During streaming the whole growing document is
re-parsed every 2 s (`sandbox-preview-runner.ts:241-259`), which is O(n²). The
web app has its own copy of the parser
(`apps/web/features/playground/utils/replay-artifact-xml.ts`). There is no
format for revision snapshots, no parser for the SEARCH/REPLACE edit format of
`docs/architecture-revamp.html` § Diff-based updates, and no turn transcript
format.

When this task is done, `@repo/generated-artifact-xml` implements every function
spec 00 § F declared: a scanner-based Bolt parser that survives `]]>` in code,
an incremental parser that scans each character once, a CDATA escaper, a Bolt
serializer, the `unlovable/snapshot@2` serializer and strict parser, an edits
parser, a turn transcript serializer and a file-language helper — all pure
functions with fixture tests.

## Requirements

- **R1** (P7) When `parseBoltArtifactXml` reads a `<boltAction>` whose CDATA
  contains `]]>` that is not followed (after optional whitespace) by
  `</boltAction>` or `<![CDATA[`, the parser shall keep that `]]>` as part of
  the file content.
- **R2** (P7) When a CDATA section ends with `]]>` immediately followed by
  `<![CDATA[`, the parser shall join both sections into one content string (the
  standard escaped form `]]]]><![CDATA[>` becomes `]]>`).
- **R3** (P7) The parser shall return `type="file"` actions with a `filePath` as
  files, `type="shell"` contents as `shellCommands`, and record every other
  action type in `ignoredActionTypes` without treating it as shell.
- **R4** (P7) When two file actions share a normalized path, the parser shall
  keep only the last one, placed at the position of that last occurrence.
- **R5** (P7) The parser shall normalize file paths (backslashes to `/`, strip a
  leading `./`) and file contents (drop one leading newline, trim trailing
  whitespace, end with exactly one `\n`).
- **R6** (P7) If the document ends before a file action's content closes, then
  the parser shall not return that file, shall set `isComplete` to `false` and
  `incompleteFilePath` to its path.
- **R7** (P7) The parser shall set `isComplete` to `true` only when it saw
  `</boltArtifact>`, and read `artifactId` and `title` from the `<boltArtifact>`
  attributes (decoding `&quot; &apos; &lt; &gt; &amp;`).
- **R8** (P7) When chunks are pushed into `IncrementalBoltArtifactParser`, it
  shall scan each character only once, call `onArtifactMetadata` once and
  `onFileCompleted` once per closed file action, and `finish()` shall return
  exactly what `parseBoltArtifactXml` returns for the joined text.
- **R9** (P5) `escapeTextForCdata` shall replace every `]]>` with
  `]]]]><![CDATA[>`, and `serializeFilesAsBoltArtifactXml` shall produce Bolt
  XML with escaped attribute values and escaped CDATA that
  `parseBoltArtifactXml` reads back into the same files.
- **R10** (P5) `serializeRevisionSnapshotXml` shall write the
  `unlovable/snapshot@2` document with files sorted by path, and
  `parseRevisionSnapshotXml` shall read it back to the same project, revision,
  parent, stack, title and files.
- **R11** (P5) If `parseRevisionSnapshotXml` receives a document with a
  different `schema`, a missing `<project>` element, an unclosed file, or a
  `count` that does not match the number of files, then it shall throw
  `SnapshotXmlFormatError` with a sentence naming the problem.
- **R12** (P4) When `parseEditsXml` reads a model reply, it shall ignore text
  before `<edits`, read `base`, the optional `<summary>`, and every
  `<edit path op>` with op `patch`, `create`, `rewrite` or `delete`, turning
  patch content into SEARCH/REPLACE blocks.
- **R13** (P4) If an edit is malformed (unknown op, missing path, a patch block
  without `=======` or `>>>>>>> REPLACE`, an empty SEARCH, a patch with no
  blocks), then `parseEditsXml` shall skip that edit and add one sentence per
  problem to `problems`.
- **R14** (P4) If the reply ends before `</edits>`, then `parseEditsXml` shall
  set `isComplete` to `false`, drop an edit whose content is not closed, and
  record a problem naming its path.
- **R15** (P5) `serializeTurnTranscriptXml` shall write the turn transcript
  document (user message, context file list, model, prompt version, summary, raw
  model output, edit outcomes) with every free text inside escaped CDATA.
- **R16** (P5) `getLanguageFromFilePath` shall map file extensions to languages
  (`ts`/`tsx` → `typescript`, `js`/`jsx`/`mjs`/`cjs` → `javascript`, `css`,
  `scss`, `html`, `json`, `md` → `markdown`, `yml`/`yaml` → `yaml`, `svg` →
  `xml`, `sh` → `shell`, `py` → `python`) and anything else to `plaintext`.

## Decisions

- A hand-written scanner using `indexOf` instead of one regex or an XML library:
  model output is not well-formed XML (unescaped `]]>`, prose around it), and a
  scanner can make the "is this `]]>` really the end?" decision with a readable
  `if` — `decisions.md` D5, P13.
- The "really the end?" rule: a `]]>` ends the CDATA only when the next
  non-whitespace text is `</boltAction>` (or `</file>`, `</edit>`, `</summary>`,
  `</title>`, `</user>`, `</output>` for the other formats) or `<![CDATA[`.
  Everything else is content.
- `parseBoltArtifactXml` is implemented as "create an incremental parser, push
  the whole text, call `finish()`". One code path means the incremental and the
  one-shot results can never disagree (R8).
- Files missing a `filePath` are recorded in `ignoredActionTypes` as
  `'file (missing filePath)'`, because the spec 00 result type has no separate
  problems list (see Open questions).
- Snapshot parsing is strict (it reads our own output), edits parsing is
  forgiving (it reads model output) — R11 vs R13.
- File contents keep their exact characters except the normalization in R5, so
  sha256 values computed by spec 03 are stable.

## Contracts

Public types and function signatures: spec 00 § F (unchanged). Internal shapes
added here:

```ts
// xml-scanner.ts
export type CdataReadResult =
  | { status: 'closed'; content: string; endIndex: number } // endIndex = first index after the closing tag
  | { status: 'not_closed_yet' };
export function readCdataContentUntilClosingTag(input: {
  text: string;
  startIndex: number;
  closingTagName: string;
}): CdataReadResult;
export function readXmlAttributes(
  attributeText: string
): Record<string, string>;
export function decodeXmlEntities(value: string): string;
export function escapeXmlAttributeValue(value: string): string;

// snapshot-xml.ts
export const SNAPSHOT_SCHEMA_NAME = 'unlovable/snapshot@2';
export class SnapshotXmlFormatError extends Error {}

// edits-xml-parser.ts
export const SEARCH_MARKER_LINE = '<<<<<<< SEARCH';
export const DIVIDER_MARKER_LINE = '=======';
export const REPLACE_MARKER_LINE = '>>>>>>> REPLACE';
```

Snapshot document (one file per revision; spec 03 gzips it):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project id="<projectId>" revision="<revisionId>" parent="<parentRevisionId or empty>"
         stack="<techStack>" schema="unlovable/snapshot@2" createdAt="<iso>">
  <meta>
    <title><![CDATA[<title>]]></title>
  </meta>
  <files count="<n>">
    <file path="<path>" lang="<language>" sha256="<sha256>" bytes="<utf-8 byte length>"><![CDATA[<escaped content>]]></file>
  </files>
</project>
```

Turn transcript document:

```xml
<turn id="<turnId>" thread="<threadId>" kind="<kind>" base="<baseRevisionId or empty>" result="<resultRevisionId or empty>">
  <user><![CDATA[<userMessage>]]></user>
  <context files="<comma separated paths>"/>
  <assistant model="<model or empty>" promptVersion="<promptVersion or empty>">
    <summary><![CDATA[<summary or empty>]]></summary>
    <output><![CDATA[<rawModelOutput>]]></output>
  </assistant>
  <outcomes>
    <outcome path="<path>" status="applied|failed"><![CDATA[<detail>]]></outcome>
  </outcomes>
</turn>
```

Edits reply the model is asked for (spec 07 writes the prompt):

```xml
<edits base="<revisionId>">
  <summary><![CDATA[Darkened the hero.]]></summary>
  <edit path="components/hero.tsx" op="patch"><![CDATA[
<<<<<<< SEARCH
    <section className="bg-white">
=======
    <section className="bg-primary">
>>>>>>> REPLACE
]]></edit>
  <edit path="components/testimonials.tsx" op="create"><![CDATA[…full file…]]></edit>
  <edit path="old.tsx" op="delete"></edit>
</edits>
```

## Changes

1. `packages/generated-artifact-xml/src/xml-scanner.ts` (new) — the shared
   scanning helpers above. `readCdataContentUntilClosingTag` algorithm:
   1. Skip whitespace from `startIndex`. If the text there is not `<![CDATA[`,
      read plain text up to `</closingTagName>` (missing → `not_closed_yet`) and
      return it decoded with `decodeXmlEntities`.
   2. Loop: find the next `]]>` after the current CDATA start. None →
      `not_closed_yet`.
   3. Look at the text after that `]]>` with leading whitespace skipped:
      - starts with `<![CDATA[` → add the piece to `content`, move the cursor
        past `<![CDATA[`, continue the loop (escaped `]]>`);
      - starts with `</closingTagName>` → add the piece, return `closed` with
        `endIndex` after the closing tag;
      - the remaining text is shorter than `</closingTagName>` and could still
        become it (stream not finished) → `not_closed_yet`;
      - anything else → the `]]>` is part of the code: keep `]]>` in the content
        and continue searching after it.
2. `packages/generated-artifact-xml/src/cdata.ts` — replace the stub:
   `escapeTextForCdata(text) = text.replaceAll(']]>', ']]]]><![CDATA[>')`.
3. `packages/generated-artifact-xml/src/file-language.ts` — replace the stub
   with the map in R16 (plain object literal, lowercase extension lookup),
   modelled on `artifact-parser.ts:8-24`.
4. `packages/generated-artifact-xml/src/incremental-bolt-parser.ts` — replace
   the stub with `IncrementalBoltArtifactParser`. State: `bufferedText`,
   `scanPosition`, `hasPublishedMetadata`, `filesByPath: Map`,
   `fileOrder: string[]`, `shellCommands`, `ignoredActionTypes`,
   `sawArtifactEnd`, `openFilePath`. `pushChunk(text)`: append, then
   `await scanAsFarAsPossible()`. `scanAsFarAsPossible`:
   1. If metadata not published: find `<boltArtifact` and its `>` from
      `scanPosition`; when found read attributes, call `onArtifactMetadata`
      once, move `scanPosition` past `>`.
   2. Repeatedly: find the next `<boltAction` or `</boltArtifact>` from
      `scanPosition`. `</boltArtifact>` → `sawArtifactEnd = true`, stop.
      `<boltAction` without its `>` yet → stop (wait for more text).
   3. Read attributes (`type`, `filePath`). Remember `openFilePath` for files.
   4. `readCdataContentUntilClosingTag(… 'boltAction')`; `not_closed_yet` → stop
      without moving `scanPosition` back past the action start (the next chunk
      restarts from the action start; only that action's text is scanned again —
      say so in a comment).
   5. `closed` → handle by type: `file` with path → normalize path and content
      (R5), `filesByPath.set`, move the path to the end of `fileOrder`,
      `await    onFileCompleted`; `file` without path → push
      `'file (missing filePath)'` to `ignoredActionTypes`; `shell` →
      `shellCommands.push(content.trim())`; other → push the type (or
      `'(missing type)'`). Clear `openFilePath`, set `scanPosition = endIndex`.
      `finish()`: build `ParsedBoltArtifact` from the state: files in
      `fileOrder`, `isComplete = sawArtifactEnd`,
      `incompleteFilePath = openFilePath` (only when the action never closed).
      Helpers: `normalizeGeneratedFilePath(path)`,
      `normalizeGeneratedFileContent(content)`.
5. `packages/generated-artifact-xml/src/bolt-artifact-parser.ts` — replace the
   stub: `parseBoltArtifactXml(xml)` creates the incremental parser with no
   handlers, pushes the whole text, returns `finish()`. Because `pushChunk` is
   async, provide a synchronous internal `scanAsFarAsPossibleWithoutHandlers`
   path used when no handlers are given, so `parseBoltArtifactXml` stays
   synchronous (both paths call the same per-action function — no duplicated
   parsing).
6. `packages/generated-artifact-xml/src/bolt-xml-serializer.ts` — replace the
   stub: `<boltArtifact id="…" title="…">` then one
   `<boltAction type="file" filePath="…"><![CDATA[…]]></boltAction>` per file
   (attributes through `escapeXmlAttributeValue`, contents through
   `escapeTextForCdata`), then `</boltArtifact>`; newline between elements.
7. `packages/generated-artifact-xml/src/snapshot-xml.ts` — replace the stubs.
   `serializeRevisionSnapshotXml(input)`: sort files by path, write the document
   in Contracts with `lang = getLanguageFromFilePath(path)` and
   `bytes = Buffer.byteLength(content, 'utf8')`.
   `parseRevisionSnapshotXml(xml)`: Step 1 find `<project`, read attributes,
   check `schema === SNAPSHOT_SCHEMA_NAME`; Step 2 read the title CDATA; Step 3
   read `<files count>`; Step 4 loop over `<file path …>` reading content with
   `readCdataContentUntilClosingTag(… 'file')` (`not_closed_yet` → error); Step
   5 compare count; errors are `SnapshotXmlFormatError` with messages like
   `'The snapshot says it has 23 files but contains 22.'`.
8. `packages/generated-artifact-xml/src/edits-xml-parser.ts` — replace the stub.
   `parseEditsXml(xml)`:
   1. Normalize `\r\n` to `\n`. Find `<edits`; missing → return
      `{ baseRevisionId: null, summary: null, edits: [], isComplete: false, problems: ['The reply did not contain an <edits> element.'] }`.
   2. Read `base`. Read `<summary>` if it comes before the first `<edit`.
   3. Loop over `<edit …>`: read `path` (normalized like R5) and `op`; read
      content with `readCdataContentUntilClosingTag(… 'edit')` (a self-closing
      `<edit … />` or empty element is allowed for `delete`). `not_closed_yet` →
      problem `'The reply stopped in the middle of the edit for <path>.'`, stop.
   4. Turn the edit into a `FileEdit`: `create`/`rewrite` → content normalized
      like R5; `delete` → no content; `patch` →
      `readSearchReplaceBlocks(content)`; unknown op → problem
      `'Edit for <path> has an unknown op "<op>".'`.
   5. `readSearchReplaceBlocks(content)`: split into lines; walk them with a
      small state machine `'outside' | 'in_search' | 'in_replace'`; a marker
      line matches when `line.trimEnd()` equals the marker constant. Returns
      `{ blocks, problems }`. Empty SEARCH text → problem
      `'A SEARCH block for <path> is empty; use op="create" for new files.'`.
      End reached while not `'outside'` → problem
      `'A SEARCH/REPLACE block for <path> is not closed.'`. Any problem → the
      whole edit is skipped.
   6. `isComplete` = `</edits>` seen.
9. `packages/generated-artifact-xml/src/turn-transcript-xml.ts` — replace the
   stub with the turn document in Contracts.
10. `packages/generated-artifact-xml/src/index.test.ts` — the spec 00 assertion
    that `parseBoltArtifactXml` throws `NotImplementedYetError` no longer holds;
    replace the file's contents with a test that every export listed in spec 00
    § F is a function or class.
11. `packages/generated-artifact-xml/src/__fixtures__/` (new) — recorded-style
    model outputs, each a `.xml` file: `bolt-clean.xml`,
    `bolt-unescaped-cdata-end.xml` (contains `const isAbove = matrix[a[i]]>0;`
    and `type Grid = Array<Array<number>>;`), `bolt-escaped-split-cdata.xml`,
    `bolt-truncated-mid-file.xml`, `bolt-duplicate-paths.xml`,
    `bolt-unknown-action-types.xml`, `bolt-prose-before-xml.xml`,
    `edits-clean.xml`, `edits-with-indentation.xml`,
    `edits-malformed-blocks.xml`, `edits-truncated.xml`,
    `edits-in-markdown-fence.xml`.
12. Tests (new): `xml-scanner.test.ts`, `bolt-artifact-parser.test.ts`,
    `incremental-bolt-parser.test.ts`, `bolt-xml-serializer.test.ts`,
    `snapshot-xml.test.ts`, `edits-xml-parser.test.ts`,
    `turn-transcript-xml.test.ts`, `file-language.test.ts` — all in
    `packages/generated-artifact-xml/src/`.
13. `docs/learn/02-artifact-xml-package.md` (new) — learning note.

## Edge cases

- **E1** `]]>` inside generated code without escaping → kept as code (R1).
- **E2** Model escaped `]]>` correctly → joined back (R2).
- **E3** `<boltAction type="npm">` or a missing `type` → listed in
  `ignoredActionTypes`, not run as shell (R3).
- **E4** Same path written twice (`./src/App.tsx` and `src/App.tsx`) → one file,
  last content (R4, R5).
- **E5** Stream cut inside a file → that file omitted, `incompleteFilePath` set
  (R6).
- **E6** Prose or a markdown fence before `<boltArtifact>` → ignored (R7).
- **E7** Chunk boundary splits `]]>`, `<![CDATA[` or `</boltAction>` across two
  chunks → same result as one-shot parsing (R8).
- **E8** Empty file content → file returned with content `'\n'` (R5).
- **E9** Snapshot with `count="3"` but two files, or schema
  `unlovable/snapshot@1` → `SnapshotXmlFormatError` (R11).
- **E10** Edit block markers with trailing spaces → accepted (R12).
- **E11** Patch with a missing `=======` → that edit skipped, others kept,
  problem recorded (R13).
- **E12** Reply cut inside the third edit → first two returned, problem for the
  third, `isComplete` false (R14).
- **E13** User message containing `]]>` in a transcript → still valid XML (R15).

## Test plan

TDD order: scanner → language/cdata → Bolt parser → incremental → serializers →
snapshot → edits → transcript.

- **TP01** (R1, R2, E1, E2) The CDATA reader keeps an unescaped `]]>` that is
  followed by code and joins an escaped split section → content strings ·
  `packages/generated-artifact-xml/src/xml-scanner.test.ts`
- **TP02** (R1, R8, E7) The CDATA reader answers "not closed yet" when the text
  stops right after `]]` or in the middle of `</boltAction` → status ·
  `packages/generated-artifact-xml/src/xml-scanner.test.ts`
- **TP03** (R16) Known extensions map to their languages and unknown ones to
  plaintext → table of results ·
  `packages/generated-artifact-xml/src/file-language.test.ts`
- **TP04** (R9) Escaping replaces every `]]>` → exact string ·
  `packages/generated-artifact-xml/src/bolt-xml-serializer.test.ts`
- **TP05** (R1, E1) The fixture with `matrix[a[i]]>0` and nested generics parses
  into complete files with those lines intact → file contents ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP06** (R3, E3) Shell actions become shell commands and unknown types are
  listed as ignored → arrays ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP07** (R4, R5, E4, E8) Duplicate and `./`-prefixed paths collapse to one
  file with the last content, contents normalized → files ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP08** (R6, E5) The truncated fixture returns the finished files, omits the
  cut file and names it → `isComplete` false, `incompleteFilePath` ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP09** (R7, E6) Artifact id and entity-encoded title are read even with
  prose before the XML, and a complete document is marked complete → metadata,
  `isComplete` true ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP10** (R8, E7) Every Bolt fixture pushed in random chunk sizes (seeded
  generator written in the test) gives the same result as one-shot parsing →
  deep equal ·
  `packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts`
- **TP11** (R8) Metadata is announced once and each closed file once, in order,
  while chunks arrive → handler call log ·
  `packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts`
- **TP12** (R9) Files containing `]]>`, quotes and ampersands in paths survive a
  serialize → parse round trip → same files ·
  `packages/generated-artifact-xml/src/bolt-xml-serializer.test.ts`
- **TP13** (R10) A snapshot with unsorted files, unicode and `]]>` content
  round-trips and is written sorted with correct byte counts → parsed result and
  attribute values · `packages/generated-artifact-xml/src/snapshot-xml.test.ts`
- **TP14** (R11, E9) Wrong schema, missing project, unclosed file and count
  mismatch each throw `SnapshotXmlFormatError` with a clear message → error
  messages · `packages/generated-artifact-xml/src/snapshot-xml.test.ts`
- **TP15** (R12, E10) The clean and indented edit fixtures parse into patch,
  create, rewrite and delete edits with exact SEARCH/REPLACE text, base and
  summary → edits ·
  `packages/generated-artifact-xml/src/edits-xml-parser.test.ts`
- **TP16** (R12) A reply wrapped in a markdown fence with prose before it parses
  the same as the clean one → edits equal ·
  `packages/generated-artifact-xml/src/edits-xml-parser.test.ts`
- **TP17** (R13, E11) The malformed fixture skips only the broken edits and
  lists one problem each → edits and problems ·
  `packages/generated-artifact-xml/src/edits-xml-parser.test.ts`
- **TP18** (R14, E12) The truncated edits fixture returns the finished edits,
  marks incomplete and names the cut edit → result ·
  `packages/generated-artifact-xml/src/edits-xml-parser.test.ts`
- **TP19** (R15, E13) A transcript with `]]>` in the user message and model
  output can be read back by the scanner → user text and output text ·
  `packages/generated-artifact-xml/src/turn-transcript-xml.test.ts`
- **TP20** (R9) Every function and class listed in spec 00 § F is exported from
  the package entry → `typeof` checks ·
  `packages/generated-artifact-xml/src/index.test.ts`
- **TP21** (R12) A self-closing `<edit … op="delete"/>` followed by a create
  edit gives both edits and no problems → edits ·
  `packages/generated-artifact-xml/src/edits-xml-parser.test.ts`
- **TP22** (R3, R5) A self-closing `<boltAction … filePath="a.ts"/>` does not
  take the next action's content; the next file still parses → files ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP23** (R4, R8) A path written twice (`./src/App.tsx`, then `src/App.tsx`)
  is announced twice with the normalized path, and `finish()` keeps only the
  last at its position → handler log and files ·
  `packages/generated-artifact-xml/src/incremental-bolt-parser.test.ts`
- **TP24** (R10) A snapshot with a null parent, no files, or content without a
  trailing newline round-trips byte for byte (no R5 normalization) → parsed
  result · `packages/generated-artifact-xml/src/snapshot-xml.test.ts`
- **TP25** (R7) A `>` inside a quoted attribute value (`title="React > 18"`) is
  part of the value → title and files ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`
- **TP26** (R6) A stream cut inside an opening tag or inside a shell action
  keeps the finished files, drops the cut action and is not complete → result ·
  `packages/generated-artifact-xml/src/bolt-artifact-parser.test.ts`

## Out of scope

- Switching the web replay parser to this package (frontend) — later, after
  spec 99.
- Deleting
  `apps/code-generation-worker/src/features/code-generation/artifact-parser.ts`
  — spec 99.
- Gzip, sha256 and storage of snapshots — spec 03.
- Writing the edit prompt — spec 07.

## Open questions

- **Q1** `ParsedBoltArtifact` (spec 00 § F) has no `problems` list, so a file
  action without `filePath` is reported as `'file (missing filePath)'` in
  `ignoredActionTypes`. Should spec 00 add `problems: string[]`? — default: no,
  use `ignoredActionTypes` — blocks: nothing.
- **Q2** Should edits for the same path appear twice in one reply (two patch
  edits)? — default: keep both in order; spec 04 applies them one after another
  — blocks: nothing.
- **Q3** What exact text does a SEARCH/REPLACE block hold? — default: the lines
  between the markers joined with `\n`, with no trailing `\n` (spec 04 matches
  either form) — blocks: nothing; TP15, TP17 and TP18 assert this default.
- **Q4** Should the Bolt parser reject unsafe paths (`../../etc/passwd`,
  `/src/App.tsx`, `src//App.tsx`)? R5 only converts backslashes and strips `./`.
  — default: no; spec 04's `invalid_path` check and the storage layer reject
  them — blocks: nothing. (edge-case finder)
- **Q5** Should attributes in single quotes (`type='file'`) be read? — default:
  no, double quotes only, as in the old parser — blocks: nothing.
- **Q6** Changes step 4 rescans an open action from its start on every chunk,
  which is O(n²) for one very large file pushed in tiny chunks and conflicts
  with R8's "scan each character only once". — default: the implementation
  remembers where its `]]>` search inside the open action stopped, so each
  character is scanned once; no test measures it (no scan counter in the
  contract) — blocks: nothing.
- **Q7** Is a `<boltAction>` body without CDATA entity-decoded (`"&amp;amp;"` →
  `"&amp;"`)? — default: yes, as Changes step 1 says; no fixture has a body
  without CDATA — blocks: nothing.
- **Q8** Should Bolt content with `\r\n` be converted to `\n`, as
  `parseEditsXml` does? — default: no, R5 is unchanged; revisit if models send
  CRLF — blocks: nothing.
- **Q9** When the stream stops inside a `<boltAction … filePath="src/A` opening
  tag, is `incompleteFilePath` set? — default: no (`null`, the tag never
  closed); TP26 asserts only `isComplete: false` — blocks: nothing.
- **Q10** A line that is exactly `=======` inside SEARCH or REPLACE text (a
  markdown setext heading) is read as the divider. — default: the edit is
  skipped with one problem if the block becomes malformed; otherwise accepted.
  No test pins it — blocks: nothing.
- **Q11** What does a self-closing `<boltAction type="file" filePath="a.ts"/>`
  produce: an empty file (`'\n'`) or an ignored entry? — default: an empty file,
  like E8; TP22 asserts only that it does not take the next action's content —
  blocks: nothing.

## Verification

```
bun test packages/generated-artifact-xml
bunx turbo run check-types --filter=@repo/generated-artifact-xml
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-02 <base-sha>
```

The package has no lint script; say so in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. The code must read like a first-year student's
first real project. For this spec in particular:

- No big regular expressions. Use `indexOf`, `startsWith` and `slice` with a
  comment on each step (`// Find where the next action starts.`). Small regexes
  are fine for one attribute (`name="value"`).
- Name positions in the text clearly: `actionStartIndex`, `contentStartIndex`,
  `closingTagIndex`. Never `i`, `j`, `k` except in a 3-line loop.
- The edits block reader is a tiny state machine with a string state
  (`'outside' | 'in_search' | 'in_replace'`) and a `switch` — draw it as ASCII
  in the file header comment.
- Fixtures are real-looking model replies a beginner can open and read.

## Learning note

Write `docs/learn/02-artifact-xml-package.md`: what Bolt XML and CDATA are, why
`]]>` broke the old parser (show the exact failing line), how the scanner
decides if `]]>` is really the end, why the incremental parser keeps a
`scanPosition` (O(n) vs O(n²) with a tiny table), the snapshot format and the
edits format side by side, and a glossary (CDATA, escape, scanner, idempotent
parse, truncation).
