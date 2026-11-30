import type { CodeGenerationReadServiceContract as CodeGenerationReadService } from './code-generation-read.service';
import type { LegacyProjectBackfillServiceContract as LegacyProjectBackfillService } from './legacy-project-backfill.service';
import type { JobQueueProducer } from '../../../../durable-job-runtime/queue/job-queue-types';
import type { PreviewJobPayload } from '../../../../index';
import type { CodeGenerationsRepository } from '../repositories/code-generations.repository';
import type { GenerationStartRepository } from '../repositories/generation-start.repository';
import type { PlanRepository } from '../repositories/plans.repository';

export type PreviewRestoreDependencies = {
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
