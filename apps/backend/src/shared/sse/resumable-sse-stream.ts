import { createJobEventStreamReader } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { env } from '@repo/utils/config/backend';
import {
  SSE_PING_INTERVAL_MS,
  SSE_CATCH_UP_PAGE_SIZE,
  SSE_CLIENT_RETRY_MS,
} from '@repo/utils/constants/services/backend';

import { redisChannelFanout } from './redis-channel-fanout';
import { isStreamIdGreaterThan, isValidStreamId, STREAM_START_ID } from './stream-id-comparison';

import type {
  LiveMessage,
  ResumableSseStreamOptions,
  StreamerDependencies,
  StreamState,
} from '@repo/shared-types/backend/shared/sse/resumable-sse-stream';

// Subscribe first, catch up from the Redis stream, then go live (spec 10 of feature
// 001-architecture-revamp). Closes the gap between "read history" and "subscribe".

export { SSE_PING_INTERVAL_MS } from '@repo/utils/constants/services/backend';
export { SSE_CATCH_UP_PAGE_SIZE } from '@repo/utils/constants/services/backend';
export { SSE_CLIENT_RETRY_MS } from '@repo/utils/constants/services/backend';

const STREAM_ERROR_EVENT = {
  type: 'stream_error',
  message: 'Live updates are temporarily unavailable. Reconnecting…',
};

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The pub/sub message without the `streamId`/`streamKey` the publisher added. */
function eventOnlyFromLiveMessage(message: LiveMessage): { type: string } {
  const { streamId: _streamId, streamKey: _streamKey, ...event } = message;
  return event;
}

