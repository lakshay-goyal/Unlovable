# Spec 12 test manifest — backend preview API

Worktree `001-architecture-revamp-12`, base `347f6ea`. All rows red today: the
three new test files fail to load because `project-preview.service.ts`,
`project-preview.repository.ts` and `createProjectPreviewControllers` do not
exist. Checked with temporary stubs (removed): every test then fails on an
assertion or stub error, never on test code.

S = `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
C =
`apps/backend/src/modules/projects/controllers/project-preview.controller.test.ts`
R =
`apps/backend/src/modules/projects/repositories/project-preview.repository.integration.test.ts`

- TP01 · R8 · S::decideHeartbeatFollowUp > TP01 (5 tests, one per table row) ·
  green · decideHeartbeatFollowUp module missing
- TP02 · R2 · S::TP02 dates become ISO strings and missing values stay null ·
  green · toPreviewSessionSummary module missing
- TP03 · R1 · S::TP03 every method rejects another user's project…; TP03 a
  heartbeat for another user's project does not touch the session · green ·
  ProjectPreviewService module missing
- TP04 · R2 · S::TP04 get returns the active session…; TP04 get returns null
  when only stopped or failed… · green · ProjectPreviewService module missing
- TP05 · R3 · S::TP05 ensure on a project without code yet is a conflict… ·
  green · ProjectPreviewService module missing
- TP06 · R4 · S::TP06 ensure when the preview is already ready at HEAD… · green
  · ProjectPreviewService module missing
- TP07 · R5 · S::TP07 ensure without a ready session queues one job…; TP07 three
  tabs opening at once… · green · ProjectPreviewService module missing
- TP08 · R6 · S::TP08 ensure answers 503…; TP08 stop answers 503… · green ·
  ProjectPreviewService module missing
- TP09 · R7, R10 · S::TP09 a heartbeat stores the clock time…; TP09 a heartbeat
  leaves stopped sessions untouched · green · ProjectPreviewService module
  missing
- TP10 · R8 · S::TP10 a heartbeat for a paused preview queues one resume; two
  heartbeats…; resume and page-open ensure share one job · green ·
  ProjectPreviewService module missing
- TP11 · R8 · S::TP11 a heartbeat for a preview behind HEAD…; TP11 a heartbeat
  with no session at all… · green · ProjectPreviewService module missing
- TP12 · R8 · S::TP12 a heartbeat while the sandbox is being built…; TP12 a
  heartbeat on a project without code yet… · green · ProjectPreviewService
  module missing
- TP13 · R9 · S::TP13 a heartbeat whose follow-up enqueue fails still answers
  with action none · green · ProjectPreviewService module missing
- TP14 · R11 · S::TP14 stop queues one preview.stop requested by the user… ·
  green · ProjectPreviewService module missing
- TP15 · R12, R1 · C::TP15 GET/POST/heartbeat/stop messages; 401 without
  session; 404 foreign project (7 tests) · green ·
  createProjectPreviewControllers export missing
- TP16 · R7 · R::TP16 heartbeat updates active session…; only stopped/failed →
  null; find active (4 tests) · green (review 12: 4/4 with Postgres) ·
  repository module missing (skips without Postgres)
- TP17 · R4, R5 · S::TP17 ensure for a session ready at an older revision…; TP17
  ensure for a creating or paused session… · green · ProjectPreviewService
  module missing
- TP18 · R9, R7, R10 · S::TP18 a heartbeat whose follow-up enqueue fails still
  returns the recorded session · green · ProjectPreviewService module missing
- TP19 · R11 · S::TP19 the stop job id is built from the injected clock… · green
  · ProjectPreviewService module missing
- TP20 · R12, R3, R6, R9 · C::TP20 409 envelope; 503 envelope for ensure and
  stop; heartbeat 200 with queue down · green · createProjectPreviewControllers
  export missing

Also changed: `apps/backend/src/modules/projects/routes/projects.routes.test.ts`
drops the four spec 12 rows from TP30's 501 table (decisions.md, TDD notes ·
spec 12). Snapshot: `tests/12-tests.sha` (4 files).

Execute 12 (2026-11-28): 19 rows green, TP16 not run (Docker daemon down, test
skips). Row status replaced `red`; trailing failure reason is the tdd-time
reason.
