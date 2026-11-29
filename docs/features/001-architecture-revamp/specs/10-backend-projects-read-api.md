# Spec 10 — Projects read API and resumable project SSE

Feature: 001-architecture-revamp · Task: T10 · Tier: standard · P: P5,P6 ·
Depends: T00

## Problem

Today a user can only see "the latest code generation of a plan"
(`apps/backend/src/modules/plans/services/plans.service.ts:274-313`); there is
no way to list projects, read the conversation history of a project, list its
revisions, open the files of an older revision, or read the diff a change
produced (P5). The only live stream, `GET /api/code-generations/:id/events`,
reads the DB terminal state **then** subscribes to pub/sub
(`apps/backend/src/modules/plans/controllers/plans.controller.ts:528-553`), so
events published between those two steps are lost, and messages carry no `id:`,
so a client that reconnects (tab sleep, mobile network) cannot resume (P6).

When this task is done: spec 00's `GET /api/projects…` read routes answer real
data with explicit column selects and owner checks;
`GET /api/projects/:projectId/events` streams `ProjectStreamEvent`s with `id:`
lines and resumes from `Last-Event-ID` without gaps or duplicates; and a
reusable helper `streamResumableEventsToResponse` (used by spec 13 for the
legacy codegen stream) implements "subscribe first, catch up from the stream,
then go live".

## Requirements

- **R1** (P5) When an authenticated user calls `GET /api/projects`, the project
  read service shall return `200` with `{ projects: ProjectSummary[] }` for that
  user only, newest `updatedAt` first, excluding archived projects, each with
  `headRevisionNumber` and `activePreviewStatus`.
- **R2** (P5) When an authenticated user calls `GET /api/projects/:projectId`
  for a project they own, the project read service shall return `200` with
  `{ project: ProjectDetail }` including `defaultThreadId`, `headRevision` and
  `activePreview`.
- **R3** (P5) If the project does not exist, is archived, or belongs to another
  user, then every route of this spec shall answer `404` with message
  `Project not found.`.
- **R4** (P5) When an authenticated owner calls
  `GET /api/projects/:projectId/turns`, the project read service shall return
  `{ turns: TurnSummary[] }` in chronological order (oldest first), limited to
  `limit` (default 50, max 100) turns, filtered by `threadId` when given and
  older than `before` when given.
- **R5** (P5) When an owner calls `GET /api/projects/:projectId/revisions`, the
  project read service shall return `{ revisions: RevisionSummary[] }`, newest
  revision number first, limited to `limit` (default 50).
- **R6** (P5) When an owner calls
  `GET /api/projects/:projectId/revisions/:revisionId`, the project read service
  shall return `{ revision, files }` where `files` are the revision's files
  loaded through the `RevisionStore`, sorted by path, each with a `language`.
- **R7** (P5) When an owner calls
  `GET /api/projects/:projectId/revisions/:revisionId/diff`, the project read
  service shall return `{ revisionId, patch }` where `patch` is the stored
  unified diff or `null` for a root revision.
- **R8** (P5) If the revision id does not belong to the given project, then the
  revision routes shall answer `404` with message `Revision not found.`.
- **R9** (P6) When a client opens `GET /api/projects/:projectId/events`, the
  resumable SSE helper shall send every stored event after the `Last-Event-ID`
  header (or `?lastEventId=` when the header is missing, or from the beginning
  when both are missing) as `id: <streamId>` + `data: <json>` messages, then
  keep streaming live events.
- **R10** (P6) While the helper is catching up from the stream, the resumable
  SSE helper shall buffer live pub/sub messages for the same stream key and,
  after catch-up, send each buffered or live message whose stream id is greater
  than the last id sent exactly once, in stream-id order.
- **R11** (P6) If the stream holds no event after the start id and nothing was
  sent, then the resumable SSE helper shall send the caller's
  `eventsToSendWhenStreamIsEmpty` (without `id:` lines) once.
- **R12** (P6) While a stream is open, the resumable SSE helper shall write a
  `: ping <timestamp>` comment every 25 seconds and, when the request closes,
  remove its listener, clear its timers and ignore any later write.
- **R13** (P6) The resumable SSE helper shall share one Redis pub/sub
  subscription per channel per backend process across all open streams,
  delivering a message only to listeners whose stream key equals the message's
  `streamKey`.
