# Spec 06 test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-06` · base 347f6ea ·
snapshot `tests/06-tests.sha` (12 files). Every file fails at load today, so
every row in it is red for that reason.

- TP01 · R10 ·
  apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts::TP01
  a generated package.json without react-dom keeps starter and generated
  dependencies · green · starter-app-files module not created
- TP02 · R10 ·
  apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts::TP02
  unsafe generated paths are dropped and reported while safe ones are kept ·
  green · starter-app-files module not created
- TP03 · R10 ·
  apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts::TP03
  for Next.js a generated shadcn button is replaced by the starter file while
  app/page.tsx overrides the starter page · green · starter-app-files module not
  created
- TP04 · R10 ·
  apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts::TP04
  the result is sorted by path and holds every starter file plus every new
  generated file · green · starter-app-files module not created
- TP05 · R8 ·
  apps/code-generation-worker/src/features/code-generation/create-prompts.test.ts::TP05
  (3 tests: messages, per-stack rules, version + boundary tag) · green ·
  create-prompts module not created
- TP06 · R6,R11,R12 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP06
  a successful create job completes the turn and the row, stores revision 1 and
  queues warm then apply preview jobs · green · create-prompts module not
  created
- TP07 · R6,R8,R12 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP07
  the happy path publishes claimed, turn_started, one artifact_metadata, ordered
  xml_chunks, revision_committed, turn_completed and completed · green ·
  create-prompts module not created
- TP08 · R6 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP08
  the model request uses purpose create, prompt version create@1, the configured
  models and the boltAction boundary tag · green · create-prompts module not
  created
- TP09 · R4 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP09
  a job for an already completed turn calls no model, publishes nothing and
  queues nothing · green · create-prompts module not created
- TP10 · R4,R11 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP10
  a retried running turn whose revision was already committed finishes with the
  original revision · green · create-prompts module not created
- TP11 · R5 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP11
  a job whose turn does not exist throws PermanentJobFailure without calling the
  model · green · create-prompts module not created
- TP12 · R7 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP12
  a react-native job marks the sandbox unsupported, publishes the unsupported
  status and queues no preview job · green · create-prompts module not created
- TP13 · R9 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP13
  a reply with only a shell action fails the turn with no_changes and commits
  nothing · green · create-prompts module not created
- TP14 · R13 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP14
  a {idle_timeout,truncated,provider_error} model failure fails the turn … and
  does not throw (3 tests) · green · create-prompts module not created
- TP15 · R14 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP15
  a revision conflict fails the turn with conflict / an infrastructure error
  during the commit is rethrown and leaves the turn running · green ·
  create-prompts module not created
- TP16 · R15 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP16
  a failing apply-job enqueue still leaves the turn completed and the events
  published · green · create-prompts module not created
- TP17 · R11 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP17
  a transcript save that throws still completes the turn with no transcript key
  · green · create-prompts module not created
- TP18 · R11 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP18
  when the reaper fails the turn mid-stream the revision is still committed and
  events still published · green · create-prompts module not created
- TP19 · R1 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP19
  the consumer reads the codegen stream … / the options dead-letter handler
  fails the turn through the injected dependencies · green ·
  buildCodegenJobConsumerOptions export missing
- TP20 · R1,R2 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP20
  starting with an injected consumer factory starts one consumer and stopping
  stops it · green · buildCodegenJobConsumerOptions export missing
- TP21 · R3 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP21
  a dead-lettered create job fails its turn and code generation … / a very long
  error message is cut to 1000 characters · green ·
  buildCodegenJobConsumerOptions export missing
- TP22 · R3 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP22
  a dead-lettered edit job fails only the turn … / an unreadable dead-letter
  entry changes nothing … · green · buildCodegenJobConsumerOptions export
  missing
- TP23 · R6,R11,R13 ·
  apps/code-generation-worker/src/features/code-generation/create-job-repository.integration.test.ts::TP23
  (3 tests) · green · create-job-repository module not created (skips without
  Postgres once module exists)
- TP24 · R3 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP24
  a dead-lettered create job whose turn already completed leaves the turn and
  row alone and publishes nothing · green · buildCodegenJobConsumerOptions
  export missing
- TP25 · R10 ·
  apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts::TP25
  a generated package.json that is not valid JSON is kept exactly as generated ·
  green · starter-app-files module not created
- TP26 · R3 ·
  apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts::TP26
  a dead-letter envelope whose payload is invalid changes nothing and publishes
  nothing · green · buildCodegenJobConsumerOptions export missing
- TP27 · R8,R10 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP27
  every streamed delta is published but the revision is built from the final
  reply text only · green · create-prompts module not created
- TP28 · R13,R14 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP28
  the <reason> model failure maps to <turn reason> (7 tests) / a revision
  conflict maps to conflict while permanent and unknown errors map to null ·
  green · create-prompts module not created
- TP29 · R10 ·
  apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts::TP29
  unsafe generated paths are left out of the revision and each one is announced
  with a warn stage_log · green · create-prompts module not created
