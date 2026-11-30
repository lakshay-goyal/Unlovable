import { RedisChannelFanout } from 'backend/src/shared/sse/redis-channel-fanout.ts';
import { describe, expect, test } from 'bun:test';

import { parseProjectStreamEvent, parseStreamEventBase } from '@repo/validation-schemas';

import { InMemoryJobEventStream } from '../../../durable-job-runtime/testing';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { PublishedStreamEvent } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const channel = 'project:events';
const silentLog: PipelineLogger = () => {};
const parseEvent = parseStreamEventBase;

/** Counts how many Redis subscriptions the fan-out really opens. */
class CountingJobEventStream extends InMemoryJobEventStream {
  subscribeCount = 0;

  override async subscribeToChannel<TEvent>(input: {
    channel: string;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>> {
    this.subscribeCount += 1;
    return super.subscribeToChannel(input);
  }
}

function turnQueued(projectId: string) {
  return { type: 'turn_queued', projectId };
}

describe('redis channel fan-out', () => {
  // TP02 (R13, E14)
  test('TP02 listeners on one channel get only their stream key and Redis is subscribed once', async () => {
    const stream = new CountingJobEventStream();
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const projectA: string[] = [];
    const projectASecondTab: string[] = [];
    const projectB: string[] = [];

    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => projectA.push(message.streamId),
    });
    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => projectASecondTab.push(message.streamId),
    });
    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:b',
      parseEvent,
      listener: (message) => projectB.push(message.streamId),
    });

    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });
    await stream.appendEvent({
      streamKey: 'stream:events:project:b',
      pubSubChannel: channel,
      event: turnQueued('b'),
    });

    expect(projectA).toEqual(['1-0']);
    expect(projectASecondTab).toEqual(['1-0']);
    expect(projectB).toEqual(['2-0']);
    expect(stream.subscribeCount).toBe(1);
  });

  // TP03 (R13)
  test('TP03 a listener that throws does not stop the next listener', async () => {
    const stream = new InMemoryJobEventStream();
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const received: string[] = [];

    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: () => {
        throw new Error('listener exploded');
      },
    });
    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => received.push(message.type),
    });

    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });

    expect(received).toEqual(['turn_queued']);
  });

  test('TP03 a removed listener receives nothing more', async () => {
    const stream = new InMemoryJobEventStream();
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const received: string[] = [];

    const removeListener = await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => received.push(message.streamId),
    });
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });
    removeListener();
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });

    expect(received).toEqual(['1-0']);
  });

  // TP23 (R13) — edge-case-finder
  test('TP23 removing a listener twice never removes another tab that reused the stream key', async () => {
    const stream = new InMemoryJobEventStream();
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const secondTab: string[] = [];

    const removeFirstTab = await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: () => {},
    });
    removeFirstTab();
    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => secondTab.push(message.streamId),
    });
    removeFirstTab();
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });

    expect(secondTab).toEqual(['1-0']);
  });

  // TP25 (R13) — edge-case-finder
  test('TP25 a failed Redis subscribe is retried by the next addListener', async () => {
    const stream = new CountingJobEventStream();
    const realSubscribe = stream.subscribeToChannel.bind(stream);
    let failNextSubscribe = true;
    stream.subscribeToChannel = async (input) => {
      if (failNextSubscribe) {
        failNextSubscribe = false;
        throw new Error('ECONNREFUSED');
      }
      return realSubscribe(input);
    };
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const received: string[] = [];

    await expect(
      fanout.addListener({
        channel,
        streamKey: 'stream:events:project:a',
        parseEvent,
        listener: () => {},
      })
    ).rejects.toThrow('ECONNREFUSED');
    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent,
      listener: (message) => received.push(message.streamId),
    });
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });

    expect(received).toEqual(['1-0']);
  });

  test('a live message that fails the parser is skipped and the next valid one is delivered', async () => {
    const stream = new InMemoryJobEventStream();
    const fanout = new RedisChannelFanout({ reader: stream, log: silentLog });
    const received: string[] = [];

    await fanout.addListener({
      channel,
      streamKey: 'stream:events:project:a',
      parseEvent: parseProjectStreamEvent,
      listener: (message) => received.push(`${message.type}@${message.streamId}`),
    });
    // Missing turnId/kind/createdAt: not a ProjectStreamEvent.
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: turnQueued('a'),
    });
    await stream.appendEvent({
      streamKey: 'stream:events:project:a',
      pubSubChannel: channel,
      event: {
        type: 'turn_queued',
        projectId: 'a',
        turnId: 'turn-1',
        kind: 'edit',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });

    expect(received).toEqual(['turn_queued@2-0']);
  });
});