/** Builds a streamer with injected Redis reader, fan-out, logger and timers. */
export function createResumableSseStreamer(dependencies: StreamerDependencies) {
  const { reader, fanout, log } = dependencies;
  const setIntervalFunction = dependencies.setIntervalFunction ?? setInterval;
  const clearIntervalFunction = dependencies.clearIntervalFunction ?? clearInterval;

  return async function streamResumableEvents<TEvent extends { type: string }>(
    options: ResumableSseStreamOptions<TEvent>
  ): Promise<void> {
    const { request, response, streamKey, pubSubChannel, logContext } = options;
    const startStreamId =
      options.lastEventId !== null && isValidStreamId(options.lastEventId)
        ? options.lastEventId
        : STREAM_START_ID;
    const streamState: StreamState = {
      mode: 'buffering',
      buffer: [],
      lastSentStreamId: startStreamId,
      sentCount: 0,
      removeListener: null,
      pingTimer: null,
    };

    /** A function, not an inline check, so TypeScript re-reads the mode after every await. */
    function isStreamClosed(): boolean {
      return streamState.mode === 'closed';
    }

    function writeToResponseSafely(text: string): void {
      if (isStreamClosed()) {
        return;
      }

      try {
        response.write(text);
      } catch (error) {
        log('error', 'backend.sse.write.failed', {
          ...logContext,
          streamKey,
          error: errorMessageOf(error),
        });
      }
    }

    function writeEventWithId(streamId: string, event: unknown): void {
      writeToResponseSafely(`id: ${streamId}\ndata: ${JSON.stringify(event)}\n\n`);
      streamState.lastSentStreamId = streamId;
      streamState.sentCount += 1;
    }

    function writeLiveMessageIfNew(message: LiveMessage): void {
      if (!isStreamIdGreaterThan(message.streamId, streamState.lastSentStreamId)) {
        return;
      }
      writeEventWithId(message.streamId, eventOnlyFromLiveMessage(message));
    }

    function stopStreaming(): void {
      streamState.mode = 'closed';
      streamState.removeListener?.();
      streamState.removeListener = null;
      if (streamState.pingTimer !== null) {
        clearIntervalFunction(streamState.pingTimer);
        streamState.pingTimer = null;
      }
    }

    function handleClientClose(): void {
      if (isStreamClosed()) {
        return;
      }
      stopStreaming();
      log('info', 'backend.sse.close', {
        ...logContext,
        streamKey,
        sentCount: streamState.sentCount,
      });
    }

    /** Redis is unreachable: tell the client once and end so EventSource reconnects. */
    function endWithStreamError(): void {
      writeToResponseSafely(`data: ${JSON.stringify(STREAM_ERROR_EVENT)}\n\n`);
      stopStreaming();
      try {
        response.end();
      } catch (error) {
        log('error', 'backend.sse.write.failed', {
          ...logContext,
          streamKey,
          error: errorMessageOf(error),
        });
      }
    }

    function writeSseHeaders(): void {
      response.status(200);
      response.setHeader('Content-Type', 'text/event-stream');
      response.setHeader('Cache-Control', 'no-cache, no-transform');
      response.setHeader('Connection', 'keep-alive');
      response.setHeader('X-Accel-Buffering', 'no');
      response.flushHeaders();
      writeToResponseSafely(`retry: ${SSE_CLIENT_RETRY_MS}\n\n`);
    }

    // Step 1: listen before reading history, so nothing published meanwhile is lost.
    async function startBufferingLiveMessages(): Promise<void> {
      const removeListener = await fanout.addListener({
        channel: pubSubChannel,
        streamKey,
        parseEvent: options.parseEvent,
        listener: (message) => {
          if (streamState.mode === 'buffering') {
            streamState.buffer.push(message);
          } else if (streamState.mode === 'live') {
            writeLiveMessageIfNew(message);
          }
        },
      });

      if (isStreamClosed()) {
        // The client left while we were subscribing.
        removeListener();
        return;
      }
      streamState.removeListener = removeListener;
    }

    // Step 2: page through the stored events after the client's last id.
    async function sendStoredEventsAfterLastEventId(): Promise<void> {
      let cursor = startStreamId;
      for (;;) {
        const page = await reader.readEventsAfter<TEvent>({
          streamKey,
          afterStreamId: cursor,
          maxCount: SSE_CATCH_UP_PAGE_SIZE,
          // The reader logs and skips a stored event that fails this parser.
          parseEvent: options.parseEvent,
        });
        if (isStreamClosed()) {
          return;
        }

        for (const storedEvent of page) {
          writeEventWithId(storedEvent.streamId, storedEvent.event);
          cursor = storedEvent.streamId;
        }

        if (page.length < SSE_CATCH_UP_PAGE_SIZE) {
          return;
        }
      }
    }

    // Step 3: a stream with nothing in it falls back to the caller's legacy events, without ids.
    function sendLegacyEventsWhenStreamIsEmpty(): void {
      if (streamState.sentCount > 0) {
        return;
      }
      for (const legacyEvent of options.eventsToSendWhenStreamIsEmpty) {
        writeToResponseSafely(`data: ${JSON.stringify(legacyEvent)}\n\n`);
      }
    }

    // Step 4: write what arrived during catch-up, in stream order, skipping what was already sent.
    function flushBufferedLiveMessagesInOrder(): void {
      const buffered = [...streamState.buffer].sort((left, right) => {
        if (isStreamIdGreaterThan(left.streamId, right.streamId)) return 1;
        if (isStreamIdGreaterThan(right.streamId, left.streamId)) return -1;
        return 0;
      });
      streamState.buffer = [];
      for (const message of buffered) {
        writeLiveMessageIfNew(message);
      }
      streamState.mode = 'live';
    }

    // Step 5: a comment every 25 s keeps proxies from closing an idle connection.
    function startPinging(): void {
      streamState.pingTimer = setIntervalFunction(() => {
        writeToResponseSafely(`: ping ${Date.now()}\n\n`);
      }, SSE_PING_INTERVAL_MS);
    }

    // The caller awaited (auth, ownership) before calling us: a client that already left will
    // never emit 'close' again, so starting now would leak the fan-out listener and ping timer.
    if (request.destroyed || response.writableEnded || response.destroyed) {
      streamState.mode = 'closed';
      log('info', 'backend.sse.closed_before_start', { ...logContext, streamKey });
      return;
    }
    request.on('close', handleClientClose);
    writeSseHeaders();
    log('info', 'backend.sse.open', {
      ...logContext,
      streamKey,
      lastEventId: options.lastEventId,
    });

    try {
      await startBufferingLiveMessages();
    } catch {
      // The fan-out already logged backend.sse.fanout.subscribe.failed.
      endWithStreamError();
      return;
    }
    if (isStreamClosed()) {
      return;
    }

    try {
      await sendStoredEventsAfterLastEventId();
    } catch (error) {
      log('error', 'backend.sse.catch_up.failed', {
        ...logContext,
        streamKey,
        error: errorMessageOf(error),
      });
      endWithStreamError();
      return;
    }
    if (isStreamClosed()) {
      return;
    }

    sendLegacyEventsWhenStreamIsEmpty();
    flushBufferedLiveMessagesInOrder();
    log('info', 'backend.sse.catch_up.completed', {
      ...logContext,
      streamKey,
      sentCount: streamState.sentCount,
    });
    startPinging();
  };
}

const productionStreamer = createResumableSseStreamer({
  reader: createJobEventStreamReader(env.redisUrl),
  fanout: redisChannelFanout,
  log: logGenerationPipelineEvent,
});

/** Production instance: shared fan-out, Redis stream reader, plan-process logger. */
export async function streamResumableEventsToResponse<TEvent extends { type: string }>(
  options: ResumableSseStreamOptions<TEvent>
): Promise<void> {
  return productionStreamer(options);
}
