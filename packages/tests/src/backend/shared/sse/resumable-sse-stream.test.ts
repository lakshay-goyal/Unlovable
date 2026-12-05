import { RedisChannelFanout } from 'backend/src/shared/sse/redis-channel-fanout.ts';
import {
  SSE_CATCH_UP_PAGE_SIZE,
  SSE_CLIENT_RETRY_MS,
  SSE_PING_INTERVAL_MS,
  createResumableSseStreamer,
} from 'backend/src/shared/sse/resumable-sse-stream.ts';
import { describe, expect, test } from 'bun:test';

import {
  ControllableJobEventStream,
  FakeSseRequest,
  FakeSseResponse,
  ManualIntervalTimers,
  waitUntil,
} from './__tests__/fake-sse-response';

import type { InMemoryJobEventStream } from '../../../durable-job-runtime/testing';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

const channel = 'project:events';
const streamKey = 'stream:events:project:p-1';
const otherStreamKey = 'stream:events:project:p-2';

type TestEvent = { type: string; step: number };

function event(step: number): TestEvent {
  return { type: 'turn_progress', step };
}

/** Accepts `{ type: string, step: number }`; throws like a zod event parser otherwise. */
function parseTestEvent(raw: unknown): TestEvent {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    typeof raw.type === 'string' &&
    'step' in raw &&
    typeof raw.step === 'number'
  ) {
    return { type: raw.type, step: raw.step };
  }
  throw new Error('not a test event');
}

/** Everything one SSE test needs: a stream, the streamer under test, a fake request/response. */
function createHarness(
  options: {
    stream?: InMemoryJobEventStream;
    lastEventId?: string | null;
    eventsToSendWhenStreamIsEmpty?: TestEvent[];
    headers?: Record<string, string>;
  } = {}
) {
  const stream = options.stream ?? new ControllableJobEventStream();
  const logs: Array<{ level: string; stage: string; fields?: Record<string, unknown> }> = [];
  const log: PipelineLogger = (level, stage, fields) => logs.push({ level, stage, fields });
  const timers = new ManualIntervalTimers();
  const fanout = new RedisChannelFanout({ reader: stream, log });
  const streamEvents = createResumableSseStreamer({
    reader: stream,
    fanout,
    log,
    setIntervalFunction: timers.setIntervalFunction,
    clearIntervalFunction: timers.clearIntervalFunction,
  });
  const request = new FakeSseRequest(options.headers);
  const response = new FakeSseResponse();

  function start() {
    return streamEvents<TestEvent>({
      request: request.asExpressRequest(),
      response: response.asExpressResponse(),
      streamKey,
      pubSubChannel: channel,
      lastEventId: options.lastEventId ?? null,
      eventsToSendWhenStreamIsEmpty: options.eventsToSendWhenStreamIsEmpty ?? [],
      parseEvent: parseTestEvent,
      logContext: { projectId: 'p-1', userId: 'user-1' },
    });
  }

  return { stream, fanout, logs, timers, request, response, start };
}

async function storeEvents(stream: InMemoryJobEventStream, steps: number[]): Promise<void> {
  for (const step of steps) {
    await stream.appendEvent({ streamKey, pubSubChannel: channel, event: event(step) });
  }
}

/** Waits until the stream is live: the helper resolved (or the last expected id was written). */
async function startAndWaitForLive(harness: ReturnType<typeof createHarness>): Promise<void> {
  await harness.start();
  await waitUntil(() => harness.timers.intervals.length > 0);
}

