# Spec NN — <task name>

Feature: <slug> · Task: TNN · Tier: <light|standard|deep> · P: <P-ids> ·
Depends: <T-ids or —>

## Problem

Two to four sentences: what is missing today (cite path:line) and what is true
when this task is done.

## Requirements

- **R1** (P1) When <trigger>, the <component> shall <response>.
- **R2** (P1) If <unwanted condition>, then the <component> shall <response>.

## Decisions

- <decision> — why — source (P-id, decisions.md line, or path:line).

## Contracts

The only home for exact shapes. Each block names both sides of the seam.

```
<route / event payload / DB table / type / zod or pydantic schema>
```

## Changes

In build order. One bullet per file; new files marked (new).

1. `path/to/file` — what changes, modelled on `path/to/reference`.

## Edge cases

- **E1** <case> → <expected behaviour> (R-id)

## Test plan

TDD order: contracts and pure logic first, then service, then entry point. One
row = one test.

- **TP01** (R1) <business scenario> → <observable result> · `path/to/test_file`
- **TP02** (R2, E1) <failure scenario> → <typed error / status / no state
  change> · `path/to/test_file`

## Out of scope

- <thing a reader might expect, and which task or feature owns it>

## Open questions

- **Q1** <question> — default: <safe choice> — blocks: <R-id or nothing>

## Verification

The exact commands, from `.claude/CLAUDE.md` § Verify, that prove this spec is
done.

```
<commands>
```
