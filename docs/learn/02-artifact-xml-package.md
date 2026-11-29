# 02 — Shared artifact XML package

Feature `001-architecture-revamp`, spec 02. This spec fills in
`@repo/generated-artifact-xml`: every function that reads or writes the XML
formats the model and our storage use.

## 1. What Bolt XML and CDATA are

When the model creates an app it answers in **Bolt XML**:

```xml
<boltArtifact id="todo-app" title="Todo App">
<boltAction type="file" filePath="src/App.tsx"><![CDATA[
export default function App() {
  return <h1>Todos</h1>;
}
]]></boltAction>
<boltAction type="shell"><![CDATA[npm install]]></boltAction>
</boltArtifact>
```

Code is full of `<`, `>` and `&`, which XML treats as special. A **CDATA**
section (`<![CDATA[ … ]]>`) says "everything in here is plain text". It ends at
the first `]]>`.

## 2. Why `]]>` broke the old parser

The old parser
(`apps/code-generation-worker/src/features/code-generation/artifact-parser.ts:63`)
used one regex:

```ts
/<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
```

`[\s\S]*?` stops at the first `]]>`. A file with
`const isAbove = matrix[a[i]]>0;` contains `]]>`, so the regex either cut the
file there or skipped it. The proper way to write `]]>` inside CDATA is to split
the section: `]]]]><![CDATA[>` (close after `]]`, open a new section, then `>`).
`escapeTextForCdata` does this for everything we write.

## 3. How the scanner decides if `]]>` is really the end

`readCdataContentUntilClosingTag` in `xml-scanner.ts` walks the text with
`indexOf`. For every `]]>` it looks at the next non-whitespace text:

| Next text                  | Meaning                                     |
| -------------------------- | ------------------------------------------- |
| `<![CDATA[`                | escaped `]]>`: join both pieces, keep going |
| `</boltAction>`            | the real end of the content                 |
| a start of either (stream) | not closed yet: wait for more text          |
| anything else              | the `]]>` is code: keep it, look further    |

The same helper reads `<file>`, `<edit>`, `<title>`, `<summary>`, `<user>` and
`<output>`, so every format follows one rule.

## 4. Why the incremental parser keeps a `scanPosition`

While the model streams, the worker used to re-parse the whole growing text
every 2 s. For a reply of `n` characters read in `k` steps that is roughly
`n × k / 2` characters scanned — O(n²).

`IncrementalBoltArtifactParser` remembers two things so every character is read
once, even for one very large file:

- `scanPosition`, the index after the last finished action. Finished text is
  dropped from the buffer, and each new chunk is scanned from there.
- For the action that is still open, where its `]]>` search stopped
  (`readCdataContentWithResumeState` returns a `CdataResumeState`). The next
  chunk resumes at that point — or at the last `]]>` the stream has not decided
  yet — instead of at the start of the action. `dropDecidedText` moves the
  decided content into that state, so the buffer only holds the undecided tail.

| Reply size                          | Re-parse every chunk (1 000 chunks) | Resume state |
| ----------------------------------- | ----------------------------------- | ------------ |
| 10 KB                               | ~5 MB scanned                       | ~10 KB       |
| 100 KB                              | ~50 MB scanned                      | ~100 KB      |
| one 1 MB `.tsx` file, 8-char chunks | several seconds (measured)          | ~60 ms       |

Why the buffer must be trimmed too: `bufferedText += chunk` followed by
`indexOf` makes the JavaScript engine copy the whole growing string into one
flat string on every chunk. Remembering an index alone does not stop that copy;
keeping only the unfinished tail does.

Prose may mention a tag before the real element ("I will write a
`<boltArtifact>` for you."). The parser waits for the first `<boltAction` and
takes the last `<boltArtifact` opening tag before it; `parseEditsXml` does the
same with `<edits` and the first `<summary>`, `<edit>` or `</edits>`.

`parseBoltArtifactXml` is just "push the whole text into the incremental parser
and call `finish()`", so the streaming and one-shot results can never disagree.

## 5. Snapshot format and edits format side by side

```xml
<!-- One revision of a project (stored by spec 03) -->
<project id="p1" revision="r2" parent="r1" stack="vite-react"
         schema="unlovable/snapshot@2" createdAt="2026-11-28T10:00:00.000Z">
  <meta><title><![CDATA[Todo App]]></title></meta>
  <files count="1">
    <file path="src/App.tsx" lang="typescript" sha256="…" bytes="58"><![CDATA[…]]></file>
  </files>
</project>
```

```xml
<!-- The model's change to an existing project (applied by spec 04) -->
<edits base="r2">
  <summary><![CDATA[Darkened the hero.]]></summary>
  <edit path="components/hero.tsx" op="patch"><![CDATA[
<<<<<<< SEARCH
    <section className="bg-white">
=======
    <section className="bg-primary">
>>>>>>> REPLACE
]]></edit>
  <edit path="old.tsx" op="delete"/>
</edits>
```

The snapshot parser is **strict** (we wrote the file; anything odd is a bug, so
it throws `SnapshotXmlFormatError`). The edits parser is **forgiving** (the
model wrote it; a broken edit is skipped and a sentence goes into `problems`).

## 6. Files in reading order

1. `xml-scanner.ts` — the CDATA reader, attribute reader and entity helpers.
2. `cdata.ts`, `generated-file-normalization.ts`, `file-language.ts`.
3. `incremental-bolt-parser.ts`, then `bolt-artifact-parser.ts`.
4. `bolt-xml-serializer.ts`, `snapshot-xml.ts`, `turn-transcript-xml.ts`.
5. `edits-xml-parser.ts` — the SEARCH/REPLACE state machine is drawn at the top.

## 7. Glossary

- **CDATA** — an XML section whose text is not interpreted; ends at `]]>`.
- **Escape** — rewriting text so a format's special characters stay literal (`&`
  → `&amp;` in attributes, `]]>` → `]]]]><![CDATA[>` in CDATA).
- **Scanner** — code that walks text by position (`indexOf`, `slice`) instead of
  matching it with one big pattern.
- **Idempotent parse** — parsing the same text twice, or in different chunk
  sizes, gives the same result.
- **Truncation** — the stream stopped early; the parser reports the cut file in
  `incompleteFilePath` and sets `isComplete` to `false`.