- **R14** (P5) If a request has no session user, then every route of this spec
  shall answer `401`.

## Decisions

- Turns are queried newest-first with `LIMIT` (so `before` pagination is cheap
  with index `turn_project_created_idx`) and then reversed in the service to
  chronological order for display —
  `turn_thread_created_idx`/`turn_project_created_idx` from spec 00 § A.
- Revision files come only from the `RevisionStore` (S3/local disk), never from
  Postgres — `decisions.md` D5.
- Language is computed by the injected `getLanguageFromFilePath` from
  `@repo/generated-artifact-xml` (spec 02 stub in this worktree; tests inject a
  fake) instead of copying the language map again.
- The SSE helper subscribes **before** reading history (subscribe → buffer →
  catch up → flush → live). This is the standard way to close the race at
  `plans.controller.ts:528-553`.
- One Redis subscription per channel per process, modelled on
  `apps/backend/src/modules/plans/services/code-generation-events.service.ts:13-82`,
  so N open browser tabs cost one Redis connection, not N.
- Stream ids are compared as two integers (`milliseconds-sequence`), never as
  strings (`"10-0" < "9-0"` as strings).
- The helper takes a `JobEventStreamReader` (spec 01) as an injected dependency;
  production default is `createJobEventStreamReader(env.redisUrl)`.
- Archived projects count as missing (404) for every read route — simplest owner
  rule.

## Contracts

All DTOs (`ProjectSummary`, `ProjectDetail`, `TurnSummary`, `RevisionSummary`,
`PreviewSessionSummary`, `…ResponseData`), routes, validators and the helper
signature `streamResumableEventsToResponse` are fixed by spec 00 § B and § I.
New shapes introduced here:

```ts
// apps/backend/src/modules/projects/repositories/project-read.repository.ts
export type ProjectListRow = {
  id: string;
  name: string;
  techStack: string;
  headRevisionId: string | null;
  headRevisionNumber: number | null;
  activePreviewStatus: PreviewSessionStatus | null;
  originPlanId: string | null;
  createdAt: Date;
  updatedAt: Date;
};
export type TurnRow = typeof turn.$inferSelect; // explicit select of every TurnSummary column
export type RevisionRow = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: Date;
};
export type PreviewSessionRow = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  errorMessage: string | null;
};
export interface ProjectReadRepository {
  listProjectsForUser(userId: string): Promise<ProjectListRow[]>;
  findProjectForUser(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectListRow | null>;
  findDefaultThreadIdForProject(projectId: string): Promise<string | null>;
  findActivePreviewSessionForProject(
    projectId: string
  ): Promise<PreviewSessionRow | null>;
  listTurnsForProject(input: {
    projectId: string;
    threadId: string | null;
    limit: number;
    before: Date | null;
  }): Promise<TurnRow[]>; // newest first
  listRevisionsForProject(input: {
    projectId: string;
    limit: number;
  }): Promise<RevisionRow[]>; // newest first
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow | null>;
}
export class PostgresProjectReadRepository implements ProjectReadRepository {
  constructor(database = db);
}
```

SQL shape of `listProjectsForUser` (drizzle, explicit columns, one query):

```sql
SELECT p.id, p.name, p.tech_stack, p.head_revision_id, p.origin_plan_id, p.created_at, p.updated_at,
       r.number AS head_revision_number, ps.status AS active_preview_status
FROM project p
LEFT JOIN revision r ON r.id = p.head_revision_id
LEFT JOIN preview_session ps ON ps.project_id = p.id AND ps.status IN ('creating','ready','paused')
WHERE p.user_id = $1 AND p.archived_at IS NULL
ORDER BY p.updated_at DESC;
```

(`findProjectForUser` is the same query plus `AND p.id = $2 LIMIT 1`.)

