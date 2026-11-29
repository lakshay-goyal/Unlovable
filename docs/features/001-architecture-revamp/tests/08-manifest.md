# Spec 08 · red test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-08` @ 347f6ea (base
`feat/001-architecture-revamp-00`). Snapshot: `08-tests.sha` (11 files, includes
`__fixtures__/recording-sandbox-gateway.ts` and
`__fixtures__/preview-test-world.ts`). All test code type-checks against the
spec's Contracts (checked with temporary declaration-only stubs, which were then
deleted).

- TP01 · R10 ·
  apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts::TP01
  writes only changed and new files under the app directory and skips unsafe
  paths · green · was red: preview-file-sync module missing
- TP02 · R10 ·
  apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts::TP02
  lists a file removed … / writes every file when no previous revision · green ·
  was red: preview-file-sync module missing
- TP03 · R11 ·
  apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts::TP03
  same sha256 for same package.json / different on change / null without · green
  · was red: preview-file-sync module missing
- TP04 · R1 ·
  apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts::TP04
  creates a pausing sandbox with the secure flag, metadata and timeout and
  returns its id (+ secure false) · green · was red: E2bSandboxGateway export
  missing
- TP05 · R2 ·
  apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts::TP05
  state, connect, extend, pause and kill all answer missing instead of throwing
  (+ known sandbox state) · green · was red: E2bSandboxGateway export missing
- TP06 · R2 ·
  apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts::TP06
  non-zero exit returns code and output / success / background rejection never
  unhandled · green · was red: E2bSandboxGateway export missing
- TP07 · R12 ·
  apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts::TP07
  kills old dev server, Vite env, Next without env, 6 000-char tail and 50-log
  cap, restart resets budget · green · was red: dev-server-controller module
  missing
- TP08 · R12 ·
  apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts::TP08
  probe output HEALTHY/UP/DOWN means healthy/up/down · green · was red:
  dev-server-controller module missing
- TP09 · R5 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP09
  a second ensure while another worker holds the lock throws
  PreviewLockBusyError and creates no sandbox · green · was red: preview
  processor modules missing
- TP10 · R6 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP10
  an ensure job for an old revision applies the project HEAD files · green · was
  red: preview processor modules missing
- TP11 · R7 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP11
  a react-native project publishes preview_failed with the unsupported message
  and creates no sandbox · green · was red: preview processor modules missing
- TP12 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP12
  a running sandbox is reused and only the changed file is written · green · was
  red: preview processor modules missing
- TP13 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP13
  a paused sandbox is resumed with the "Resuming" status and the dev server is
  restarted · green · was red: preview processor modules missing
- TP14 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP14
  a missing sandbox marks the old session stopped and creates exactly one new
  sandbox · green · was red: preview processor modules missing
- TP15 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP15
  a creating session without a sandbox older than the lock TTL is failed and
  replaced · green · was red: preview processor modules missing
- TP16 · R9 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP16
  a warm ensure creates the sandbox, leaves the session creating, writes no
  files and runs no commands · green · was red: preview processor modules
  missing
- TP17 · R11, R12 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP17
  same package.json skips install and restart / changed package.json installs
  then restarts · green · was red: preview processor modules missing
- TP18 · R13 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP18
  a healthy probe marks the session ready with https://<host>, build status
  passing and publishes preview_ready · green · was red: preview processor
  modules missing
- TP19 · R14 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP19
  an unhealthy preview after an edit turn creates repair turn 1, enqueues
  codegen.repair with its job id and publishes willRepair true · green · was
  red: preview processor modules missing
- TP20 · R14 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP20
  a failing preview after repair attempt 2 with limit 2 creates no repair turn
  and publishes willRepair false · green · was red: preview processor modules
  missing
- TP21 · R14 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP21
  unfixable OOM / active user turn ends with willRepair false and build status
  failing · green · was red: preview processor modules missing
- TP22 · R15 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP22
  verdict up leaves the session ready with the URL / verdict down marks it
  failed with stderr · green · was red: preview processor modules missing
- TP23 · R16 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP23
  when the lock cannot be extended mid-install the job throws
  PreviewLockLostError and does not mark the session ready · green · was red:
  preview processor modules missing
- TP24 · R16 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP24
  each keep-alive tick extends the sandbox timeout, the job lease and the lock ·
  green · was red: preview processor modules missing
- TP25 · R17 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP25
  a create failure leaves the session failed, publishes preview_failed and
  legacy sandbox_error, and the job resolves · green · was red: preview
  processor modules missing
- TP26 · R20 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP26
  a revision store that throws makes the job reject and leaves the lock free (+
  HEAD missing from storage) · green · was red: preview processor modules
  missing
- TP27 · R18 ·
  apps/code-generation-worker/src/features/preview/preview-stop-job-processor.test.ts::TP27
  kills sandbox, marks stopped, publishes stopped / missing sandbox / no session
  quiet / lock busy · green · was red: preview-errors module missing
- TP28 · R19 ·
  apps/code-generation-worker/src/features/preview/legacy-codegen-preview-mirror.test.ts::TP28
  row → columns + sandbox_status then sandbox_ready / status+error with empty
  job id / no row → nothing · green · was red: in-memory session repository
  missing
- TP29 · R3 ·
  apps/code-generation-worker/src/features/preview/preview-job-consumer.test.ts::TP29
  ensure and stop reach their processors; unknown kind rejected with
  PermanentJobFailure · green · was red: preview processor modules missing
- TP30 · R4 ·
  apps/code-generation-worker/src/features/preview/preview-job-consumer.test.ts::TP30
  dead-lettered job fails the session and publishes willRepair false; null
  envelope only logs · green · was red: preview processor modules missing
- TP31 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-session-repository.integration.test.ts::TP31
  second creating insert returns existing row / status writes only move active
  rows · green · was red: repository module missing (skips without Postgres once
  built; Docker down, never run against a DB)
- TP32 · R2, R11 ·
  apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts::TP32
  a command the SDK aborts with a timeout error resolves with a non-zero exit
  code · green · was red: E2bSandboxGateway export missing
- TP33 · R15 ·
  apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts::TP33
  a probe command that throws (E2B timeout) means down · green · was red:
  dev-server-controller module missing
- TP34 · R10 ·
  apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts::TP34
  unchanged ./-prefixed path neither written nor deleted / unsafe previous path
  never deleted · green · was red: preview-file-sync module missing
- TP35 · R11 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP35
  a failed install does not record the new package.json, so the next ensure
  installs again · green · was red: preview processor modules missing
- TP36 · R16 ·
  apps/code-generation-worker/src/features/preview/job-keepalive-ticker.test.ts::TP36
  keeps ticking after a throw / never overlaps a slow task / stop() ends it ·
  green · was red: job-keepalive-ticker module missing
- TP37 · R16, R14 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP37
  a lock lost before the unhealthy report creates no repair turn, enqueues
  nothing and leaves build status untouched · green · was red: preview processor
  modules missing
- TP38 · R8 ·
  apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts::TP38
  a sandbox reported paused but missing on connect marks the old session stopped
  and creates one new sandbox · green · was red: preview processor modules
  missing
- TP39 · R20 ·
  apps/code-generation-worker/src/features/preview/preview-stop-job-processor.test.ts::TP39
  a kill that fails with a non-missing error rejects, leaves the session active
  and frees the lock · green · was red: preview-errors module missing
- TP40 · R12, R2 ·
  apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts::TP40
  a stderr publisher that rejects causes no unhandled rejection and the caps
  still hold · green · was red: dev-server-controller module missing
