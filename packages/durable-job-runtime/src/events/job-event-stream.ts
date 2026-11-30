// Job events that survive a reconnect: each event is stored in a Redis Stream and then announced
// on pub/sub with its stream id.
//
// Workers write events (`createJobEventStreamWriter`). The backend's SSE code reads the stream
// to catch up (`readEventsAfter`) and listens on pub/sub for live events (`subscribeToChannel`);
// the stream ids on live messages let it skip events it already sent. Built by spec 01.

// Job events that survive a reconnect: each event is stored in a Redis Stream and then announced
// on pub/sub with its stream id.
//
// Workers write events (`createJobEventStreamWriter`). The backend's SSE code reads the stream
// to catch up (`readEventsAfter`) and listens on pub/sub for live events (`subscribeToChannel`);
// the stream ids on live messages let it skip events it already sent. Built by spec 01.
// Job events that survive a reconnect: each event is stored in a Redis Stream and then announced
// on pub/sub with its stream id.
//
// Workers write events (`createJobEventStreamWriter`). The backend's SSE code reads the stream
// to catch up (`readEventsAfter`) and listens on pub/sub for live events (`subscribeToChannel`);
// the stream ids on live messages let it skip events it already sent. Built by spec 01.
// Job events that survive a reconnect: each event is stored in a Redis Stream and then announced
// on pub/sub with its stream id.
//
// Workers write events (`createJobEventStreamWriter`). The backend's SSE code reads the stream
// to catch up (`readEventsAfter`) and listens on pub/sub for live events (`subscribeToChannel`);
// the stream ids on live messages let it skip events it already sent. Built by spec 01.
import { RedisClient } from 'bun';

import { EVENT_STREAM_MAX_LENGTH } from '@repo/utils/constants/jobs/durable-job-runtime';
import { parsePublishedStreamEventMeta } from '@repo/validation-schemas';

import { readStreamEntriesFromReply } from '../queue/redis-stream-entry-parsers';
import {
  REDIS_COMMAND_CONNECTION_TIMEOUT_MS,
  createRedisCommandClient,
} from '../redis/redis-command-client';
import { logPipelineRuntime, readErrorMessage } from '../runtime/pipeline-runtime-logger';