```ts
// apps/backend/src/modules/projects/services/project-read.service.ts
export class ProjectReadService {
  constructor(dependencies: {
    projectReadRepository: ProjectReadRepository;
    revisionStore: RevisionStore; // @repo/project-revisions (spec 03)
    getLanguageFromFilePath: (filePath: string) => string; // @repo/generated-artifact-xml (spec 02)
  });
  listProjectsForUser(userId: string): Promise<ProjectsListResponseData>;
  getProjectDetailForUser(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectDetailResponseData>;
  listTurnsForUser(input: {
    userId: string;
    projectId: string;
    threadId: string | null;
    limit: number;
    before: string | null;
  }): Promise<TurnsListResponseData>;
  listRevisionsForUser(input: {
    userId: string;
    projectId: string;
    limit: number;
  }): Promise<RevisionsListResponseData>;
  getRevisionFilesForUser(input: {
    userId: string;
    projectId: string;
    revisionId: string;
  }): Promise<RevisionFilesResponseData>;
  getRevisionDiffForUser(input: {
    userId: string;
    projectId: string;
    revisionId: string;
  }): Promise<RevisionDiffResponseData>;
}
export const projectReadService: ProjectReadService;
```

```ts
// apps/backend/src/modules/projects/controllers/project-read.controller.ts (same export names as the spec 00 stubs; factory mirrors spec 12)
export function createProjectReadControllers(
  service: ProjectReadService,
  readUserId = requireSessionUserId
): {
  listProjectsController: RequestHandler;
  getProjectController: RequestHandler;
  listProjectTurnsController: RequestHandler;
  listProjectRevisionsController: RequestHandler;
  getProjectRevisionController: RequestHandler;
  getProjectRevisionDiffController: RequestHandler;
};
export const { listProjectsController /* … */ } =
  createProjectReadControllers(projectReadService);

// apps/backend/src/modules/projects/controllers/project-events.controller.ts
export function createProjectEventsController(dependencies?: {
  readUserId?: (request: Request) => Promise<string>; // default requireSessionUserId
  requireOwnedProject?: (input: {
    userId: string;
    projectId: string;
  }) => Promise<unknown>; // default requireProjectOwnedByUser
  streamEvents?: <TEvent extends { type: string }>(
    options: ResumableSseStreamOptions<TEvent>
  ) => Promise<void>; // default streamResumableEventsToResponse
}): RequestHandler;
export const streamProjectEventsController = createProjectEventsController();
```

The helper's returned promise resolves once the stream is live (after catch-up
and flush) or once the request has closed or the error path ended the response —
never only on client close, so controllers and tests can `await` it.

```ts
// apps/backend/src/shared/sse/stream-id-comparison.ts
export function isStreamIdGreaterThan(left: string, right: string): boolean; // "ms-seq" numeric compare
export const STREAM_START_ID = '0-0';

// apps/backend/src/shared/sse/redis-channel-fanout.ts
export type ChannelMessageListener = (
  message: PublishedStreamEvent<{ type: string }>
) => void;
export class RedisChannelFanout {
  constructor(dependencies: {
    reader: JobEventStreamReader;
    log: PipelineLogger;
  });
  addListener(input: {
    channel: string;
    streamKey: string;
    listener: ChannelMessageListener;
  }): Promise<() => void>;
}
export const redisChannelFanout: RedisChannelFanout; // reader = createJobEventStreamReader(env.redisUrl)

// apps/backend/src/shared/sse/resumable-sse-stream.ts (signature from spec 00 § I, plus an injectable variant)
export const SSE_PING_INTERVAL_MS = 25_000;
export const SSE_CATCH_UP_PAGE_SIZE = 500;
export const SSE_CLIENT_RETRY_MS = 3_000;
export function createResumableSseStreamer(dependencies: {
  reader: JobEventStreamReader;
  fanout: RedisChannelFanout;
  log: PipelineLogger;
  setIntervalFunction?: typeof setInterval;
  clearIntervalFunction?: typeof clearInterval;
}): <TEvent extends { type: string }>(
  options: ResumableSseStreamOptions<TEvent>
) => Promise<void>;
export async function streamResumableEventsToResponse<
  TEvent extends { type: string },
>(options: ResumableSseStreamOptions<TEvent>): Promise<void>; // production instance
```

Wire format written by the helper:

```
retry: 3000\n\n                       (once, first)
id: 1732790000000-0\ndata: {...}\n\n   (each stored or live event)
data: {...}\n\n                        (eventsToSendWhenStreamIsEmpty only)
: ping 1732790025000\n\n               (every 25 s)
```

The `data` JSON of a live message is the **event only** (the
`streamId`/`streamKey` fields added by the publisher are removed before
writing), so stored and live messages look the same to clients.

