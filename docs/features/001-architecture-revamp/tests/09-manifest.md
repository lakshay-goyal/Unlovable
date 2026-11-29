# Spec 09 · red test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-09` @ 347f6ea
(fast-forwarded from de6286e onto `feat/001-architecture-revamp-00`). Snapshot:
`09-tests.sha` (6 files, includes
`__fixtures__/in-memory-presence-session-repository.ts`).

- TP01 · R2 ·
  apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts::TP01
  a session the server is still building is always extended · green · passes
- TP02 · R3 ·
  apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts::TP02
  a ready session with a heartbeat 60 s ago is kept alive because the user is
  present · green · passes
- TP03 · R4, R6 ·
  apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts::TP03
  an absent user waits for the automatic pause, then the sandbox is checked (+
  readyAt/updatedAt fallback) · green · passes
- TP04 · R5, R6 ·
  apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts::TP04
  a session paused 25 h ago is killed; one paused 1 h ago is left alone · green
  · passes
- TP05 · R2, R3 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP05
  building and watched previews get the idle timeout again and are counted ·
  green · passes
- TP06 · R3 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP06
  a watched preview whose sandbox was killed outside the app is marked stopped ·
  green · passes
- TP07 · R4 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP07
  an abandoned preview that E2B already paused is recorded as paused, announced
  once · green · passes
- TP08 · R4 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP08
  an abandoned preview whose sandbox still runs is paused through the gateway (+
  vanishes while pausing) · green · passes
- TP09 · R6 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP09
  a recently left preview and a recently paused one are not touched in E2B ·
  green · passes
- TP10 · R5 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP10
  a preview paused for 25 h is killed and stopped, also when E2B already lost it
  · green · passes
- TP11 · R7 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP11
  an E2B error on one preview does not stop the sweep for the next one · green ·
  passes
- TP12 · R4 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts::TP12
  when two replicas pause the same preview, the paused event goes out once ·
  green · passes
- TP13 · R1 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.test.ts::TP13
  a tick that fires while the previous sweep still runs starts no second sweep ·
  green · passes
- TP14 · R1 ·
  apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.test.ts::TP14
  stop clears the timer and resolves only after the running sweep finishes (+
  failing sweep) · green · passes
- TP15 · R8 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP15
  400 / 401 (wrong id, owner mismatch) / 404 · green · passes
- TP16 · R9 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP16
  a heartbeat for a ready preview records presence and enqueues nothing · green
  · passes
- TP17 · R9 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP17
  two heartbeats for a paused preview enqueue exactly one resume of the HEAD
  revision (+ resuming without session) · green · passes
- TP18 · R9 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP18
  a heartbeat while the first generation still runs (no HEAD, no session)
  enqueues nothing · green · passes
- TP19 · R10 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP19
  legacy heartbeat extends / stopped row / gone sandbox 404 + failed · green ·
  passes
- TP20 · R11 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP20
  a stop kills the session sandbox, stops the session and the legacy row, and
  announces both · green · passes
- TP21 · R12 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP21
  a stop for a legacy row kills its sandbox and marks the row stopped · green ·
  passes
- TP22 · R13 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP22
  Redis down while resuming still answers 200 with the session status · green ·
  passes
- TP23 · R4, R5, R9 ·
  apps/code-generation-worker/src/features/preview-presence/presence-session-repository.integration.test.ts::TP23
  pause only ready / stop only active / touch only active / list with sandbox ·
  green · passes against local Postgres
- TP24 · R9 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP24
  a heartbeat for a code generation whose project was deleted answers 200 none ·
  green · passes
- TP25 · R13, R9 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP25
  Redis down with no session does not claim a resume: 200 with status none ·
  green · passes
- TP26 · R11 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP26
  stop with no active session / repeated stop announces once · green · passes
- TP27 · R11 ·
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts::TP27
  an E2B error while killing a project preview leaves the session active and
  announces nothing · green · passes
