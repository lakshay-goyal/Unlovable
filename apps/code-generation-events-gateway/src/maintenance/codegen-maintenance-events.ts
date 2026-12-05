/**
 * Event publishing shared by the codegen reaper and the legacy list drain.
 *
 * Each publish is "safe": a failed write is logged and swallowed, because the row
 * has already moved to `failed` in the database. Stopping the pass would leave the
 * other moved rows without their events, and a later pass can never find them again.
 */

/**
 * Event publishing shared by the codegen reaper and the legacy list drain.
 *
 * Each publish is "safe": a failed write is logged and swallowed, because the row
 * has already moved to `failed` in the database. Stopping the pass would leave the
 * other moved rows without their events, and a later pass can never find them again.
 */
/**
 * Event publishing shared by the codegen reaper and the legacy list drain.
 *
 * Each publish is "safe": a failed write is logged and swallowed, because the row
 * has already moved to `failed` in the database. Stopping the pass would leave the
 * other moved rows without their events, and a later pass can never find them again.
 */
/**
 * Event publishing shared by the codegen reaper and the legacy list drain.
 *
 * Each publish is "safe": a failed write is logged and swallowed, because the row
 * has already moved to `failed` in the database. Stopping the pass would leave the
 * other moved rows without their events, and a later pass can never find them again.
 */
import {
  CODEGEN_EVENTS_CHANNEL,
  EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS,
  PROJECT_EVENTS_CHANNEL,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/utils/constants';

import { CODEGEN_REAPER_WORKER_ID } from '../generation-events-gateway-config';

import type { CodeGenerationStreamEvent } from '@repo/service-integrations/plans';
import type { ProjectStreamEvent } from '@repo/shared-types';
import type { PublishDependencies } from '@repo/shared-types/code-generation-events-gateway/maintenance/codegen-maintenance-events';
import type { FailedCodeGenerationRow } from '@repo/shared-types/code-generation-events-gateway/maintenance/stale-codegen-rows.repository';

/** Appends a project event (turn_failed, preview_failed); logs instead of throwing. */
export async function publishProjectEventSafely(
  dependencies: PublishDependencies,
  event: ProjectStreamEvent
): Promise<void> {
  try {
    await dependencies.eventWriter.appendEvent({
      streamKey: buildProjectEventStreamKey(event.projectId),
      pubSubChannel: PROJECT_EVENTS_CHANNEL,
      event,
    });
  } catch (error) {
    dependencies.log('warn', 'codegen.orchestrator.event.publish_failed', {
      projectId: event.projectId,
      eventType: event.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Appends the legacy `error` event for a code_generation row that moved to failed. */
export async function publishLegacyCodegenErrorSafely(
  dependencies: PublishDependencies,
  input: { row: FailedCodeGenerationRow; message: string; createdAt: string }
): Promise<void> {
  const { row } = input;
  const event: CodeGenerationStreamEvent = {
    type: 'error',
    jobId: row.jobId ?? '',
    codeGenerationId: row.codeGenerationId,
    planId: row.planId,
    workerId: CODEGEN_REAPER_WORKER_ID,
    message: input.message,
    createdAt: input.createdAt,
  };
  const streamKey = buildCodegenEventStreamKey(row.codeGenerationId);
  try {
    await dependencies.eventWriter.appendEvent({
      streamKey,
      pubSubChannel: CODEGEN_EVENTS_CHANNEL,
      event,
    });
    // The generation is finished: its stream only serves late reconnects for a day.
    await dependencies.eventWriter.expireStreamLater({
      streamKey,
      afterSeconds: EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS,
    });
  } catch (error) {
    dependencies.log('warn', 'codegen.orchestrator.event.publish_failed', {
      codeGenerationId: row.codeGenerationId,
      eventType: event.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