Log stages: `backend.sse.open` `{ streamKey, lastEventId }`,
`backend.sse.catch_up.completed` `{ streamKey, sentCount }`, `backend.sse.close`
`{ streamKey, sentCount }`, `backend.sse.write.failed` `{ streamKey, error }`,
`backend.sse.fanout.subscribe.failed` `{ channel, error }`.

## Changes

1. `apps/backend/src/shared/sse/stream-id-comparison.ts` (new) —
   `isStreamIdGreaterThan` splits on `-`, compares milliseconds then sequence as
   numbers; malformed ids compare as `0-0`.
2. `apps/backend/src/shared/sse/redis-channel-fanout.ts` (new) — modelled on
   `code-generation-events.service.ts:13-82`:
   `Map<channel, { subscribed: Promise<…> | null; listenersByStreamKey: Map<string, Set<listener>> }>`.
   Step 1: on first `addListener` for a channel call
   `reader.subscribeToChannel({ channel, onMessage })`; if subscribing fails,
   reset the entry so the next call retries and rethrow. Step 2: `onMessage`
   looks up `listenersByStreamKey.get(message.streamKey)` and calls each
   listener inside `try/catch` (a throwing listener is logged and never stops
   others). Step 3: the returned remove function deletes the listener and the
   empty set. The Redis subscription itself stays open for the process lifetime
   (same as today).
3. `apps/backend/src/shared/sse/resumable-sse-stream.ts` — replace the spec 00
   stub with `createResumableSseStreamer` and the production
   `streamResumableEventsToResponse`. Algorithm, one small private function per
   step:
   - `writeSseHeaders(response)` — status 200,
     `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`,
     `Connection: keep-alive`, `X-Accel-Buffering: no` (same as
     `plans.controller.ts:511-516`), `flushHeaders()`, then `retry: 3000\n\n`.
   - Step 1 `startBufferingLiveMessages` — state object
     `{ mode: 'buffering' | 'live' | 'closed', buffer: [], lastSentStreamId, sentCount }`;
     add a fan-out listener for `(pubSubChannel, streamKey)` that pushes to
     `buffer` while buffering, or calls `writeLiveMessageIfNew` while live.
   - Step 2 `sendStoredEventsAfter(startId)` — loop:
     `reader.readEventsAfter({ streamKey, afterStreamId: cursor, maxCount: 500 })`;
     write each as `id:`+`data:`; set `lastSentStreamId`; stop when a page has
     fewer than 500 entries or the request closed.
   - Step 3 — if `sentCount === 0` and
     `eventsToSendWhenStreamIsEmpty.length > 0`, write them as `data:` only.
   - Step 4 `flushBufferedMessages` — sort the buffer by stream id, write each
     message with an id greater than `lastSentStreamId`, then set
     `mode = 'live'`.
   - Step 5 — `setInterval` ping every 25 s.
   - `request.on('close')` → `mode = 'closed'`, remove listener,
     `clearInterval`, log `backend.sse.close`. Every write goes through
     `writeToResponseSafely`, which does nothing when closed and catches/logs
     write errors.
   - If the catch-up read throws (Redis down), log
     `backend.sse.catch_up.failed`, write one `data:` event
     `{ "type": "stream_error", "message": "Live updates are temporarily unavailable. Reconnecting…" }`,
     and end the response so `EventSource` reconnects.
4. `apps/backend/src/modules/projects/repositories/project-read.repository.ts`
   (new) — `PostgresProjectReadRepository` per Contracts; every query selects
   named columns only (no `select()` without arguments). `listTurnsForProject`:
   `WHERE project_id = $1 [AND thread_id = $2] [AND created_at < $before] ORDER BY created_at DESC LIMIT $limit`.
   `listRevisionsForProject`: `ORDER BY number DESC LIMIT`.
   `findDefaultThreadIdForProject`: `ORDER BY created_at ASC LIMIT 1`.
   `findActivePreviewSessionForProject`:
   `status IN ('creating','ready','paused') LIMIT 1`. Export
   `projectReadRepository` instance.
