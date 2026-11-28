import { describe, expect, test } from 'bun:test';

import { InMemoryJobEventStream } from '@repo/pipeline-runtime/testing';

type SampleEvent = { type: 'sample'; value: number };

async function appendSamples(stream: InMemoryJobEventStream, streamKey: string, count: number) {
  const ids: string[] = [];
  for (let value = 1; value <= count; value += 1) {
    ids.push(
      await stream.appendEvent<SampleEvent>({
        streamKey,
        pubSubChannel: 'sample:events',
        event: { type: 'sample', value },
      })
    );
  }
  return ids;
}

describe('InMemoryJobEventStream', () => {
  // TP13 (R7)
  test('TP13 returns only the events after a given id, in order', async () => {
    const stream = new InMemoryJobEventStream();
    const ids = await appendSamples(stream, 'stream:events:project:p-1', 3);

    expect(ids).toEqual(['1-0', '2-0', '3-0']);
    const events = await stream.readEventsAfter<SampleEvent>({
      streamKey: 'stream:events:project:p-1',
      afterStreamId: '1-0',
      maxCount: 10,
    });
    expect(events).toEqual([
      { streamId: '2-0', event: { type: 'sample', value: 2 } },
      { streamId: '3-0', event: { type: 'sample', value: 3 } },
    ]);
    expect(stream.eventsForStream('stream:events:project:p-1')).toHaveLength(3);
  });

  test('TP13 subscribers receive published messages carrying streamId and streamKey', async () => {
    const stream = new InMemoryJobEventStream();
    const received: unknown[] = [];
    const unsubscribe = await stream.subscribeToChannel<SampleEvent>({
      channel: 'sample:events',
      onMessage: (message) => received.push(message),
    });

    await appendSamples(stream, 'stream:events:project:p-1', 1);
    await unsubscribe();
    await appendSamples(stream, 'stream:events:project:p-1', 1);

    expect(received).toEqual([
      { type: 'sample', value: 1, streamId: '1-0', streamKey: 'stream:events:project:p-1' },
    ]);
    expect(stream.publishedMessages).toHaveLength(2);
  });

  test('TP13 failNextAppendWith makes exactly one append reject and records expiry requests', async () => {
    const stream = new InMemoryJobEventStream();
    stream.failNextAppendWith(new Error('redis down'));

    await expect(appendSamples(stream, 's', 1)).rejects.toThrow('redis down');
    await expect(appendSamples(stream, 's', 1)).resolves.toHaveLength(1);

    await stream.expireStreamLater({ streamKey: 's', afterSeconds: 60 });
    expect(stream.expiredStreams.get('s')).toBe(60);
  });

  // TP45 (R7) — edge cases from edge-case-finder
  test('TP45 stream ids compare by number, "0-0" returns everything and maxCount caps the result', async () => {
    const stream = new InMemoryJobEventStream();
    await appendSamples(stream, 's', 11);

    const afterNine = await stream.readEventsAfter<SampleEvent>({
      streamKey: 's',
      afterStreamId: '9-0',
      maxCount: 10,
    });
    expect(afterNine.map((entry) => entry.streamId)).toEqual(['10-0', '11-0']);

    const fromStart = await stream.readEventsAfter<SampleEvent>({
      streamKey: 's',
      afterStreamId: '0-0',
      maxCount: 4,
    });
    expect(fromStart.map((entry) => entry.event.value)).toEqual([1, 2, 3, 4]);
  });
});
