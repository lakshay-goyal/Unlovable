import { randomUUID } from 'node:crypto';

import { createCodeGenerationStreamToken, logPlanProcess } from '@repo/config/plans';
import type { JobQueueProducer } from '@repo/pipeline-runtime';
import type {
  CodegenJobPayload,
  GeneratedPlan,
  PlanMode,
  QueryMeaning,
  TechStack,
} from '@repo/types';

import { BadRequestError, NotFoundError, ServiceUnavailableError } from '../../../errors/api-error';
import {
  backendEventPublisher,
  type createBackendEventPublisher,
} from '../../../shared/events/backend-event-publisher';
import { codegenJobQueue } from '../../../shared/queues/backend-job-queues';
import { assertUserCanStartAnotherGeneration } from '../../limits/services/user-generation-quota.service';
import {
  codeGenerationsRepository,
  type CodeGenerationDetailRow,
  type CodeGenerationsRepository,
} from '../repositories/code-generations.repository';
import {
  generationStartRepository,
  type GenerationStartRepository,
} from '../repositories/generation-start.repository';
import {
  planRepository,
  type PlanRepository,
  type PlanRow,
} from '../repositories/plans.repository';
import type { CreatePlanInput } from '../validators/plans.schema';
import { codeGenerationResponseService } from './code-generation-response.service';
import { planStreamUrlService } from './stream-url.service';

type BackendEventPublisher = ReturnType<typeof createBackendEventPublisher>;

type GenerationStartDependencies = {
  planRepository: PlanRepository;
  codeGenerationsRepository: CodeGenerationsRepository;
  generationStartRepository: GenerationStartRepository;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  eventPublisher: BackendEventPublisher;
  assertUserCanStartAnotherGeneration(userId: string): Promise<void>;
  createId(): string;
};

export type GenerationStartResult<TStatusCode extends 200 | 202> = {
  statusCode: TStatusCode;
  message: string;
  data: unknown;
};

/** The plan fields a generation is started from. */
type PlanForGeneration = {
  id: string;
  userId: string;
  prompt: string;
  techStack: string;
  mode: string;
};

/** Statuses that mean the plan already has a generation worth returning instead of a new one. */
const EXISTING_GENERATION_STATUSES = ['queued', 'assigned', 'running', 'completed'];

function hasGeneratedPlan(value: unknown): value is GeneratedPlan {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { title?: unknown }).title === 'string' &&
    typeof (value as { summary?: unknown }).summary === 'string' &&
    Array.isArray((value as { sections?: unknown }).sections)
  );
}

/** Today's approval guards, in today's order and with today's messages. */
function assertPlanIsReadyForApproval(
  plan: PlanRow
): asserts plan is PlanRow & { generatedPlan: GeneratedPlan } {
  if (plan.status !== 'completed') {
    throw new BadRequestError('Plan must be completed before approval.');
  }

  if (!hasGeneratedPlan(plan.generatedPlan)) {
    throw new BadRequestError('Plan does not have generated content.');
  }

  if (plan.queryValidation && !(plan.queryValidation as { isValid?: boolean }).isValid) {
    throw new BadRequestError('Invalid plans cannot be approved.');
  }
}

function errorMessageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export class GenerationStartService {
  constructor(private readonly dependencies: GenerationStartDependencies) {}

  async startGenerationForApprovedPlan(input: {
    userId: string;
    planId: string;
  }): Promise<GenerationStartResult<200 | 202>> {
    const [plan] = await this.dependencies.planRepository.getPlanById(input.userId, input.planId);

    if (!plan) {
      throw new NotFoundError('Plan not found.');
    }

    assertPlanIsReadyForApproval(plan);

    const existing =
      await this.dependencies.codeGenerationsRepository.findLatestCodeGenerationForPlan({
        userId: input.userId,
        planId: plan.id,
      });

    if (existing && EXISTING_GENERATION_STATUSES.includes(existing.status)) {
      logPlanProcess('info', 'backend.generation.start.already_exists', {
        userId: input.userId,
        planId: plan.id,
        codeGenerationId: existing.id,
      });
      return {
        statusCode: 200,
        message: 'Code generation already exists.',
        data: this.buildResponseData(existing, plan),
      };
    }

    // Refuse before anything is written when the user is over the generation quota.
    await this.dependencies.assertUserCanStartAnotherGeneration(input.userId);

    const codeGeneration = await this.createAndEnqueueGeneration({
      plan,
      projectName: plan.generatedPlan.title,
      generatedPlan: plan.generatedPlan,
      queryMeaning: plan.queryMeaning as QueryMeaning | null,
    });

    return {
      statusCode: 202,
      message: 'Code generation queued.',
      data: this.buildResponseData(codeGeneration, plan),
    };
  }

  /**
   * Build mode skips plan generation: a parent plan is saved only so the generation has a plan id,
   * and the create job carries a stub plan made from the prompt.
   */
  async startGenerationForBuildMode(input: {
    userId: string;
    payload: CreatePlanInput;
  }): Promise<GenerationStartResult<202>> {
    // Refuse before the parent plan is saved, so an over-quota retry leaves no orphan plan row.
    await this.dependencies.assertUserCanStartAnotherGeneration(input.userId);

    const [plan] = await this.dependencies.planRepository.createPlan(input.userId, input.payload, {
      planId: randomUUID(),
    });
    const title = input.payload.prompt.slice(0, 80) || 'Build request';
    const stubPlan: GeneratedPlan = {
      title,
      summary: 'Build mode: code generated directly from the prompt without a plan.',
      sections: [],
    };

    const codeGeneration = await this.createAndEnqueueGeneration({
      plan: plan!,
      projectName: title,
      generatedPlan: stubPlan,
      queryMeaning: null,
    });

    return {
      statusCode: 202,
      message: 'Code generation queued.',
      data: { ...this.buildResponseData(codeGeneration, plan!), planId: plan!.id },
    };
  }

  private async createAndEnqueueGeneration(input: {
    plan: PlanForGeneration;
    projectName: string;
    generatedPlan: GeneratedPlan;
    queryMeaning: QueryMeaning | null;
  }): Promise<CodeGenerationDetailRow> {
    const { plan } = input;
    const userId = plan.userId;

    // Step 1, the quota check, runs in both public methods before anything is written.
    // Step 2: ids chosen up front so the turn, the row and the job all name each other.
    const codeGenerationId = this.dependencies.createId();
    const turnId = this.dependencies.createId();
    const jobId = this.dependencies.createId();

    // Step 3: project, thread, create turn and code_generation in one transaction.
    const records =
      await this.dependencies.generationStartRepository.createProjectThreadTurnAndCodeGeneration({
        userId,
        planId: plan.id,
        projectName: input.projectName,
        techStack: plan.techStack,
        prompt: plan.prompt,
        codeGenerationId,
        turnId,
        jobId,
      });
    const projectId = records.project.id;
    logPlanProcess('info', 'backend.generation.start.created', {
      userId,
      planId: plan.id,
      projectId,
      turnId,
      codeGenerationId,
    });

    // Step 4: the durable create job. If Redis refuses it, nothing will ever run the turn, so fail it.
    try {
      await this.dependencies.codegenJobQueue.enqueueJob({
        jobId,
        payload: {
          kind: 'codegen.create',
          projectId,
          threadId: records.threadId,
          turnId,
          codeGenerationId,
          planId: plan.id,
          userId,
          prompt: plan.prompt,
          techStack: plan.techStack as TechStack,
          mode: plan.mode as PlanMode,
          generatedPlan: input.generatedPlan,
          queryMeaning: input.queryMeaning,
        },
      });
    } catch (error) {
      const message = errorMessageOf(error, 'Redis queue unavailable.');
      logPlanProcess('error', 'backend.generation.start.enqueue_failed', {
        userId,
        projectId,
        turnId,
        codeGenerationId,
        error: message,
      });
      await this.dependencies.generationStartRepository.markGenerationStartFailed({
        codeGenerationId,
        turnId,
        message,
      });
      throw new ServiceUnavailableError(
        'Code generation queue is unavailable. Start Redis and try again.'
      );
    }

    // Step 5: announce it on the legacy codegen stream and the project stream (never throws).
    const createdAt = new Date().toISOString();
    await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely({
      type: 'queued',
      jobId,
      codeGenerationId,
      planId: plan.id,
      message: 'Code generation queued.',
      createdAt,
    });
    await this.dependencies.eventPublisher.publishProjectEventSafely({
      type: 'turn_queued',
      projectId,
      turnId,
      kind: 'create',
      createdAt,
    });
    logPlanProcess('info', 'backend.generation.start.queued', {
      userId,
      projectId,
      turnId,
      codeGenerationId,
    });

    return records.codeGeneration;
  }

  /** Today's response: the enriched generation plus, when it has a job, the codegen stream. */
  private buildResponseData(codeGeneration: CodeGenerationDetailRow, plan: PlanForGeneration) {
    const enriched = codeGenerationResponseService.enrichForResponse(codeGeneration, plan);
    const jobId = codeGeneration.jobId;

    if (!jobId) {
      return enriched;
    }

    const { token, expiresAt } = createCodeGenerationStreamToken({
      jobId,
      codeGenerationId: codeGeneration.id,
      planId: plan.id,
      userId: plan.userId,
    });

    return {
      ...enriched,
      jobId,
      stream: {
        url: planStreamUrlService.getCodeGenerationStreamUrl(jobId, token),
        token,
        expiresAt,
      },
    };
  }
}

export const generationStartService = new GenerationStartService({
  planRepository,
  codeGenerationsRepository,
  generationStartRepository,
  codegenJobQueue,
  eventPublisher: backendEventPublisher,
  assertUserCanStartAnotherGeneration,
  createId: randomUUID,
});
