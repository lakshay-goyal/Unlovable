# Generated artifact XML

`@repo/generated-artifact-xml` — Parses and serializes generated Bolt artifacts,
complete revision snapshots, and search/replace edit XML.

## Where to start

| Path                             | Responsibility                                                         |
| -------------------------------- | ---------------------------------------------------------------------- |
| `src/bolt-artifact-parser.ts`    | Parses complete model-generated Bolt artifacts into files and actions. |
| `src/incremental-bolt-parser.ts` | Extracts actions as streamed XML arrives.                              |
| `src/edits-xml-parser.ts`        | Validates edit instructions produced by the edit model.                |
| `src/snapshot-xml.ts`            | Reads and writes complete revision file snapshots.                     |
| `src/turn-transcript-xml.ts`     | Serializes turn messages for subsequent model context.                 |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.
