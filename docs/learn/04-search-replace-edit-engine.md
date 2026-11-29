# 04 — The SEARCH/REPLACE edit engine and the unified diff

Code: `packages/project-revisions/src/search-replace/` and
`packages/project-revisions/src/unified-diff.ts`. Spec:
`docs/features/001-architecture-revamp/specs/04-search-replace-edit-engine.md`.

## Why not let the model write line-number diffs?

A unified diff says "at line 42, remove these lines, add those". Models are bad
at counting lines: one miscounted `@@ -42,3 +42,4 @@` header and the whole patch
is rejected or, worse, lands in the wrong place. Asking for the whole file
instead is expensive and invites unrelated drift.

A SEARCH/REPLACE block has no numbers. It quotes the text to find and the text
to put in its place. The hero example from `docs/architecture-revamp.html`:

```
<<<<<<< SEARCH
    <section className="bg-white py-24">
=======
    <section className="bg-primary py-24">
>>>>>>> REPLACE
```

The server finds the quoted text, swaps it, and then computes the real unified
diff itself. The model's format is easy to write; the stored format is exact.

## The matching ladder

Each block climbs down three steps and stops at the first that answers:

1. **Exact** (`exact-matcher.ts`) — the SEARCH text appears exactly once. Twice
   or more is _ambiguous_: we refuse to guess which one was meant.
2. **Whitespace-tolerant** (`whitespace-tolerant-matcher.ts`) — compare lines
   after `trim()`. Catches a model that wrote 2-space indentation in a 4-space
   file, or dropped trailing spaces. The REPLACE lines are shifted by the
   indentation difference, copying the file's own indentation (tabs stay tabs).
3. **Fuzzy** (`fuzzy-matcher.ts`) — score every window of the same line count by
   similarity and take the best one only if it is at least
   `fuzzyMinimumSimilarity` and beats the runner-up by
   `FUZZY_MATCH_MINIMUM_LEAD`. Only runs for files ≤ 3000 lines and SEARCH ≤ 120
   lines, so a huge file cannot stall a worker.

The result reports the weakest step any block needed (`exact` < `whitespace` <
`fuzzy`), so the worker knows how much guessing went on.

## Levenshtein distance, worked

The fewest single-character insertions, deletions or substitutions to turn one
text into another. `kitten` → `sitting` is 3: k→s, e→i, insert g. For `ab` →
`ac` the grid is:

```
        ""  a   c
    ""   0  1   2
    a    1  0   1
    b    2  1   1
```

Each cell is the minimum of (left + 1), (up + 1), (diagonal + 0 if the letters
match, else + 1). The code keeps only two rows. Similarity is
`1 - distance / longerLength`, and two empty texts are fully similar (1).

## Why each file is all-or-nothing

If block 2 of 3 fails, blocks 1 and 3 are not applied either. A half-edited file
would show the model inconsistent code in the next self-correct prompt (spec
07). An unchanged file plus "block 1 failed: search_not_found" is a clean
starting point.

## Reading a unified diff

```
diff --git a/modify.ts b/modify.ts
--- a/modify.ts
+++ b/modify.ts
@@ -1,3 +1,3 @@
 line 1
-line 2
+line two
 line 3
```

- `---` is the old file, `+++` the new one; `/dev/null` means "did not exist"
  (an added file has `--- /dev/null`, a removed one `+++ /dev/null`).
- `@@ -1,3 +1,3 @@` is a _hunk_ header: old lines 1–3 become new lines 1–3.
- Lines starting with a space are _context_ (3 of them around each change), `-`
  lines are removed, `+` lines are added.
- `\ No newline at end of file` marks a last line without `\n`.

## Try it

```
cd packages/project-revisions
bun repl
> const { applyFileEditsToFiles, createUnifiedPatchBetweenFileSets } = await import('./src/index.ts')
> const base = [{ path: 'a.ts', content: 'const a = 1;\n' }]
> const result = applyFileEditsToFiles({ baseFiles: base, edits: [{ operation: 'patch', path: 'a.ts', blocks: [{ search: 'a = 1', replace: 'a = 2' }] }], fuzzyMinimumSimilarity: 0.9 })
> createUnifiedPatchBetweenFileSets({ baseFiles: base, nextFiles: result.files }).patchText
```

## Glossary

- **Anchor** — the SEARCH text the engine looks for.
- **Ambiguity** — the anchor matches more than one place; the engine fails
  rather than guess.
- **Similarity** — a number from 0 to 1 saying how alike two texts are (1 =
  identical), from Levenshtein distance.
- **Unified diff** — the standard text format for "what changed in a file", used
  by `git diff`.
- **Hunk** — one `@@`-headed group of changes inside a unified diff.
- **Context lines** — unchanged lines around a change that help place it.
- **Property test** — a test that checks one rule over hundreds of random,
  seeded cases instead of a few hand-picked examples
  (`apply-file-edits.property.test.ts`).
