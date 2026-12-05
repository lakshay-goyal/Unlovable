import { createJobEventStreamWriter } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import {
  CODEGEN_EVENTS_CHANNEL,
  EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS,
  PROJECT_EVENTS_CHANNEL,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/utils/constants';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/shared-types';
import type { JobEventStreamWriter } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/** Publishes worker events to their durable stream + live channel; a failure is logged, never thrown. */
export function createWorkerEventPublisher(writer: JobEventStreamWriter) {
  return {
    async publishProjectEventSafely(this: void, event: ProjectStreamEvent): Promise<void> {
      try {
        await writer.appendEvent({
          streamKey: buildProjectEventStreamKey(event.projectId),
          pubSubChannel: PROJECT_EVENTS_CHANNEL,
          event,
        });
      } catch (error) {
        logGenerationPipelineEvent('error', 'codegen.events.publish.failed', {
          eventType: event.type,
          projectId: event.projectId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },

    async publishLegacyCodegenEventSafely(
      this: void,
      event: CodeGenerationStreamEvent
    ): Promise<void> {
      const streamKey = buildCodegenEventStreamKey(event.codeGenerationId);
      try {
        await writer.appendEvent({ streamKey, pubSubChannel: CODEGEN_EVENTS_CHANNEL, event });
      } catch (error) {
        logGenerationPipelineEvent('error', 'codegen.events.publish.failed', {
          eventType: event.type,
          codeGenerationId: event.codeGenerationId,
          error: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      if (event.type !== 'completed' && event.type !== 'error') return;
      // A finished generation's stream only serves late reconnects: let Redis drop it a day later.
      try {
        await writer.expireStreamLater({
          streamKey,
          afterSeconds: EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS,
        });
      } catch (error) {
        logGenerationPipelineEvent('warn', 'codegen.events.expire.failed', {
          codeGenerationId: event.codeGenerationId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}

export const workerEventPublisher = createWorkerEventPublisher(
  createJobEventStreamWriter(serviceConfiguration.redisUrl)
);
