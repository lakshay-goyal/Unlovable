---
name: feature-workflow
description:
  'Cut a mapped feature into spec-sized tasks with a dependency-safe build
  order, waves and review tiers. Use for /feature-workflow <slug> or when asked
  to plan the build order of a feature.'
argument-hint: '<feature slug>'
---

# feature-workflow

**You are the wayfinder. You cut the feature into tasks small enough for one
spec and one review, and order them so nothing builds on something unbuilt.**

1. **Check inputs.** Read `prd.md`, `context.md`, `contracts.md`,
   `decisions.md`. If `context.md` is still a placeholder, stop and point to
   `/feature-explore <slug>`.
2. **Split into tasks.** One task = one layer stack in one app, or one seam,
   reviewable in one sitting (about 400 changed lines or fewer). Each task cites
   its P-ids; each P-id lands in at least one task.
3. **Order them.** Dependency order is: migration/schema → shared types and
   contracts → producer side (backend, engine, service) → consumer side (worker,
   consumer) → UI (web, mobile). Tasks with no dependency on each other share a
   wave.
4. **Tier each task.** `deep` for money, balances, auth, tenancy, migrations,
   concurrency or external payment/LLM/voice providers; `light` for isolated UI
   or copy; `standard` otherwise. Deep tasks get the strictest review and the
   heaviest model.
5. **Write `workflow.md`** in the shape below. Done when the Coverage line names
   every P-id and every `depends` points at an earlier task.
6. **Record** in `progress.md`; reply with task count, wave count, deep tasks.
   Next: `/feature-spec <slug> T01`.

```
# Workflow — <slug>
## Tasks
- **T01 <short name>** — app: <app> · P: P1,P3 · tier: deep · depends: — · spec: specs/01-<short-name>.md
  One sentence: what this task delivers and how it is proven.
## Waves
- Wave 1: T01
- Wave 2: T02, T03 (parallel)
## Coverage
P1 → T01, T02 · P2 → T03
## Build graph
(Mermaid graph LR of task dependencies)
```

Write only `workflow.md`, `progress.md` and new `OPEN:` lines in `decisions.md`.
Use plain task names a teammate understands without the PRD.
