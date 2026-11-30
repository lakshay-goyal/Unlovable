import { describe, expect, test } from 'bun:test';

import {
  createJobEventStreamReader,
  createJobEventStreamWriter,
} from '@repo/durable-job-runtime/src/events/job-event-stream.ts';

import { FakeRedisCommandClient } from '../__tests__/fake-redis-command-client';
import { FakeClock } from '../testing/fake-clock';

const streamKey = 'stream:events:codegen:job-1';
const pubSubChannel = 'codegen:events';

type SampleEvent = { type: string; jobId: string; message?: string };

/** Accepts `{ type, jobId, message? }`; throws like a zod event parser otherwise. */
function parseSampleEvent(raw: unknown): SampleEvent {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    typeof raw.type === 'string' &&
    'jobId' in raw &&
    typeof raw.jobId === 'string'
  ) {
    const message = 'message' in raw && typeof raw.message === 'string' ? raw.message : undefined;
    return message === undefined
      ? { type: raw.type, jobId: raw.jobId }
      : { type: raw.type, jobId: raw.jobId, message };
  }
  throw new Error('not a sample event');
}

function buildEventStream() {
  const redis = new FakeRedisCommandClient(new FakeClock(new Date('2026-11-28T10:00:00.000Z')));
  const writer = createJobEventStreamWriter('redis://unused-in-unit-tests', () =>
    redis.newConnection()
  );
  const reader = createJobEventStreamReader('redis://unused-in-unit-tests', () =>
    redis.newConnection()
  );
  return { redis, writer, reader };
}

async function appendSampleEvents(
  writer: ReturnType<typeof createJobEventStreamWriter>,
  count: number
): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 1; index <= count; index += 1) {
    ids.push(
      await writer.appendEvent<SampleEvent>({
        streamKey,
        pubSubChannel,
        event: { type: 'codegen.progress', jobId: 'job-1', message: `step ${index}` },
      })
    );
  }
  return ids;
}

describe('job event stream', () => {
  // TP17 (R13)
  test('TP17 appending an event stores it in the stream and announces it with its stream id and key', async () => {
    const { redis, writer } = buildEventStream();
    const event: SampleEvent = { type: 'codegen.started', jobId: 'job-1' };

    const streamId = await writer.appendEvent({ streamKey, pubSubChannel, event });

    const stored = redis.streamEntries(streamKey);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.entryId).toBe(streamId);
    expect(JSON.parse(stored[0]!.fields.event!)).toEqual(event);
    expect(redis.published).toHaveLength(1);
    expect(redis.published[0]!.channel).toBe(pubSubChannel);
    expect(JSON.parse(redis.published[0]!.message)).toEqual({ ...event, streamId, streamKey });
  });

  // TP17 (R13, E14)
  test('TP17 a failing announce still returns the id and the event stays readable', async () => {
    const { redis, writer, reader } = buildEventStream();
    redis.failNextCommand('PUBLISH', new Error('Connection closed'));
    const event: SampleEvent = { type: 'codegen.started', jobId: 'job-1' };

    const streamId = await writer.appendEvent({ streamKey, pubSubChannel, event });

    expect(typeof streamId).toBe('string');
    expect(redis.published).toEqual([]);
    const replayed = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: '0-0',
      maxCount: 10,
      parseEvent: parseSampleEvent,
    });
    expect(replayed).toEqual([{ streamId, event }]);
  });

  // TP17 (R13) — a failed store is the caller's problem: the error is thrown, nothing is announced.
  test('TP17 a failing store throws and announces nothing', async () => {
    const { redis, writer } = buildEventStream();
    const storeFailed = new Error('OOM command not allowed');
    redis.failNextCommand('XADD', storeFailed);

    let thrown: unknown = null;
    try {
      await writer.appendEvent({
        streamKey,
        pubSubChannel,
        event: { type: 'codegen.started', jobId: 'job-1' },
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe(storeFailed);
    expect(redis.published).toEqual([]);
  });

  // TP18 (R14)
  test('TP18 asking to expire a stream later sets its expiry', async () => {
    const { redis, writer } = buildEventStream();
    await appendSampleEvents(writer, 1);

    await writer.expireStreamLater({ streamKey, afterSeconds: 3_600 });

    expect(redis.expiresInSeconds.get(streamKey)).toBe(3_600);
  });

  // TP19 (R15, E15)
  test('TP19 reading after an id returns only newer events in order; 0-0 returns all; the newest returns none', async () => {
    const { writer, reader } = buildEventStream();
    const ids = await appendSampleEvents(writer, 4);

    const all = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: '0-0',
      maxCount: 100,
      parseEvent: parseSampleEvent,
    });
    const afterSecond = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: ids[1]!,
      maxCount: 100,
      parseEvent: parseSampleEvent,
    });
    const afterNewest = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: ids[3]!,
      maxCount: 100,
      parseEvent: parseSampleEvent,
    });

    expect(all.map((stored) => stored.streamId)).toEqual(ids);
    expect(all.map((stored) => stored.event.message)).toEqual([
      'step 1',
      'step 2',
      'step 3',
      'step 4',
    ]);
    expect(afterSecond.map((stored) => stored.streamId)).toEqual(ids.slice(2, 4));
    expect(afterNewest).toEqual([]);
  });

  // TP19 (R15)
  test('TP19 reading returns at most maxCount events', async () => {
    const { writer, reader } = buildEventStream();
    const ids = await appendSampleEvents(writer, 5);

    const page = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: '0-0',
      maxCount: 2,
      parseEvent: parseSampleEvent,
    });

    expect(page.map((stored) => stored.streamId)).toEqual(ids.slice(0, 2));
  });

  // TP19 (R15) — a stored event whose JSON is broken is skipped, the rest are returned.
  test('TP19 an event with broken JSON is skipped and the others are still returned', async () => {
    const { redis, writer, reader } = buildEventStream();
    const [firstId] = await appendSampleEvents(writer, 1);
    await redis.send('XADD', [streamKey, 'MAXLEN', '~', '5000', '*', 'event', '{broken']);
    const [lastId] = await appendSampleEvents(writer, 1);

    const events = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: '0-0',
      maxCount: 10,
      parseEvent: parseSampleEvent,
    });

    expect(events.map((stored) => stored.streamId)).toEqual([firstId!, lastId!]);
  });

  test('an event whose JSON is valid but whose shape the parser rejects is skipped', async () => {
    const { redis, writer, reader } = buildEventStream();
    const [firstId] = await appendSampleEvents(writer, 1);
    await redis.send('XADD', [
      streamKey,
      'MAXLEN',
      '~',
      '5000',
      '*',
      'event',
      JSON.stringify({ type: 'codegen.progress', jobId: 42 }),
    ]);
    const [lastId] = await appendSampleEvents(writer, 1);

    const events = await reader.readEventsAfter<SampleEvent>({
      streamKey,
      afterStreamId: '0-0',
      maxCount: 10,
      parseEvent: parseSampleEvent,
    });

    expect(events.map((stored) => stored.streamId)).toEqual([firstId!, lastId!]);
    expect(events.every((stored) => typeof stored.event.jobId === 'string')).toBe(true);
  });
});