import type { RedisSubscriberClient } from '@repo/shared-types/durable-job-runtime/events/job-event-stream';
import type {
  JobEventStreamReader,
  JobEventStreamWriter,
  PublishedStreamEvent,
  RedisCommandClient,
  StoredStreamEvent,
  StreamEventParser,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/** Every event stream entry has exactly one field, holding the event as JSON. */
const EVENT_FIELD_NAME = 'event';
/** Older events are trimmed once a stream holds about this many. */

export function createJobEventStreamWriter(
  redisUrl: string,
  createCommandClient?: () => RedisCommandClient
): JobEventStreamWriter {
  const commandClient = createCommandClient?.() ?? createRedisCommandClient(redisUrl);

  async function appendEvent<TEvent extends { type: string }>(input: {
    streamKey: string;
    pubSubChannel: string;
    event: TEvent;
  }): Promise<string> {
    // Step 1: store the event at the end of the stream and get back its id.
    // A failure here is thrown: the callers' "publish safely" wrappers decide what to do.
    const streamId = String(
      await commandClient.send('XADD', [
        input.streamKey,
        'MAXLEN',
        '~',
        String(EVENT_STREAM_MAX_LENGTH),
        '*',
        EVENT_FIELD_NAME,
        JSON.stringify(input.event),
      ])
    );

    // Step 2: tell live listeners, including the id so they can skip duplicates.
    const message = { ...input.event, streamId, streamKey: input.streamKey };
    try {
      await commandClient.send('PUBLISH', [input.pubSubChannel, JSON.stringify(message)]);
    } catch (error) {
      // Safe to continue: the event is stored, listeners will see it on their next catch-up.
      logPipelineRuntime('warn', 'events.append.failed', {
        step: 'publish',
        streamKey: input.streamKey,
        streamId,
        errorMessage: readErrorMessage(error),
      });
    }
    return streamId;
  }

  async function expireStreamLater(input: {
    streamKey: string;
    afterSeconds: number;
  }): Promise<void> {
    // Delete the whole stream automatically after the given number of seconds.
    await commandClient.send('EXPIRE', [input.streamKey, String(input.afterSeconds)]);
  }

  return { appendEvent, expireStreamLater };
}

export function createJobEventStreamReader(
  redisUrl: string,
  createCommandClient?: () => RedisCommandClient,
  createSubscriberClient?: () => RedisSubscriberClient
): JobEventStreamReader {
  const commandClient = createCommandClient?.() ?? createRedisCommandClient(redisUrl);

  async function readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
    parseEvent: StreamEventParser<TEvent>;
  }): Promise<StoredStreamEvent<TEvent>[]> {
    // "(" means "strictly after". From the very start we ask for "-", the smallest id.
    const startId = input.afterStreamId === '0-0' ? '-' : `(${input.afterStreamId}`;

    // Read up to maxCount events after startId, oldest first.
    const reply = await commandClient.send('XRANGE', [
      input.streamKey,
      startId,
      '+',
      'COUNT',
      String(input.maxCount),
    ]);

    const events: StoredStreamEvent<TEvent>[] = [];
    for (const entry of readStreamEntriesFromReply([[input.streamKey, reply]])) {
      try {
        const event = input.parseEvent(JSON.parse(entry.fields[EVENT_FIELD_NAME] ?? ''));
        events.push({ streamId: entry.entryId, event });
      } catch (error) {
        // Safe to skip: one broken event (bad JSON or wrong shape) must not hide the ones after it.
        logPipelineRuntime('warn', 'events.read.invalid_event', {
          streamKey: input.streamKey,
          streamId: entry.entryId,
          errorMessage: readErrorMessage(error),
        });
      }
    }
    return events;
  }

  async function subscribeToChannel<TEvent>(input: {
    channel: string;
    parseEvent: StreamEventParser<TEvent>;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>> {
    const subscriber = createSubscriberClient?.() ?? createBunSubscriberClient(redisUrl);
    return subscribeOnDedicatedConnection(subscriber, input);
  }

  return { readEventsAfter, subscribeToChannel };
}

function createBunSubscriberClient(redisUrl: string): RedisSubscriberClient {
  // A connection in subscribe mode cannot send normal commands, so it gets its own.
  return new RedisClient(redisUrl, {
    connectionTimeout: REDIS_COMMAND_CONNECTION_TIMEOUT_MS,
  });
}

async function subscribeOnDedicatedConnection<TEvent>(
  subscriber: RedisSubscriberClient,
  input: {
    channel: string;
    parseEvent: StreamEventParser<TEvent>;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }
): Promise<() => Promise<void>> {
  // Step 1: the caller built a dedicated connection for this one subscription.
  const handleMessage = (rawMessage: string): void => {
    deliverPublishedMessage(input.channel, rawMessage, input.parseEvent, (message) =>
      input.onMessage(message)
    );
  };
  let isSubscribed = false;

  // Step 2: SUBSCRIBE is per-connection state. Bun's RedisClient silently reconnects a
  // dropped socket (e.g. Redis restarting on a redeploy) but does NOT replay the
  // subscription, so the channel goes permanently silent with no error thrown to the
  // original caller — the caller's subscribe promise resolved long ago. Re-issue SUBSCRIBE
  // on every reconnect so pub/sub survives a Redis restart.
  subscriber.onconnect = () => {
    if (!isSubscribed) return;
    logPipelineRuntime('info', 'events.subscribe.reconnected', { channel: input.channel });
    void resubscribeAfterReconnect(subscriber, input.channel, handleMessage);
  };
  subscriber.onclose = (error) => {
    logPipelineRuntime('warn', 'events.subscribe.closed', {
      channel: input.channel,
      errorMessage: error ? readErrorMessage(error) : null,
    });
  };

  // Step 3: start listening. A failed subscribe must not leave a reconnecting client behind.
  try {
    await subscriber.subscribe(input.channel, handleMessage);
  } catch (error) {
    subscriber.close();
    throw error;
  }
  isSubscribed = true;

  // Step 4: the caller stops listening with this function; the connection closes either way.
  return async () => {
    isSubscribed = false;
    try {
      await subscriber.unsubscribe(input.channel);
    } finally {
      subscriber.close();
    }
  };
}

async function resubscribeAfterReconnect(
  subscriber: RedisSubscriberClient,
  channel: string,
  handleMessage: (rawMessage: string) => void
): Promise<void> {
  try {
    // Bun keeps handleMessage in its listener list across the reconnect, so subscribing again
    // would add a second copy and deliver every event twice. Remove it first, then subscribe
    // again so SUBSCRIBE is sent on the new socket.
    try {
      await subscriber.unsubscribe(channel, handleMessage);
    } catch {
      // Safe to continue: the subscribe below is what matters.
    }
    await subscriber.subscribe(channel, handleMessage);
  } catch (error) {
    // Bun reconnects again later and this runs again then.
    logPipelineRuntime('error', 'events.subscribe.reconnect_failed', {
      channel,
      errorMessage: readErrorMessage(error),
    });
  }
}

/** JSON → `{ streamId, streamKey }` checked → event checked by the caller's parser. Throws when invalid. */
function readPublishedMessage<TEvent>(
  rawMessage: string,
  parseEvent: StreamEventParser<TEvent>
): PublishedStreamEvent<TEvent> {
  const raw: unknown = JSON.parse(rawMessage);
  const { streamId, streamKey } = parsePublishedStreamEventMeta(raw);
  const event = parseEvent(raw);
  return { ...event, streamId, streamKey };
}

function deliverPublishedMessage<TEvent>(
  channel: string,
  rawMessage: string,
  parseEvent: StreamEventParser<TEvent>,
  onMessage: (message: PublishedStreamEvent<TEvent>) => void
): void {
  let message: PublishedStreamEvent<TEvent>;
  try {
    message = readPublishedMessage(rawMessage, parseEvent);
  } catch (error) {
    // Safe to skip: somebody published text that is not one of our events.
    logPipelineRuntime('warn', 'events.subscribe.invalid_message', {
      channel,
      errorMessage: readErrorMessage(error),
    });
    return;
  }

  try {
    onMessage(message);
  } catch (error) {
    // Safe to continue: one failing listener call must not stop later messages.
    logPipelineRuntime('error', 'events.subscribe.listener_failed', {
      channel,
      errorMessage: readErrorMessage(error),
    });
  }
}
