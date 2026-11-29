import {
  CODEGEN_EVENTS_CHANNEL,
  PROJECT_EVENTS_CHANNEL,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/config/constants';
import { logPlanProcess } from '@repo/config/plans';
import { createJobEventStreamWriter } from '@repo/pipeline-runtime';

import { serviceConfiguration } from '../../config/service-config';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/types';
import type { JobEventStreamWriter } from '@repo/types/pipeline-runtime/job-queue-types';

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
        logPlanProcess('error', 'codegen.events.publish.failed', {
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
      try {
        await writer.appendEvent({
          streamKey: buildCodegenEventStreamKey(event.codeGenerationId),
          pubSubChannel: CODEGEN_EVENTS_CHANNEL,
          event,
        });
      } catch (error) {
        logPlanProcess('error', 'codegen.events.publish.failed', {
          eventType: event.type,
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
