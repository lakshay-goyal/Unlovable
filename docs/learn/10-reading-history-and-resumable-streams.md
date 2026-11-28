# 10 — Reading history and resumable streams

Spec 10 of feature 001-architecture-revamp adds the read side of projects: list
projects, read a project's turns and revisions, open the files of any revision,
read the diff a change produced, and follow a project live over Server-Sent
Events (SSE) without losing or repeating events.

## What Server-Sent Events are

SSE is a plain HTTP response that never finishes. The server keeps writing small
text blocks separated by a blank line:

```
retry: 3000

id: 1732790000000-0
data: {"type":"turn_queued","projectId":"…"}

: ping 1732790025000

```

- `data:` carries one JSON event.
- `id:` is the Redis stream id of that event. The browser remembers the last
  one.
- `retry:` tells the browser to wait 3 s before reconnecting.
- A line starting with `:` is a comment; we send `: ping <time>` every 25 s so
  proxies do not close an idle connection.

The browser's `EventSource` reconnects on its own and sends the last id it saw
in the `Last-Event-ID` header. That is how a sleeping tab or a phone that
changed networks resumes exactly where it stopped.

## Why "subscribe first, then read history"

Events live in two places: a Redis stream (history) and a Redis pub/sub channel
(live). The old codegen route read the database **then** subscribed, so anything
published in between was lost:

```
before (lost event)
  t0  route reads history ............ sees events 1,2
  t1  worker publishes event 3 ....... nobody is listening yet
  t2  route subscribes ............... waits forever for event 3

after (subscribe → buffer → catch up → flush → live)
  t0  route subscribes, starts buffering
  t1  worker publishes event 3 ....... buffered
  t2  route reads history ............ sends 1,2,3 (3 was also stored)
  t3  route flushes the buffer ....... 3 is not newer than the last id sent: skipped
  t4  live mode ...................... 4,5,… written as they arrive
```

The helper is `streamResumableEventsToResponse`
(`apps/backend/src/shared/sse/resumable-sse-stream.ts`). It compares stream ids
as two numbers (`"10-0"` is greater than `"9-0"`, which string order gets
wrong), so every event is written once and in order. If Redis is down it writes
one `stream_error` event and ends the response; the browser reconnects after
`retry`.

All open streams in one backend process share one Redis subscription per channel
(`redis-channel-fanout.ts`); each message goes only to the listeners of its
stream key. Ten tabs cost one Redis connection, not ten.

## Reading a project with curl

Every route needs a session cookie and answers `404 Project not found.` for a
missing, archived or another user's project.

```bash
COOKIE='better-auth.session_token=…'
API=http://localhost:3002

curl --cookie "$COOKIE" $API/api/projects
curl --cookie "$COOKIE" $API/api/projects/<projectId>
curl --cookie "$COOKIE" "$API/api/projects/<projectId>/turns?limit=20"
# older page: before = the createdAt of the oldest turn you have
curl --cookie "$COOKIE" "$API/api/projects/<projectId>/turns?before=2026-11-28T09:00:00.123Z"
curl --cookie "$COOKIE" $API/api/projects/<projectId>/revisions
curl --cookie "$COOKIE" $API/api/projects/<projectId>/revisions/<revisionId>
curl --cookie "$COOKIE" $API/api/projects/<projectId>/revisions/<revisionId>/diff

# live events, resuming after a known id
curl -N --cookie "$COOKIE" -H 'Last-Event-ID: 0-0' $API/api/projects/<projectId>/events
```

Turns come back oldest first (the newest `limit` of them); revisions come back
newest number first. Revision files are read from the revision store (S3 or
local disk), never from Postgres, and the diff of a first revision is `null`.