5. `apps/backend/src/modules/projects/services/project-read.service.ts` (new) —
   `ProjectReadService` per Contracts. Private helpers: `requireOwnedProjectRow`
   (repository `findProjectForUser`; null →
   `NotFoundError('Project not found.')`), `requireRevisionInProject` (null →
   `NotFoundError('Revision not found.')`), mappers `mapProjectRowToSummary`,
   `mapTurnRowToSummary`, `mapRevisionRowToSummary`,
   `mapPreviewSessionRowToSummary` (dates → `toISOString()`, `null` stays
   `null`). `listTurnsForUser` parses `before` with `new Date(before)`, clamps
   `limit` to 1–100 (default 50), and reverses the repository result.
   `getRevisionFilesForUser` maps store files to
   `{ path, content, language: getLanguageFromFilePath(path) }` sorted by path.
   Production instance wires `projectReadRepository`,
   `createRevisionStoreFromEnvironment()` and `getLanguageFromFilePath`.
6. `apps/backend/src/modules/projects/controllers/project-read.controller.ts` —
   replace the six stubs. Each controller:
   `const userId = await requireSessionUserId(request)`, read validated
   params/query, call one service method,
   `ResponseWriter.success(response, data, '<Thing> loaded.')`
   (`Projects loaded.`, `Project loaded.`, `Turns loaded.`, `Revisions loaded.`,
   `Revision loaded.`, `Revision diff loaded.`).
7. `apps/backend/src/modules/projects/controllers/project-events.controller.ts`
   — replace the stub: `requireSessionUserId`, `requireProjectOwnedByUser` (spec
   00 shared),
   `lastEventId = request.header('last-event-id') ?? query.lastEventId ?? null`
   (header value ignored unless it matches `^\d+-\d+$`), then
   `await streamResumableEventsToResponse({ request, response, streamKey: buildProjectEventStreamKey(projectId), pubSubChannel: PROJECT_EVENTS_CHANNEL, lastEventId, eventsToSendWhenStreamIsEmpty: [], logContext: { projectId, userId } })`.
8. Tests (new): `shared/sse/stream-id-comparison.test.ts`,
   `shared/sse/redis-channel-fanout.test.ts`,
   `shared/sse/resumable-sse-stream.test.ts`,
   `shared/sse/__tests__/fake-sse-response.ts` (records `status`, headers and
   every written string; `simulateClientClose()`),
   `modules/projects/services/project-read.service.test.ts`,
   `modules/projects/repositories/__tests__/in-memory-project-read-repository.ts`,
   `modules/projects/repositories/project-read.repository.integration.test.ts`
   (skips without Postgres),
   `modules/projects/controllers/project-read.controller.test.ts`,
   `modules/projects/controllers/project-events.controller.test.ts`.
9. `docs/learn/10-reading-history-and-resumable-streams.md` (new).

## Edge cases

- **E1** `Last-Event-ID` is the last event in the stream → nothing replayed,
  only new live events (R9).
- **E2** A live message arrives between subscribe and the end of catch-up and is
  also in the XRANGE result → sent once (R10).
- **E3** Live message ids arrive out of order in the buffer → sent in stream-id
  order (R10).
- **E4** `"10-0"` vs `"9-0"` → `10-0` is greater (numeric compare) (R10).
- **E5** Stream key expired / never existed and no legacy events → only `retry:`
  and pings (R11).
- **E6** Client disconnects during catch-up → no further writes, no thrown
  error, listener removed (R12).
- **E7** Malformed `Last-Event-ID` header (`abc`) → ignored, replay from the
  start (R9).
- **E8** Redis down when catching up → one `stream_error` data event, response
  ends (R9).
- **E9** Another user's project id → 404, no stream opened (R3).
- **E10** `limit=0` or `limit=1000` → 400 from the spec 00 validator before the
  controller (R4).
- **E11** Revision id from project B requested under project A → 404
  `Revision not found.` (R8).
- **E12** Root revision diff → `patch: null` (R7).
- **E13** Project with no head yet (create still running) →
  `headRevision: null`, `headRevisionNumber: null` (R2).
- **E14** Two tabs open the same project stream → one fan-out subscription, both
  receive each event (R13).

## Test plan

- **TP01** (R10, E4) Stream ids compare numerically by milliseconds then
  sequence → `isStreamIdGreaterThan('10-0','9-0')` true, `('5-1','5-2')` false ·
  `apps/backend/src/shared/sse/stream-id-comparison.test.ts`
