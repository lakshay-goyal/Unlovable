# Spec 11 — red test manifest

Base `feat/001-architecture-revamp-00 @ 347f6ea` · snapshot `11-tests.sha` ·
paths relative to `apps/backend/src/modules/projects/`.

- TP01 · R1 · services/project-turns.service.test.ts::TP01 an owner change
  request queues an edit turn on HEAD, enqueues codegen.edit and publishes
  turn_queued · green · service module does not exist
- TP02 · R2 · services/project-turns.service.test.ts::TP02 a project without a
  head revision answers the no-code-yet conflict and inserts nothing · green ·
  service module does not exist
- TP03 · R3 · services/project-turns.service.test.ts::TP03 a thread of another
  project answers Thread not found / an explicit thread is used; no thread id
  uses the oldest · green · service module does not exist
- TP04 · R4 · services/project-turns.service.test.ts::TP04 a second request
  while a turn is queued answers the in-progress conflict · green · service module
  does not exist
- TP05 · R5 · services/project-turns.service.test.ts::TP05 a user over quota
  gets the same TooManyRequestsError and no turn is inserted · green · service
  module does not exist
- TP06 · R6 · services/project-turns.service.test.ts::TP06 a failing queue marks
  the turn failed internal_error / the slot is free afterwards · green · service
  module does not exist
- TP07 · R7 · services/project-turns.service.test.ts::TP07 a failing event
  stream does not fail the request · green · service module does not exist
- TP08 · R8 · services/project-revert.service.test.ts::TP08 reverting to #2
  while HEAD is #4 commits #5 … · green · revert service module missing
- TP09 · R9 · services/project-revert.service.test.ts::TP09 reverting to HEAD
  answers the already-current conflict and inserts no turn · green · revert
  service module missing
- TP10 · R10, R13 · services/project-revert.service.test.ts::TP10 a revision id
  from another project answers Revision not found / another user's project · green
  · revert service module missing
- TP11 · R11 · services/project-revert.service.test.ts::TP11 a commit that fails
  with RevisionConflictError marks the turn failed conflict · green · revert
  service module missing
- TP12 · R11 · services/project-revert.service.test.ts::TP12 a commit that fails
  for another reason marks the turn failed internal_error and rethrows · green ·
  revert service module missing
- TP13 · R12 · services/project-revert.service.test.ts::TP13 a failing preview
  queue after the commit still returns the result · green · revert service module
  missing
- TP14 · R4, R8 · services/project-revert.service.test.ts::TP14 a revert while
  an edit turn is queued answers the in-progress conflict · green · revert service
  module missing
- TP15 · R4, R8, R11, R13 ·
  repositories/project-turns.repository.integration.test.ts::TP15 (3 tests) ·
  green · repository module does not exist
- TP16 · R1, R8, R13 · controllers/project-turns.controller.test.ts::TP16 401 /
  404 / 202 / 400 (+ services/project-turns.service.test.ts::TP16 ownership) ·
  green · service modules do not exist
- TP17 · R9, R11 · services/project-revert.service.test.ts::TP17 reverting to a
  revision whose files equal HEAD answers already-current · green · revert service
  module missing
- TP18 · R11 · services/project-revert.service.test.ts::TP18 a failing file load
  marks the turn failed internal_error · green · revert service module missing
- TP19 · R6 · services/project-turns.service.test.ts::TP19 when the queue and
  the failed-status write both throw … service unavailable · green · service
  module does not exist
- TP20 · R8 · services/project-revert.service.test.ts::TP20 when completing the
  turn finds it no longer running … · green · revert service module missing
- TP21 · R3, R8 · services/project-revert.service.test.ts::TP21 a project with
  no thread answers Thread not found · green · revert service module missing
- TP22 · R3 · controllers/project-turns.controller.test.ts::TP16 TP22 the owner
  gets 202 … on the default thread · green · service modules do not exist