describe('resumable SSE stream', () => {
  test('a stored or live event that fails the parser is skipped and later events still arrive', async () => {
    const harness = createHarness();
    const malformed = { type: 'turn_progress', step: 'not-a-number' };
    await storeEvents(harness.stream, [1]);
    await harness.stream.appendEvent({ streamKey, pubSubChannel: channel, event: malformed });
    await storeEvents(harness.stream, [3]);

    await startAndWaitForLive(harness);
    await harness.stream.appendEvent({ streamKey, pubSubChannel: channel, event: malformed });
    await storeEvents(harness.stream, [5]);
    await waitUntil(() => harness.response.writtenIds().length === 3);

    expect(harness.response.writtenIds()).toEqual(['1-0', '3-0', '5-0']);
    expect(harness.response.text()).not.toContain('not-a-number');
  });

  test('constants match the wire contract', () => {
    expect(SSE_PING_INTERVAL_MS).toBe(25_000);
    expect(SSE_CATCH_UP_PAGE_SIZE).toBe(500);
    expect(SSE_CLIENT_RETRY_MS).toBe(3_000);
  });

  // TP04 (R9, E1)
  test('TP04 a client resuming after event 2 of 4 receives only events 3 and 4 with their ids', async () => {
    const harness = createHarness({ lastEventId: '2-0' });
    await storeEvents(harness.stream, [1, 2, 3, 4]);

    await startAndWaitForLive(harness);

    expect(harness.response.writtenIds()).toEqual(['3-0', '4-0']);
    expect(harness.response.text()).toContain(`id: 3-0\ndata: ${JSON.stringify(event(3))}\n\n`);
    expect(harness.response.text()).toContain(`id: 4-0\ndata: ${JSON.stringify(event(4))}\n\n`);
  });

  test('TP04 a client whose last id is the newest event gets no replay, only new live events', async () => {
    const harness = createHarness({ lastEventId: '2-0' });
    await storeEvents(harness.stream, [1, 2]);

    await startAndWaitForLive(harness);
    await storeEvents(harness.stream, [3]);
    await waitUntil(() => harness.response.writtenIds().length > 0);

    expect(harness.response.writtenIds()).toEqual(['3-0']);
  });

  // TP05 (R9, E7)
  test('TP05 a malformed last event id replays the whole stream', async () => {
    const harness = createHarness({ lastEventId: 'abc' });
    await storeEvents(harness.stream, [1, 2, 3]);

    await startAndWaitForLive(harness);

    expect(harness.response.writtenIds()).toEqual(['1-0', '2-0', '3-0']);
  });

  test('TP05 no last event id replays the whole stream from the start', async () => {
    const harness = createHarness({ lastEventId: null });
    await storeEvents(harness.stream, [1, 2]);

    await startAndWaitForLive(harness);

    expect(harness.response.writtenIds()).toEqual(['1-0', '2-0']);
  });

  // TP06 (R10, E2)
  test('TP06 an event published while catch-up is reading is written exactly once', async () => {
    const stream = new ControllableJobEventStream();
    const harness = createHarness({ stream });
    await storeEvents(stream, [1, 2]);
    stream.doBeforeNextRead(() => storeEvents(stream, [3]));

    await startAndWaitForLive(harness);

    expect(harness.response.writtenIds()).toEqual(['1-0', '2-0', '3-0']);
  });

  // TP07 (R10, E3)
  test('TP07 buffered live messages are flushed in stream-id order, then live messages stream directly', async () => {
    const stream = new ControllableJobEventStream();
    const harness = createHarness({ stream });
    await storeEvents(stream, [1, 2]);
    stream.doBeforeNextRead(() => {
      stream.deliverLiveMessage(channel, { ...event(40), streamId: '40-0', streamKey });
      stream.deliverLiveMessage(channel, { ...event(30), streamId: '30-0', streamKey });
      stream.deliverLiveMessage(channel, {
        ...event(99),
        streamId: '99-0',
        streamKey: otherStreamKey,
      });
    });

    await startAndWaitForLive(harness);
    stream.deliverLiveMessage(channel, { ...event(50), streamId: '50-0', streamKey });
    stream.deliverLiveMessage(channel, { ...event(45), streamId: '45-0', streamKey });

    expect(harness.response.writtenIds()).toEqual(['1-0', '2-0', '30-0', '40-0', '50-0']);
  });

  // TP08 (R11, E5)
  test('TP08 an empty stream sends the legacy events once, without ids', async () => {
    const legacy = [
      { type: 'queued', step: 0 },
      { type: 'completed', step: 0 },
    ];
    const harness = createHarness({ eventsToSendWhenStreamIsEmpty: legacy });

    await startAndWaitForLive(harness);

    expect(harness.response.writtenIds()).toEqual([]);
    expect(harness.response.writtenData()).toEqual(legacy);
    expect(harness.response.text()).toContain(`data: ${JSON.stringify(legacy[0])}\n\n`);
  });

  test('TP08 a non-empty stream never sends the legacy events', async () => {
    const harness = createHarness({ eventsToSendWhenStreamIsEmpty: [{ type: 'queued', step: 0 }] });
    await storeEvents(harness.stream, [1]);

    await startAndWaitForLive(harness);

    expect(harness.response.writtenData()).toEqual([event(1)]);
  });

  test('TP08 an empty stream with no legacy events writes only the retry line', async () => {
    const harness = createHarness();

    await startAndWaitForLive(harness);

    expect(harness.response.text()).toBe('retry: 3000\n\n');
  });

  // TP09 (R12, E6)
  test('TP09 a client that disconnects during catch-up gets no further writes and no error', async () => {
    const stream = new ControllableJobEventStream();
    const harness = createHarness({ stream });
    await storeEvents(stream, [1, 2]);
    stream.doBeforeNextRead(() => harness.request.simulateClientClose());

    await expect(harness.start()).resolves.toBeUndefined();
    const writtenAtClose = harness.response.text();
    await storeEvents(stream, [3]);
    stream.deliverLiveMessage(channel, { ...event(9), streamId: '9-0', streamKey });
    harness.timers.fireRunningIntervals();
    await waitUntil(() => false, 20);

    expect(harness.response.writtenIds()).toEqual([]);
    expect(harness.response.text()).toBe(writtenAtClose);
  });

  test('a client that left before the stream started gets no listener, no ping timer and no writes', async () => {
    const harness = createHarness();
    (harness.request as unknown as { destroyed: boolean }).destroyed = true;

    await harness.start();
    await storeEvents(harness.stream, [1]);

    expect(harness.timers.intervals).toEqual([]);
    expect(harness.response.text()).toBe('');
    expect(harness.logs.some((entry) => entry.stage === 'backend.sse.closed_before_start')).toBe(
      true
    );
  });

  test('TP09 closing a live stream stops pings and live writes', async () => {
    const harness = createHarness();
    await startAndWaitForLive(harness);

    harness.request.simulateClientClose();
    const writtenAtClose = harness.response.text();
    await storeEvents(harness.stream, [1]);
    harness.timers.fireRunningIntervals();

    expect(harness.timers.intervals.every((interval) => interval.cleared)).toBe(true);
    expect(harness.response.text()).toBe(writtenAtClose);
    expect(harness.logs.some((entry) => entry.stage === 'backend.sse.close')).toBe(true);
  });

  // TP10 (R12)
  test('TP10 the helper writes SSE headers, retry first, and a ping comment every 25 seconds', async () => {
    const harness = createHarness();

    await startAndWaitForLive(harness);
    harness.timers.fireRunningIntervals();

    expect(harness.response.statusCode).toBe(200);
    expect(harness.response.getHeader('content-type')).toBe('text/event-stream');
    expect(harness.response.getHeader('cache-control')).toBe('no-cache, no-transform');
    expect(harness.response.getHeader('connection')).toBe('keep-alive');
    expect(harness.response.getHeader('x-accel-buffering')).toBe('no');
    expect(harness.response.headersFlushed).toBe(true);
    expect(harness.response.writes[0]).toBe('retry: 3000\n\n');
    expect(harness.timers.intervals.map((interval) => interval.milliseconds)).toEqual([25_000]);
    expect(harness.response.text()).toMatch(/\n: ping \d+\n\n$/);
  });

  // TP11 (R9, E8)
  test('TP11 a failing catch-up read writes one stream_error event and ends the response', async () => {
    const stream = new ControllableJobEventStream();
    stream.failReadsWith(new Error('ECONNREFUSED'));
    const harness = createHarness({ stream });

    await expect(harness.start()).resolves.toBeUndefined();
    await waitUntil(() => harness.response.ended);

    expect(harness.response.writtenData()).toEqual([
      {
        type: 'stream_error',
        message: 'Live updates are temporarily unavailable. Reconnecting…',
      },
    ]);
    expect(harness.response.ended).toBe(true);
    expect(harness.logs.some((entry) => entry.stage === 'backend.sse.catch_up.failed')).toBe(true);
  });

  // TP22 (R10) — edge-case-finder
  test('TP22 a resumed stream never resends the last id the client already has', async () => {
    const stream = new ControllableJobEventStream();
    const harness = createHarness({ stream, lastEventId: '4-0' });
    await storeEvents(stream, [1, 2, 3, 4]);
    stream.doBeforeNextRead(() => {
      stream.deliverLiveMessage(channel, { ...event(4), streamId: '4-0', streamKey });
    });

    await startAndWaitForLive(harness);
    stream.deliverLiveMessage(channel, { ...event(3), streamId: '3-0', streamKey });
    stream.deliverLiveMessage(channel, { ...event(4), streamId: '4-0', streamKey });

    expect(harness.response.writtenIds()).toEqual([]);
  });

  // TP24 (R12) — edge-case-finder
  test('TP24 a client that disconnects while the fan-out is still subscribing leaks no listener or timer', async () => {
    const stream = new ControllableJobEventStream();
    const harness = createHarness({ stream });
    const originalSubscribe = stream.subscribeToChannel.bind(stream);
    stream.subscribeToChannel = async (input) => {
      harness.request.simulateClientClose();
      return originalSubscribe(input);
    };

    await expect(harness.start()).resolves.toBeUndefined();
    const writtenAtClose = harness.response.text();
    await storeEvents(stream, [1]);
    harness.timers.fireRunningIntervals();
    await waitUntil(() => false, 20);

    expect(harness.timers.intervals.every((interval) => interval.cleared)).toBe(true);
    expect(harness.response.writtenIds()).toEqual([]);
    expect(harness.response.text()).toBe(writtenAtClose);
  });

  // TP25 (R9) — edge-case-finder
  test('TP25 a failing Redis subscribe after headers were sent writes one stream_error and ends', async () => {
    const stream = new ControllableJobEventStream();
    stream.subscribeToChannel = async () => {
      throw new Error('ECONNREFUSED');
    };
    const harness = createHarness({ stream });

    await expect(harness.start()).resolves.toBeUndefined();
    await waitUntil(() => harness.response.ended);

    expect(harness.response.writtenData()).toEqual([
      {
        type: 'stream_error',
        message: 'Live updates are temporarily unavailable. Reconnecting…',
      },
    ]);
    expect(harness.response.ended).toBe(true);
    expect(
      harness.logs.some((entry) => entry.stage === 'backend.sse.fanout.subscribe.failed')
    ).toBe(true);
  });

  // TP26 (R9) — edge-case-finder
  test('TP26 catch-up pages through more than one page, writing every stored id once and in order', async () => {
    const harness = createHarness();
    const steps = Array.from({ length: 1000 }, (_, index) => index + 1);
    await storeEvents(harness.stream, steps);

    await startAndWaitForLive(harness);
    await storeEvents(harness.stream, [1001]);
    await waitUntil(() => harness.response.writtenIds().length === 1001);

    expect(harness.response.writtenIds()).toEqual([...steps, 1001].map((step) => `${step}-0`));
  });

  // TP27 (R9, R10) — edge-case-finder
  test('TP27 a live event is written with the same data JSON as a stored one, without streamId or streamKey', async () => {
    const harness = createHarness();
    await storeEvents(harness.stream, [1]);

    await startAndWaitForLive(harness);
    await storeEvents(harness.stream, [2]);
    await waitUntil(() => harness.response.writtenIds().length === 2);

    expect(harness.response.writtenData()).toEqual([event(1), event(2)]);
    expect(harness.response.text()).not.toContain('streamKey');
    expect(harness.response.text()).not.toContain('"streamId"');
  });
});