- **TP02** (R13, E14) Two listeners on one channel with different stream keys
  get only their own messages and the reader is subscribed once → delivered
  messages per listener, subscribe count 1 ·
  `apps/backend/src/shared/sse/redis-channel-fanout.test.ts`
- **TP03** (R13) A listener that throws does not stop the next listener → second
  listener still receives the message ·
  `apps/backend/src/shared/sse/redis-channel-fanout.test.ts`
- **TP04** (R9, E1) A client resuming after event 2 of 4 receives events 3 and 4
  with their ids → written text contains `id: 3-0` and `id: 4-0` only ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP05** (R9, E7) A malformed last event id replays the whole stream → all
  stored events written ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP06** (R10, E2) An event published while catch-up is reading is written
  exactly once → the event's id appears once in the output ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP07** (R10, E3) Buffered live messages are flushed in stream-id order and
  then new live messages stream directly → order of ids in output ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP08** (R11, E5) An empty stream sends the provided legacy events once
  without ids; a non-empty stream never sends them → output contents ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP09** (R12, E6) Closing the client stops writes, removes the listener and
  clears the ping timer → no writes after close, fan-out has no listener ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP10** (R12) The helper writes the SSE headers, `retry: 3000` first and a
  ping comment when the injected interval fires → headers and `: ping` text ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP11** (R9, E8) A failing catch-up read writes one `stream_error` event and
  ends the response → output and ended flag ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP12** (R1) Listing projects returns only the caller's non-archived
  projects, newest first, with head number and preview status → DTO list ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP13** (R2, E13) Project detail includes default thread, head revision
  summary and active preview, and null head fields before the first generation →
  DTO values ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP14** (R3, E9) Another user's project answers not found →
  `NotFoundError('Project not found.')` ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP15** (R4) Turns come back oldest first, limited, filtered by thread and by
  `before` → ids in order ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP16** (R5) Revisions come back newest number first, limited → numbers in
  order ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP17** (R6) Revision files are loaded from the revision store, sorted by
  path, with languages from the injected function → files array ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP18** (R7, E12) The diff of a child revision returns its stored patch and a
  root revision returns null → `patch` values ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP19** (R8, E11) A revision of another project answers not found →
  `NotFoundError('Revision not found.')` ·
  `apps/backend/src/modules/projects/services/project-read.service.test.ts`
- **TP20** (R1, R4, R5) The Postgres repository selects explicit columns, joins
  head number and active preview status, and orders as documented (skips without
  Postgres) → returned rows ·
  `apps/backend/src/modules/projects/repositories/project-read.repository.integration.test.ts`
- **TP21** (R14) Each read controller without a session answers 401 and with a
  session returns the service data with 200 → status codes and bodies through an
  express app with the spec 00 error handler ·
  `apps/backend/src/modules/projects/controllers/project-read.controller.test.ts`

- **TP22** (R10) A resumed stream never resends the client's last id: the start
  id seeds `lastSentStreamId`, a late pub/sub copy of it in the buffer and
  duplicate live copies are dropped → no `id:` written ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP23** (R13) Calling a remove function twice never removes another tab that
  reused the stream key → the second tab still receives the message ·
  `apps/backend/src/shared/sse/redis-channel-fanout.test.ts`
