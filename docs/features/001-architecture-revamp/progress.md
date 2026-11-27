# Progress — 001-architecture-revamp

Append-only. Format: date · stage · result.

## 2026-11-28 · init

Requirements (P-ids), in the PRD's words. Every task, spec and test cites these.

- **P1** Generate the entire spec set for the architecture suggested in
  `docs/architecture-revamp.html`, focused on the software architecture rather
  than the AI agents' flow.
- **P2** The user can generate an application that is properly connected with
  E2B sandboxes.
- **P3** The sandbox heartbeat keeps the sandbox open for the session: as long
  as the user is actively present on the page, the sandbox stays open.
- **P4** The user can update an existing application from a prompt; the change
  is generated in Git diff format and applied on top of the existing
  application.
- **P5** Keep the history of every update: the entire conversational history and
  the changes made at each step.
- **P6** Improve the interconnectivity of the services and their fault
  tolerance: jobs are not lost, sandboxes are not stopped or orphaned wrongly,
  every API call works, and the server-side streaming of responses to the
  frontend is reliable.
- **P7** Resolve the edge cases and gaps listed in the architecture document.
- **P8** Make the architecture easy to change, so better responses from MCP
  calls, tool calling, skills and website crawling can be added later (seams
  now, agent flow later).
- **P9** Specs run in parallel worktrees with no interdependency; anything
  shared lives in a spec labelled 0 that runs first.
- **P10** Each spec is in depth: every implementation detail and every backend
  change is written down.
- **P11** Focus on the backend; the frontend changes only where unavoidable.
- **P12** Each spec changes the application incrementally, making one service
  fault-tolerant and production-ready at a time.
- **P13** Code is beginner-friendly: simple, no unrequired complexity, long
  descriptive names for functions and classes, and the reader understands the
  system after each spec.

## 2026-11-28 · explore

Apps touched: backend, codeGeneration, planGeneration, planOrchestrator,
codegenOrchestrator, web (optional spec only). Packages touched: db, types,
config, pipeline-runtime, api-client; new packages artifact-xml, revisions.
Seams: 14 (see contracts.md). Open questions: 5 (see decisions.md). Files:
context.md, contracts.md.

## 2026-11-28 · workflow

20 tasks: T00 (wave 0, sequential), T01–T17 (wave 1, parallel), T99 (wave 2,
after merge). Deep tasks: T00, T01, T03, T05, T06, T07, T08, T09, T11, T13, T14.
See workflow.md.

## 2026-11-28 · spec

All 19 specs written; `check-spec.sh` prints OK for each. Cross-spec ownership check (Changes lists of 01–17): no path claimed twice, no forbidden shared file. Spec-00 gaps reported by spec writers were patched into spec 00 before wave 1 (named `ServiceConfiguration` type, `StopPreviewResponseData`, `PlanCodeGenerationSummary.projectId`, exported revision error classes, service names for the secrets check, plan-worker side-effect import, stub-assertion test placement, live-event field stripping rule).

| Spec | R | TP |
| --- | --- | --- |
| 00 foundation-contracts | 17 | 37 |
| 01 durable-queues-and-event-streams | 18 | 23 |
| 02 artifact-xml-package | 16 | 20 |
| 03 revision-storage-and-commit | 14 | 18 |
| 04 search-replace-edit-engine | 11 | 16 |
| 05 reliable-llm-stream-client | 15 | 25 |
| 06 codegen-create-worker | 15 | 23 |
| 07 codegen-edit-and-repair-worker | 16 | 29 |
| 08 preview-manager-worker | 20 | 31 |
| 09 preview-presence-keepalive | 13 | 23 |
| 10 backend-projects-read-api | 14 | 21 |
| 11 backend-turns-api | 13 | 16 |
| 12 backend-preview-api | 12 | 16 |
| 13 backend-legacy-plans-bridge | 18 | 22 |
| 14 security-limits-readiness | 11 | 18 |
| 15 plan-worker-reliability | 9 | 11 |
| 16 orchestrators-maintenance | 12 | 12 |
| 17 web-edit-and-presence-wiring (optional) | 7 | 7 |
| 99 integration-and-cleanup | 11 | 11 |

Tooling: `.claude/skills/feature-spec/scripts/check-spec.sh` now joins bullets that prettier wraps at 80 columns (repo `.prettierrc` sets `proseWrap: always` for markdown).
