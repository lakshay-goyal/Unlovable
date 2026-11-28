/**
 * Event publishing shared by the codegen reaper and the legacy list drain.
 *
 * Each publish is "safe": a failed write is logged and swallowed, because the row
 * has already moved to `failed` in the database. Stopping the pass would leave the
 * other moved rows without their events, and a later pass can never find them again.
 */

import {
  CODEGEN_EVENTS_CHANNEL,
  PROJECT_EVENTS_CHANNEL,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/config/constants';
import type { CodeGenerationStreamEvent } from '@repo/config/plans';
import type { JobEventStreamWriter, PipelineLogger } from '@repo/pipeline-runtime';
import type { ProjectStreamEvent } from '@repo/types';

import { CODEGEN_REAPER_WORKER_ID } from '../config';
import type { FailedCodeGenerationRow } from './stale-codegen-rows.repository';

type PublishDependencies = { eventWriter: JobEventStreamWriter; log: PipelineLogger };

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
  try {
    await dependencies.eventWriter.appendEvent({
      streamKey: buildCodegenEventStreamKey(row.codeGenerationId),
      pubSubChannel: CODEGEN_EVENTS_CHANNEL,
      event,
    });
  } catch (error) {
    dependencies.log('warn', 'codegen.orchestrator.event.publish_failed', {
      codeGenerationId: row.codeGenerationId,
      eventType: event.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