- **TP24** (R12) A client that disconnects while the fan-out is still
  subscribing leaks no listener or ping timer → every interval cleared, nothing
  written after close ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP25** (R9, R13) A Redis subscribe failure after headers were sent writes
  one `stream_error` event, ends the response and logs
  `backend.sse.fanout.subscribe.failed`; the fan-out retries on the next
  `addListener` → output, ended flag, later delivery ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`,
  `apps/backend/src/shared/sse/redis-channel-fanout.test.ts`
- **TP26** (R9) Catch-up pages through more than one 500-entry page → all 1000
  stored ids written once in order, then live ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP27** (R9, R10) A live event's `data:` JSON equals a stored one's, without
  `streamId`/`streamKey` → parsed data list ·
  `apps/backend/src/shared/sse/resumable-sse-stream.test.ts`
- **TP28** (R14, R3, R9) The events route answers 401 JSON without a session and
  404 for another user's project, opening no stream; a valid `Last-Event-ID`
  header resumes, the query is used when the header is missing, and a malformed
  or empty header replays from the start → status, content type, ids ·
  `apps/backend/src/modules/projects/controllers/project-events.controller.test.ts`
- **TP29** (R4) Paging turns with `before` = the oldest returned `createdAt`
  (millisecond ISO) returns every turn exactly once even when turns sit inside
  one millisecond (Postgres keeps microseconds) → ids seen (skips without
  Postgres) ·
  `apps/backend/src/modules/projects/repositories/project-read.repository.integration.test.ts`

## Out of scope

- Creating turns, reverting, preview endpoints — specs 11 and 12.
- The legacy codegen SSE route — spec 13 (it reuses this helper).
- Writing events into streams — producers in specs 06, 07, 08, 09, 11, 12.
- Presigned S3 URLs for large snapshots — later; files go through the backend
  for now.

## Open questions

- **Q1** Should revision files be paginated for very large projects? — default:
  no, a revision is one app (tens to a few hundred files) — blocks: nothing.
- **Q2** Should an SSE stream close itself after a terminal event? — default:
  no, the project stream is long-lived (preview events keep coming); the client
  closes it — blocks: nothing.

- **Q3** Controller factories (`createProjectReadControllers`,
  `createProjectEventsController`) were added to Contracts during TDD so tests
  can inject the session reader, mirroring spec 12 — default: keep — blocks:
  nothing.
- **Q4** R11 on resume: should `eventsToSendWhenStreamIsEmpty` be sent only when
  `lastEventId` is null (spec 13's legacy stream would otherwise resend legacy
  events on every quiet reconnect)? — default: as written (any empty catch-up);
  spec 13 passes `[]` when resuming — blocks: spec 13.
- **Q5** Live messages from two producers can be published out of stream order;
  in live mode the older id is dropped as "not greater than last sent" until the
  client reconnects — default: accept — blocks: nothing.
- **Q6** `RevisionNotFoundError`/`RevisionIntegrityError` from the
  `RevisionStore` when the DB row exists but S3 is missing or corrupt — default:
  let it surface as 500 (no test) — blocks: nothing.
- **Q7** `findDefaultThreadIdForProject` returns `string | null` but
  `ProjectDetail.defaultThreadId` is `string` — default: every project is
  created with its thread in one transaction (spec 00), so null is an internal
  error — blocks: nothing.
- **Q8** Malformed `Last-Event-ID` header plus a valid `?lastEventId=` —
  default: fall back to the query value (header ignored as if missing) — blocks:
  nothing.
- **Q9** TP29 needs a cursor that survives millisecond truncation (round
  `created_at` with `date_trunc('milliseconds', …)` in the compare, or compare
  `< $before` on truncated values) — default: truncate in SQL — blocks: nothing.
- **Q10** Spec 00's `projects.routes.test.ts` TP30 expects `501` for the seven
  spec 10 routes; once the real controllers land those rows go red — default:
  `/feature-execute` narrows TP30's route table to specs 11/12 as part of wiring
  (a spec 00 test owned by the stub contract, not by this spec's red set) —
  blocks: nothing.

## Verification

```
bun test apps/backend/src/shared/sse apps/backend/src/modules/projects
bunx turbo run check-types --filter=backend
docker compose up -d postgres redis && bun test apps/backend/src/modules/projects/repositories
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-10 <base-sha>
```

Manual (after spec 01 merges):
`curl -N -H 'Last-Event-ID: 0-0' --cookie <session> http://localhost:3002/api/projects/<id>/events`.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, written so a first-year student can follow every
line. For this spec:

- The SSE helper is the trickiest file. Keep each numbered step from the Changes
  list as its own small function with the step number in a comment, and keep the
  shared state in one plain object named `streamState`.
- Long, explicit names: `sendStoredEventsAfterLastEventId`,
  `flushBufferedLiveMessagesInOrder`, `writeToResponseSafely`,
  `mapTurnRowToSummary`.
- No clever generics beyond the one `TEvent` parameter; no streams libraries;
  `for...of` loops for paging.
- Controllers stay three steps: who is the user, call one service method, write
  the response.

## Learning note

Write `docs/learn/10-reading-history-and-resumable-streams.md`: what Server-Sent
Events are, why "subscribe first, then read history" closes the gap, how
`Last-Event-ID` lets a browser resume, an ASCII timeline of the race before and
after, and how to read a project's turns and revisions with `curl`.
