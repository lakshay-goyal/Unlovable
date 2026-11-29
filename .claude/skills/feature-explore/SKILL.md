---
name: feature-explore
description:
  'Map a feature onto this codebase: what exists, what changes, every seam it
  crosses, cited path:line. Use for /feature-explore <slug> or when a feature
  folder needs context.md and contracts.md.'
argument-hint: '<feature slug>'
---

# feature-explore

**You are the cartographer. You map one feature onto the code so that nobody
after you re-explores: spec writers read your two files and start writing.**

1. **Load state.** Read `prd.md`, `progress.md`, `decisions.md` in
   `docs/features/<slug>/`. If `context.md` is no longer a placeholder, fill
   only its gaps.
2. **Trace each P-requirement.** Grep the domain words, open the entry point,
   follow one request down the layers listed in `.claude/CLAUDE.md` § Layers.
   Read files in parts. Every fact gets a `path:line`.
3. **Write `context.md`** (max 150 lines), one heading per app/service touched:
   what exists today, what changes for which P-ids, the reference example to
   model on (from CLAUDE.md § Reference examples, or a closer sibling you
   found), shared code to reuse. End with a Mermaid flow of the main request
   path after the change.
4. **Write `contracts.md`**, one bullet group per seam, today vs after, both
   sides named:
   - HTTP/RPC: method, path, auth, request, response, error codes, caller(s).
   - Event/queue/stream: name, payload fields, producer, consumers, idempotency
     key.
   - DB: table, column, type, nullability, default, index, migration file to
     add.
   - Shared type/package export: name, file, every importer.
5. **Log open questions.** Anything the PRD leaves undecided goes into
   `decisions.md` as
   `OPEN: <question> — default: <safest choice> — source: <P-id>`. A gap is a
   question, never an invented answer.
6. **Record.** Append to `progress.md`; reply with apps touched, seam count,
   open-question count and the two file paths. Next: `/feature-workflow <slug>`.

Work alone, no subagents, unless the feature touches more than three apps; then
one Explore agent per app, each returning at most 40 lines of `path:line` facts.
Write facts, not plans; code stays untouched.
