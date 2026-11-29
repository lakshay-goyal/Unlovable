# Spec 10 test manifest

Worktree `../Unlovable-worktrees/001-architecture-revamp-10` · base
`feat/001-architecture-revamp-00` @ 347f6ea · snapshot `tests/10-tests.sha` (9
files). Run:
`bun test apps/backend/src/shared/sse apps/backend/src/modules/projects` — 7
files fail to load (missing module/export), so all their rows are red.

- TP01 · R10 · apps/backend/src/shared/sse/stream-id-comparison.test.ts::TP01
  stream ids compare numerically by milliseconds then sequence · green ·
  stream-id-comparison module missing
- TP02 · R13 · apps/backend/src/shared/sse/redis-channel-fanout.test.ts::TP02
  listeners on one channel get only their stream key and Redis is subscribed
  once · green · redis-channel-fanout module missing
- TP03 · R13 · apps/backend/src/shared/sse/redis-channel-fanout.test.ts::TP03 a
  listener that throws does not stop the next listener · green ·
  redis-channel-fanout module missing
- TP04 · R9 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP04 a
  client resuming after event 2 of 4 receives only events 3 and 4 with their ids
  · green · fanout module, streamer factory missing
- TP05 · R9 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP05 a
  malformed last event id replays the whole stream · green · fanout module,
  streamer factory missing
- TP06 · R10 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP06 an
  event published while catch-up is reading is written exactly once · green ·
  fanout module, streamer factory missing
- TP07 · R10 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP07
  buffered live messages are flushed in stream-id order, then live messages
  stream directly · green · fanout module, streamer factory missing
- TP08 · R11 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP08 an
  empty stream sends the legacy events once, without ids · green · fanout
  module, streamer factory missing
- TP09 · R12 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP09 a
  client that disconnects during catch-up gets no further writes and no error ·
  green · fanout module, streamer factory missing
- TP10 · R12 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP10
  the helper writes SSE headers, retry first, and a ping comment every 25
  seconds · green · fanout module, streamer factory missing
- TP11 · R9 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP11 a
  failing catch-up read writes one stream_error event and ends the response ·
  green · fanout module, streamer factory missing
- TP12 · R1 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP12
  listing returns only the caller's non-archived projects, newest first… · green
  · project-read service module missing
- TP13 · R2 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP13
  project detail includes the default thread, head revision and active preview ·
  green · project-read service module missing
- TP14 · R3 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP14
  another user's, an archived or a missing project answers Project not found ·
  green · project-read service module missing
- TP15 · R4 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP15
  turns come back oldest first, limited to the newest ones, filtered by thread
  and before · green · project-read service module missing
- TP16 · R5 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP16
  revisions come back newest number first, limited · green · project-read
  service module missing
- TP17 · R6 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP17
  revision files are loaded from the revision store, sorted by path, with
  injected languages · green · project-read service module missing
- TP18 · R7 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP18
  a child revision returns its stored patch and a root revision returns null ·
  green · project-read service module missing
- TP19 · R8 ·
  apps/backend/src/modules/projects/services/project-read.service.test.ts::TP19
  a revision of another project answers Revision not found · green ·
  project-read service module missing
- TP20 · R1,R4,R5 ·
  apps/backend/src/modules/projects/repositories/project-read.repository.integration.test.ts::TP20
  (4 tests) · green · repository module missing (skips without Postgres once
  built)
- TP21 · R14 ·
  apps/backend/src/modules/projects/controllers/project-read.controller.test.ts::TP21
  every read route without a session answers 401 (+3) · green · service module,
  controller factory missing
- TP22 · R10 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP22 a
  resumed stream never resends the last id the client already has · green ·
  fanout module, streamer factory missing
- TP23 · R13 · apps/backend/src/shared/sse/redis-channel-fanout.test.ts::TP23
  removing a listener twice never removes another tab that reused the stream key
  · green · redis-channel-fanout module missing
- TP24 · R12 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP24 a
  client that disconnects while the fan-out is still subscribing leaks no
  listener or timer · green · fanout module, streamer factory missing
- TP25 · R9,R13 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP25
  a failing Redis subscribe after headers were sent… +
  apps/backend/src/shared/sse/redis-channel-fanout.test.ts::TP25 a failed Redis
  subscribe is retried… · green · fanout module, streamer factory missing
- TP26 · R9 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP26
  catch-up pages through more than one page… · green · fanout module, streamer
  factory missing
- TP27 · R9,R10 · apps/backend/src/shared/sse/resumable-sse-stream.test.ts::TP27
  a live event is written with the same data JSON as a stored one… · green ·
  fanout module, streamer factory missing
- TP28 · R14,R3,R9 ·
  apps/backend/src/modules/projects/controllers/project-events.controller.test.ts::TP28
  (5 tests) · green · fanout module, controller factory missing
- TP29 · R4 ·
  apps/backend/src/modules/projects/repositories/project-read.repository.integration.test.ts::TP29
  paging with before = the oldest returned createdAt returns every turn exactly
  once · disputed · repository module missing (skips without Postgres once
  built)
