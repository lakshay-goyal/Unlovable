import { createJobEventStreamWriter } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { env } from '@repo/utils/config/backend';
import {
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
  CODEGEN_EVENTS_CHANNEL,
  PROJECT_EVENTS_CHANNEL,
} from '@repo/utils/constants';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/shared-types';
import type { JobEventStreamWriter } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Appends events to their Redis stream and channel; a failure is logged, never thrown. */
export function createBackendEventPublisher(writer: JobEventStreamWriter) {
  return {
    async publishProjectEventSafely(event: ProjectStreamEvent): Promise<void> {
      try {
        await writer.appendEvent({
          streamKey: buildProjectEventStreamKey(event.projectId),
          pubSubChannel: PROJECT_EVENTS_CHANNEL,
          event,
        });
      } catch (error) {
        logGenerationPipelineEvent('error', 'backend.events.publish.failed', {
          eventType: event.type,
          projectId: event.projectId,
          error: errorMessageOf(error),
        });
      }
    },

    async publishLegacyCodegenEventSafely(event: CodeGenerationStreamEvent): Promise<void> {
      try {
        await writer.appendEvent({
          streamKey: buildCodegenEventStreamKey(event.codeGenerationId),
          pubSubChannel: CODEGEN_EVENTS_CHANNEL,
          event,
        });
      } catch (error) {
        logGenerationPipelineEvent('error', 'backend.events.publish.failed', {
          eventType: event.type,
          codeGenerationId: event.codeGenerationId,
          error: errorMessageOf(error),
        });
      }
    },
  };
}

export const backendEventPublisher = createBackendEventPublisher(
  createJobEventStreamWriter(env.redisUrl)
);
