import { buildPreviewEnsureJobId, PREVIEW_ENSURE_DEDUPLICATE_SECONDS } from '@repo/config';
import { logPlanProcess } from '@repo/config/plans';

import type { PreviewJobPayload } from '@repo/types';

import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../../errors/api-error';
import { previewJobQueue } from '../../../shared/queues/backend-job-queues';
import {
  codeGenerationsRepository,
  type CodeGenerationDetailRow,
  type CodeGenerationsRepository,
} from '../repositories/code-generations.repository';
import {
  generationStartRepository,
  type GenerationStartRepository,
} from '../repositories/generation-start.repository';
import { planRepository, type PlanRepository } from '../repositories/plans.repository';
import { isStoredArtifactReady } from './artifact-storage.service';
import {
  codeGenerationReadService,
  type CodeGenerationReadService,
} from './code-generation-read.service';
import {
  LegacyArtifactUnavailableError,
  legacyProjectBackfillService,
  type LegacyProjectBackfillService,
} from './legacy-project-backfill.service';
import type { JobQueueProducer } from '@repo/types/pipeline-runtime/job-queue-types';

type PreviewRestoreDependencies = {
  codeGenerationsRepository: CodeGenerationsRepository;
  planRepository: PlanRepository;
  generationStartRepository: GenerationStartRepository;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  legacyProjectBackfill: Pick<
    LegacyProjectBackfillService,
    'ensureProjectForCompletedCodeGeneration'
  >;
  codeGenerationRead: Pick<CodeGenerationReadService, 'getCodeGenerationForUser'>;
};

const ARTIFACT_UNAVAILABLE_MESSAGE = 'Stored project artifact is unavailable.';

/** Today's restore guards, with today's messages. */
function assertCodeGenerationIsReadyForRestore(record: CodeGenerationDetailRow): void {
  if (!isStoredArtifactReady(record)) {
    throw new BadRequestError('Stored project artifact is not ready yet.');
  }

  if (!record.jobId) {
    throw new BadRequestError('Code generation job metadata is unavailable.');
  }
}

/**
 * POST /api/code-generations/:id/restore-preview: one deduplicated preview.ensure for the project's
 * HEAD, so repeated clicks share one job and one sandbox.
 */
export class PreviewRestoreService {
  constructor(private readonly dependencies: PreviewRestoreDependencies) {}

  async restorePreviewForCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<unknown> {
    const record =
      await this.dependencies.codeGenerationsRepository.findCodeGenerationForUser(input);

    if (!record) {
      throw new NotFoundError('Code generation not found.');
    }

    assertCodeGenerationIsReadyForRestore(record);

    const { projectId, headRevisionId } = await this.ensureProjectHead(input.userId, record);

    let enqueueStatus: 'enqueued' | 'duplicate';
    try {
      const result = await this.dependencies.previewJobQueue.enqueueJob({
        jobId: buildPreviewEnsureJobId(projectId, headRevisionId),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload: {
          kind: 'preview.ensure',
          projectId,
          userId: input.userId,
          revisionId: headRevisionId,
          triggeredByTurnId: null,
          reason: 'legacy_restore',
        },
      });
      enqueueStatus = result.status;
    } catch (error) {
      logPlanProcess('error', 'backend.restore.preview.enqueue_failed', {
        userId: input.userId,
        codeGenerationId: record.id,
        projectId,
        error: error instanceof Error ? error.message : 'Redis queue unavailable.',
      });
      throw new ServiceUnavailableError(
        'Preview restore queue is unavailable. Start Redis and try again.'
      );
    }

    logPlanProcess(
      'info',
      enqueueStatus === 'duplicate'
        ? 'backend.restore.preview.duplicate'
        : 'backend.restore.preview.queued',
      { userId: input.userId, codeGenerationId: record.id, projectId, revisionId: headRevisionId }
    );

    return this.dependencies.codeGenerationRead.getCodeGenerationForUser(input);
  }

  /** The project and HEAD to preview: the linked project's, or a lazily backfilled one for an old row. */
  private async ensureProjectHead(
    userId: string,
    record: CodeGenerationDetailRow
  ): Promise<{ projectId: string; headRevisionId: string }> {
    if (record.projectId) {
      const project = await this.dependencies.generationStartRepository.findProjectHead(
        record.projectId
      );
      if (!project?.headRevisionId) {
        throw new ConflictError(ARTIFACT_UNAVAILABLE_MESSAGE);
      }
      return { projectId: project.id, headRevisionId: project.headRevisionId };
    }

    const [plan] = await this.dependencies.planRepository.getPlanById(userId, record.planId);
    if (!plan) {
      throw new ConflictError(ARTIFACT_UNAVAILABLE_MESSAGE);
    }

    try {
      return await this.dependencies.legacyProjectBackfill.ensureProjectForCompletedCodeGeneration({
        userId,
        record,
        plan,
      });
    } catch (error) {
      if (error instanceof LegacyArtifactUnavailableError) {
        logPlanProcess('error', 'backend.restore.preview.backfill_failed', {
          userId,
          codeGenerationId: record.id,
        });
        throw new ConflictError(ARTIFACT_UNAVAILABLE_MESSAGE);
      }
      throw error;
    }
  }
}

export const previewRestoreService = new PreviewRestoreService({
  codeGenerationsRepository,
  planRepository,
  generationStartRepository,
  previewJobQueue,
  legacyProjectBackfill: legacyProjectBackfillService,
  codeGenerationRead: codeGenerationReadService,
});
