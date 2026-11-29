# Spec 13 test manifest (execute phase)

Worktree `../Unlovable-worktrees/001-architecture-revamp-13` · base 347f6ea ·
snapshot `13-tests.sha`. Shared fake:
`apps/backend/src/modules/plans/repositories/__tests__/in-memory-plans-module-repositories.ts`.

TP01 · R1 ·
apps/backend/src/modules/plans/services/plan-submission.service.test.ts::TP01
submitting a plan stores it, queues a durable plan.generate job and announces it
· green · plan-submission.service module missing TP02 · R2,E1 ·
apps/backend/src/modules/plans/services/plan-submission.service.test.ts::TP02 a
plan queue that is down marks the plan failed and answers service unavailable ·
green · plan-submission.service module missing TP03 · R3,R4 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP03
approving a completed plan creates project, thread, create turn and code
generation, queues codegen.create and announces it · green ·
generation-start.service module missing TP04 · R3,E3 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP04
approving after a failed generation reuses the head-less project with a new turn
· green · generation-start.service module missing TP05 · R4 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP05
build mode saves a parent plan, names the project from the prompt and queues a
create job with the stub plan · green · generation-start.service module missing
TP06 · R5,E4 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP06 a
codegen queue that is down marks the generation and its turn failed and answers
service unavailable · green · generation-start.service module missing TP07 ·
R6,E5 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP07 a
user over the generation quota is refused before any record is created · green ·
generation-start.service module missing TP08 · R7,E2 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP08
approving a plan that already has a completed generation returns it with 200 and
creates nothing · green · generation-start.service module missing TP09 ·
R3,E2,R18 ·
apps/backend/src/modules/plans/services/generation-start.service.test.ts::TP09
today's approval guards still answer with today's messages · green ·
generation-start.service module missing TP10 · R8,E6 ·
apps/backend/src/modules/plans/services/preview-restore.service.test.ts::TP10
restoring twice queues one deduplicated preview.ensure for the head revision and
answers both times · disputed · sandbox token nonce differs per call (see
decisions) TP11 · R9,E7 ·
apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts::TP11
(4 tests: legacy XML, S3 XML, files jsonb, restore then ensure) · green ·
backfill/restore/read services missing TP12 · R10,E8 ·
apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts::TP12
a backfill that loses the claim reuses the winner's project and keeps exactly
one project · green · backfill service module missing TP13 · R11,E9 ·
apps/backend/src/modules/plans/services/preview-restore.service.test.ts::TP13 (2
tests: S3 object gone, revision commit fails) · green · preview-restore/read
services missing TP14 · R12,E10 ·
apps/backend/src/modules/plans/services/codegen-events-sse.service.test.ts::TP14
(2 tests: completed row, running and failed rows) · green ·
codegen-events-sse.service module missing TP15 · R12,E11 ·
apps/backend/src/modules/plans/services/codegen-events-sse.service.test.ts::TP15
a valid Last-Event-ID is forwarded and a malformed one is ignored · green ·
codegen-events-sse.service module missing TP16 · R13,E12 ·
apps/backend/src/modules/plans/services/code-generation-read.service.test.ts::TP16
a generation with a project head returns the head files and Bolt XML built from
them · green · code-generation-read.service module missing TP17 · R13,E13 ·
apps/backend/src/modules/plans/services/code-generation-read.service.test.ts::TP17
(2 tests: store down, no project) · green · code-generation-read.service module
missing TP18 · R15 ·
apps/backend/src/modules/plans/services/artifact-storage.service.test.ts::TP18 a
completed generation is ready when it has a project, an S3 key, legacy XML or
legacy files · green · projectId/booleans not counted ready TP19 · R16 ·
apps/backend/src/modules/plans/services/code-generation-response.service.test.ts::TP19
the sandbox control block carries the preview heartbeat interval from env ·
green · returns 60000 not 30000 TP20 · R14,E15 ·
apps/backend/src/modules/plans/repositories/code-generations.repository.integration.test.ts::TP20
the history list returns booleans for XML and files, never the bodies, newest
first · green · code-generations.repository module missing TP21 · R3,R10 ·
apps/backend/src/modules/plans/repositories/generation-start.repository.integration.test.ts::TP21
(2 tests: active-turn rollback, backfill claim) · green ·
generation-start.repository module missing TP22 · R17 ·
apps/backend/src/modules/plans/routes/plans.routes.test.ts::TP22 the
plans.create / plans.approve / codegen.restore limiter runs before validation (3
tests) · green · 400 returned, limiter absent TP22 · R18 ·
apps/backend/src/modules/plans/routes/plans.routes.test.ts::TP22 <route> answers
401 without a session (8 tests) · green · regression guard, see decisions TP22 ·
R18 ·
apps/backend/src/modules/plans/services/{preview-restore,codegen-events-sse}.service.test.ts::TP22
another user's generation is answered not found · green · service modules
missing TP23 · R3,E2 ·
apps/backend/src/modules/plans/repositories/generation-start.repository.integration.test.ts::TP23
two parallel first-time creates for one plan keep one project and one generation
· green · generation-start.repository module missing TP24 · R8,R11 ·
apps/backend/src/modules/plans/services/preview-restore.service.test.ts::TP24 a
row linked to a missing project, or to a project without a head, answers the
unavailable conflict and queues nothing · green · preview-restore/read services
missing TP25 · R13 ·
apps/backend/src/modules/plans/services/code-generation-read.service.test.ts::TP25
a failed generation in a reused project returns its own legacy artifact · green
· code-generation-read.service module missing TP26 · R9 ·
apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts::TP26
a backfill whose S3 download fails but which has legacy XML commits revision 1
from the XML · green · backfill service module missing TP27 · R14 ·
apps/backend/src/modules/plans/repositories/code-generations.repository.integration.test.ts::TP27
rows whose files jsonb is an object or null give hasFiles false · green ·
code-generations.repository module missing TP28 · R1,R4 ·
apps/backend/src/modules/plans/services/{plan-submission,generation-start}.service.test.ts::TP28
a failing event publish after a successful enqueue still answers · green ·
service modules missing
