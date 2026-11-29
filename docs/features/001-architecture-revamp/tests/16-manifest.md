# Spec 16 · test manifest (red phase 2026-11-28; green after execute 2026-11-28)

Worktree: ../Unlovable-worktrees/001-architecture-revamp-16 · base
feat/001-architecture-revamp-00 @ 347f6ea · snapshot tests/16-tests.sha Run:
`bun test apps/code-generation-events-gateway apps/plan-events-gateway` → 0
pass, 9 fail across 9 files; every file fails at import because the spec 16
modules (maintenance/\*, planOrchestrator config.ts/server.ts) and new config
constants do not exist yet. Postgres is up on :5434, so TP05/TP09 will run (not
skip) once the modules exist. `tsc` on both packages shows only
missing-module/export errors (plus implicit-any fallout from them). Test helpers
(test-only, frozen):
`apps/code-generation-events-gateway/src/maintenance/__test-helpers__/{in-memory-stale-codegen-rows.repository,fake-legacy-list-reader}.ts`,
`apps/plan-events-gateway/src/maintenance/__test-helpers__/{in-memory-stale-plan-rows.repository,fake-legacy-list-reader}.ts`.

TP01 · R6 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP01
fails turns running or queued longer than 45 minutes and publishes turn_failed
for each · green · stale-codegen-reaper module missing TP02 · R7 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP02
(3 tests: active row legacy error / completed row untouched / edit turn only
turn_failed) · green · stale-codegen-reaper module missing TP03 · R8 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP03
(2 tests: legacy row + creating preview failed / null jobId → '') · green ·
stale-codegen-reaper module missing TP04 · R10 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP04
(2 tests: racing completion publishes nothing / two passes publish once) · green
· stale-codegen-reaper module missing TP05 · R6,R7,R8,R10 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.integration.test.ts::TP05
(4 tests, one per conditional update) · green · repository module missing TP06 ·
R3,R4,R5 ·
apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP06
(4 tests: mixed lists / bad codeGenerationId / empty lists / publish failure) ·
green · legacy-list-drain module missing TP07 · R2,R5 ·
apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP07 (3
tests: requeue + failed enqueue / duplicate counted / empty) · green ·
legacy-list-drain module missing TP08 · R9 ·
apps/plan-events-gateway/src/maintenance/stale-plan-reaper.test.ts::TP08 (3
tests: 14 vs 16 min / null jobId + completed / two passes) · green ·
planOrchestrator config.ts missing TP09 · R9,R10 ·
apps/plan-events-gateway/src/maintenance/stale-plan-rows.repository.integration.test.ts::TP09
failStalePlans moves stale active plans once and never touches completed or
fresh ones · green · repository module missing TP10 · R11,R12 ·
apps/code-generation-events-gateway/src/maintenance/dead-letter-monitor.test.ts::TP10
(5 tests: watched keys / counts + one warn / missing = 0 / empty before check /
failed check keeps last counts / string reply) · green · dead-letter-monitor
module missing TP11 · R12 ·
apps/code-generation-events-gateway/src/maintenance/run-every.test.ts::TP11 (4
tests: error reported + keeps ticking / overlap skipped / stop awaits pass /
sync throw) · green · run-every module missing TP12 · R1,R11 ·
apps/plan-events-gateway/src/server.test.ts::TP12 (3 tests: /health counts / 404
/ 400 missing credentials) · green · planOrchestrator server module missing TP13
· R2,R5 ·
apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP13 items
that do not match the plan job schema are failed and never enqueued · green ·
legacy-list-drain module missing TP14 · R5 ·
apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP14 +
apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP14 corrupt
JSON item between valid ones · green · legacy-list-drain module missing TP15 ·
R5,R12 ·
apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP15 +
apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts::TP15 reader
that always rejects stops each list after one failure · green ·
legacy-list-drain module missing TP16 · R6,R7,R12 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP16
a failing codegen-row update for one turn does not stop the other turns or later
steps · green · stale-codegen-reaper module missing TP17 · R6,R8,R9 ·
apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts::TP17 +
apps/plan-events-gateway/src/maintenance/stale-plan-reaper.test.ts::TP17
rejected publish skipped, counts true · green · reaper modules missing
