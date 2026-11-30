# Generated artifact XML

`@repo/generated-artifact-xml` — Parses and serializes generated Bolt artifacts,
complete revision snapshots, and search/replace edit XML.

## Where to start

| Path                                   | Responsibility                                                         |
| -------------------------------------- | ---------------------------------------------------------------------- |
| `src/bolt/bolt-artifact-parser.ts`     | Parses complete model-generated Bolt artifacts into files and actions. |
| `src/bolt/incremental-bolt-parser.ts`  | Extracts actions as streamed XML arrives.                              |
| `src/edits/edits-xml-parser.ts`        | Validates edit instructions produced by the edit model.                |
| `src/revisions/snapshot-xml.ts`        | Reads and writes complete revision file snapshots.                     |
| `src/revisions/turn-transcript-xml.ts` | Serializes turn messages for subsequent model context.                 |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Internal layout

`src/bolt/`, `src/edits/`, and `src/revisions/` own their XML formats.
`src/shared/` contains scanner, CDATA, path normalization, and language helpers.
