import { buildCodegenEventStreamKey, CODEGEN_EVENTS_CHANNEL } from '@repo/config';
import type { CodeGenerationStreamEvent } from '@repo/types';
import { parseCodeGenerationStreamEvent } from '@repo/validation';
import type { Request, Response } from 'express';

import { NotFoundError } from '../../../errors/api-error';
import { streamResumableEventsToResponse } from '../../../shared/sse/resumable-sse-stream';
import {
  codeGenerationsRepository,
  type CodeGenerationDetailRow,
  type CodeGenerationsRepository,
} from '../repositories/code-generations.repository';
import type { ResumableSseStreamOptions } from '@repo/types/backend/shared/sse/resumable-sse-stream';

type CodegenEventsSseDependencies = {
  codeGenerationsRepository: CodeGenerationsRepository;
  streamResumableEventsToResponse(
    options: ResumableSseStreamOptions<CodeGenerationStreamEvent>
  ): Promise<void>;
};

/** A Redis stream entry id such as 1764324000000-3. */
const STREAM_ENTRY_ID_PATTERN = /^\d+-\d+$/;

/**
 * The terminal event for a row whose stream is empty (generations from before streams existed),
 * built as the old SSE route built it so those clients still close cleanly.
 */
function buildTerminalEventsForLegacyRow(
  record: CodeGenerationDetailRow
): CodeGenerationStreamEvent[] {
  const ids = {
    jobId: record.jobId ?? '',
    codeGenerationId: record.id,
    planId: record.planId,
    workerId: record.workerId ?? '',
    createdAt: new Date().toISOString(),
  };

  if (record.status === 'completed') {
    return [
      {
        type: 'completed',
        ...ids,
        filesCount: Array.isArray(record.files) ? record.files.length : 0,
        actionsCount: Array.isArray(record.actions) ? record.actions.length : 0,
      },
    ];
  }

  if (record.status === 'failed') {
    return [{ type: 'error', ...ids, message: record.errorMessage ?? 'Code generation failed.' }];
  }

  return [];
}

/** The Last-Event-ID header, else ?lastEventId=; anything that is not a stream entry id is ignored. */
function readLastEventId(request: Request): string | null {
  const fromHeader = request.get('Last-Event-ID');
  const fromQuery = request.query.lastEventId;
  const candidate = fromHeader ?? (typeof fromQuery === 'string' ? fromQuery : undefined);

  return candidate && STREAM_ENTRY_ID_PATTERN.test(candidate) ? candidate : null;
}

/** GET /api/code-generations/:id/events: resumable SSE over the generation's legacy event stream. */
export class CodegenEventsSseService {
  constructor(private readonly dependencies: CodegenEventsSseDependencies) {}

  async streamCodeGenerationEvents(input: {
    request: Request;
    response: Response;
    userId: string;
    codeGenerationId: string;
  }): Promise<void> {
    const record = await this.dependencies.codeGenerationsRepository.findCodeGenerationForUser({
      userId: input.userId,
      codeGenerationId: input.codeGenerationId,
    });

    if (!record) {
      throw new NotFoundError('Code generation not found.');
    }

    await this.dependencies.streamResumableEventsToResponse({
      request: input.request,
      response: input.response,
      streamKey: buildCodegenEventStreamKey(record.id),
      pubSubChannel: CODEGEN_EVENTS_CHANNEL,
      lastEventId: readLastEventId(input.request),
      eventsToSendWhenStreamIsEmpty: buildTerminalEventsForLegacyRow(record),
      parseEvent: parseCodeGenerationStreamEvent,
      logContext: { userId: input.userId, codeGenerationId: record.id },
    });
  }
}

export const codegenEventsSseService = new CodegenEventsSseService({
  codeGenerationsRepository,
  streamResumableEventsToResponse,
});
