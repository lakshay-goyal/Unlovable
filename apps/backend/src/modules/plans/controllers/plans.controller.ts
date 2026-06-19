import { randomUUID } from 'node:crypto';

import {
  createCodeGenerationStreamToken,
  createPlanStreamToken,
  logPlanProcess,
  type CodeGenerationRequestJob,
  type CodeGenerationStreamEvent,
  type GeneratedPlan,
  type PlanRequestJob,
} from '@repo/config/plans';
import type { Request, RequestHandler, Response } from 'express';

import {
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../../errors/api-error';
import ResponseWriter from '../../../http/response-writer';
import type { Session } from '@repo/auth/server';
import { getAuthSession } from '../../../utils/auth-session';
import { codeGenerationEventsService } from '../services/code-generation-events.service';
import { codeGenerationResponseService } from '../services/code-generation-response.service';
import {
  hydrateCodeGenerationArtifact,
  isStoredArtifactReady,
} from '../services/artifact-storage.service';
import {
  createCodeGeneration,
  createPlan,
  enqueueCodeGenerationRequest,
  enqueueCodeGenerationRestore,
  enqueuePlanRequest,
  getCodeGenerationById,
  getLatestCodeGenerationForPlan,
  getLatestPlan,
  getPlanById,
  getPlansWithLatestCodeGeneration,
  markCodeGenerationQueueFailed,
  markPlanQueueFailed,
} from '../services/plans.service';
import { planStreamUrlService } from '../services/stream-url.service';
import type { PromptPlan, StreamMetadata } from '@repo/types';
import { createWorkerId } from '@repo/pipeline-runtime';

import type {
  CreatePlanInput,
  PlanIdParam,
  CodeGenerationIdParam,
} from '../validators/plans.schema';

function isActivePlanStatus(status?: string | null) {
  return status === 'queued' || status === 'assigned' || status === 'running';
}

function createActivePlanStream(
  userId: string,
  plan: PromptPlan | undefined
): StreamMetadata | undefined {
  if (!plan?.jobId || !plan.id || !isActivePlanStatus(plan.status)) {
    return undefined;
  }

  const { token, expiresAt } = createPlanStreamToken({
    jobId: plan.jobId,
    planId: plan.id,
    userId,
  });

  return {
    url: planStreamUrlService.getPlanStreamUrl(plan.jobId, token),
    token,
    expiresAt,
  };
}

function hasGeneratedPlan(value: unknown): value is GeneratedPlan {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { title?: unknown }).title === 'string' &&
    typeof (value as { summary?: unknown }).summary === 'string' &&
    Array.isArray((value as { sections?: unknown }).sections)
  );
}

/**
 * Build mode skips plan generation entirely: no validation, query-meaning, or
 * design doc. We persist a parent plan record (for the codegen FK), enqueue the
 * code generation directly with a stub plan, and hand the client a codegen
 * stream so it can navigate straight to the playground.
 */
async function handleBuildModeSubmission(
  response: Response,
  userId: string,
  payload: CreatePlanInput
) {
  const planId = randomUUID();
  const jobId = randomUUID();
  const codeGenerationId = randomUUID();
  const createdAt = new Date().toISOString();

  logPlanProcess('info', 'backend.build.skip_plan.start', {
    userId,
    planId,
    jobId,
    codeGenerationId,
    techStack: payload.techStack,
  });

  // Parent plan record exists only to satisfy the codegen foreign key; it never
  // runs through the plan worker, so it stays in the 'saved' state (no jobId).
  await createPlan(userId, payload, { planId });

  const [createdCodeGeneration] = await createCodeGeneration(userId, planId, {
    codeGenerationId,
    jobId,
  });

  const stubPlan: GeneratedPlan = {
    title: payload.prompt.slice(0, 80) || 'Build request',
    summary: 'Build mode: code generated directly from the prompt without a plan.',
    sections: [],
  };

  const { token, expiresAt } = createCodeGenerationStreamToken({
    jobId,
    codeGenerationId,
    planId,
    userId,
  });

  const job: CodeGenerationRequestJob = {
    jobId,
    codeGenerationId,
    planId,
    userId,
    prompt: payload.prompt,
    techStack: payload.techStack as CodeGenerationRequestJob['techStack'],
    mode: payload.mode as CodeGenerationRequestJob['mode'],
    generatedPlan: stubPlan,
    queryMeaning: null,
    createdAt,
  };

  try {
    await enqueueCodeGenerationRequest(job);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Redis queue unavailable.';

    logPlanProcess('error', 'backend.build.skip_plan.enqueue.failed', {
      userId,
      planId,
      jobId,
      codeGenerationId,
      error: errorMessage,
    });

    await markCodeGenerationQueueFailed(codeGenerationId, errorMessage);
    throw new ServiceUnavailableError(
      'Code generation queue is unavailable. Start Redis and try again.'
    );
  }

  logPlanProcess('info', 'backend.build.skip_plan.queued', {
    userId,
    planId,
    jobId,
    codeGenerationId,
  });

  ResponseWriter.accepted(
    response,
    {
      ...codeGenerationResponseService.enrichForResponse(createdCodeGeneration, {
        id: planId,
        techStack: payload.techStack,
        userId,
      }),
      jobId,
      planId,
      stream: {
        url: planStreamUrlService.getCodeGenerationStreamUrl(jobId, token),
        token,
        expiresAt,
      },
    },
    'Code generation queued.'
  );
}

export const createPlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  logPlanProcess('info', 'backend.submit.received', {
    path: request.path,
    method: request.method,
  });

  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    logPlanProcess('warn', 'backend.submit.unauthorized', {
      path: request.path,
    });
    throw new UnauthorizedError();
  }

  logPlanProcess('info', 'backend.submit.authenticated', {
    userId: session.user.id,
  });

  const payload = request.body as CreatePlanInput;

  if (payload.mode === 'build') {
    await handleBuildModeSubmission(response, session.user.id, payload);
    return;
  }

  const jobId = randomUUID();
  const planId = randomUUID();
  const createdAt = new Date().toISOString();

  logPlanProcess('info', 'backend.plan.create.start', {
    userId: session.user.id,
    jobId,
    planId,
    techStack: payload.techStack,
    mode: payload.mode,
  });

  const [createdPlan] = await createPlan(session.user.id, payload, {
    planId,
    jobId,
  });

  logPlanProcess('info', 'backend.plan.create.success', {
    userId: session.user.id,
    jobId,
    planId,
    status: createdPlan?.status,
  });

  const { token, expiresAt } = createPlanStreamToken({
    jobId,
    planId,
    userId: session.user.id,
  });

  logPlanProcess('info', 'backend.stream.token.created', {
    userId: session.user.id,
    jobId,
    planId,
    expiresAt,
  });

  const job: PlanRequestJob = {
    jobId,
    planId,
    userId: session.user.id,
    prompt: payload.prompt,
    techStack: payload.techStack,
    mode: payload.mode,
    createdAt,
  };

  logPlanProcess('info', 'backend.queue.enqueue.start', {
    userId: session.user.id,
    jobId,
    planId,
  });

  try {
    await enqueuePlanRequest(job);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Redis queue unavailable.';

    logPlanProcess('error', 'backend.queue.enqueue.failed', {
      userId: session.user.id,
      jobId,
      planId,
      error: errorMessage,
    });

    await markPlanQueueFailed(planId, errorMessage);
    throw new ServiceUnavailableError('Plan queue is unavailable. Start Redis and try again.');
  }

  logPlanProcess('info', 'backend.queue.enqueue.success', {
    userId: session.user.id,
    jobId,
    planId,
  });

  ResponseWriter.accepted(
    response,
    {
      plan: createdPlan,
      jobId,
      planId,
      stream: {
        url: planStreamUrlService.getPlanStreamUrl(jobId, token),
        token,
        expiresAt,
      },
    },
    'Plan generation queued.'
  );

  logPlanProcess('info', 'backend.submit.accepted', {
    userId: session.user.id,
    jobId,
    planId,
    statusCode: 202,
  });
};

export const getLatestPlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const [plan] = await getLatestPlan(session.user.id);
  const stream = createActivePlanStream(session.user.id, plan as PromptPlan | undefined);

  ResponseWriter.success(response, { plan: plan ?? null, stream }, 'Plan loaded.');
};

export const getPlansController: RequestHandler = async (request: Request, response: Response) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const plans = await getPlansWithLatestCodeGeneration(session.user.id);

  ResponseWriter.success(response, { plans }, 'Plans loaded.');
};

export const getPlanByIdController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const { id: planId } = request.params as unknown as PlanIdParam;
  const [plan] = await getPlanById(session.user.id, planId);
  const stream = createActivePlanStream(session.user.id, plan as PromptPlan | undefined);

  ResponseWriter.success(response, { plan: plan ?? null, stream }, 'Plan loaded.');
};

export const approvePlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const { id: planId } = request.params as unknown as PlanIdParam;

  const [plan] = await getPlanById(session.user.id, planId);

  if (!plan) {
    throw new NotFoundError('Plan not found.');
  }

  if (plan.status !== 'completed') {
    ResponseWriter.badRequest(response, 'Plan must be completed before approval.');
    return;
  }

  if (!hasGeneratedPlan(plan.generatedPlan)) {
    ResponseWriter.badRequest(response, 'Plan does not have generated content.');
    return;
  }

  if (plan.queryValidation && !(plan.queryValidation as { isValid?: boolean }).isValid) {
    ResponseWriter.badRequest(response, 'Invalid plans cannot be approved.');
    return;
  }

  const [existingCodeGeneration] = await getLatestCodeGenerationForPlan(session.user.id, plan.id);

  if (
    existingCodeGeneration &&
    ['queued', 'assigned', 'running', 'completed'].includes(existingCodeGeneration.status)
  ) {
    const existingJobId = existingCodeGeneration.jobId;

    if (!existingJobId) {
      const enriched = codeGenerationResponseService.enrichForResponse(
        existingCodeGeneration,
        plan
      );
      ResponseWriter.success(response, enriched, 'Code generation already exists.');
      return;
    }

    const { token, expiresAt } = createCodeGenerationStreamToken({
      jobId: existingJobId,
      codeGenerationId: existingCodeGeneration.id,
      planId: plan.id,
      userId: session.user.id,
    });

    const enriched = codeGenerationResponseService.enrichForResponse(existingCodeGeneration, plan);
    ResponseWriter.success(
      response,
      {
        ...enriched,
        jobId: existingJobId,
        stream: {
          url: planStreamUrlService.getCodeGenerationStreamUrl(existingJobId, token),
          token,
          expiresAt,
        },
      },
      'Code generation already exists.'
    );
    return;
  }

  const jobId = randomUUID();
  const codeGenerationId = randomUUID();
  const createdAt = new Date().toISOString();
  const [createdCodeGeneration] = await createCodeGeneration(session.user.id, plan.id, {
    codeGenerationId,
    jobId,
  });

  const { token, expiresAt } = createCodeGenerationStreamToken({
    jobId,
    codeGenerationId,
    planId: plan.id,
    userId: session.user.id,
  });

  const job: CodeGenerationRequestJob = {
    jobId,
    codeGenerationId,
    planId: plan.id,
    userId: session.user.id,
    prompt: plan.prompt,
    techStack: plan.techStack as CodeGenerationRequestJob['techStack'],
    mode: plan.mode as CodeGenerationRequestJob['mode'],
    generatedPlan: plan.generatedPlan,
    queryMeaning: plan.queryMeaning as CodeGenerationRequestJob['queryMeaning'],
    createdAt,
  };

  try {
    await enqueueCodeGenerationRequest(job);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Redis queue unavailable.';

    await markCodeGenerationQueueFailed(codeGenerationId, errorMessage);
    throw new ServiceUnavailableError(
      'Code generation queue is unavailable. Start Redis and try again.'
    );
  }

  ResponseWriter.accepted(
    response,
    {
      ...codeGenerationResponseService.enrichForResponse(createdCodeGeneration, plan),
      jobId,
      stream: {
        url: planStreamUrlService.getCodeGenerationStreamUrl(jobId, token),
        token,
        expiresAt,
      },
    },
    'Code generation queued.'
  );
};

const SSE_PING_INTERVAL_MS = 25_000;

export const streamCodeGenerationEventsController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;
  const [record] = await getCodeGenerationById(session.user.id, codeGenerationId);

  if (!record) {
    throw new NotFoundError('Code generation not found.');
  }

  response.status(200);
  response.setHeader('Content-Type', 'text/event-stream');
  response.setHeader('Cache-Control', 'no-cache, no-transform');
  response.setHeader('Connection', 'keep-alive');
  response.setHeader('X-Accel-Buffering', 'no');
  response.flushHeaders();

  const sendEvent = (event: CodeGenerationStreamEvent): void => {
    response.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  logPlanProcess('info', 'backend.codegen.sse.open', {
    userId: session.user.id,
    codeGenerationId,
    status: record.status,
  });

  // Replay terminal state so clients connecting after the worker finished
  // still close out cleanly instead of waiting on a silent stream.
  if (record.status === 'completed') {
    sendEvent({
      type: 'completed',
      jobId: record.jobId ?? '',
      codeGenerationId: record.id,
      planId: record.planId,
      workerId: record.workerId ?? '',
      filesCount: Array.isArray(record.files) ? record.files.length : 0,
      actionsCount: Array.isArray(record.actions) ? record.actions.length : 0,
      createdAt: new Date().toISOString(),
    });
  } else if (record.status === 'failed') {
    sendEvent({
      type: 'error',
      jobId: record.jobId ?? '',
      codeGenerationId: record.id,
      planId: record.planId,
      workerId: record.workerId ?? '',
      message: record.errorMessage ?? 'Code generation failed.',
      createdAt: new Date().toISOString(),
    });
  }

  const unsubscribe = await codeGenerationEventsService.subscribe(codeGenerationId, sendEvent);
  const pingInterval = setInterval(() => {
    response.write(`: ping ${Date.now()}\n\n`);
  }, SSE_PING_INTERVAL_MS);

  request.on('close', () => {
    clearInterval(pingInterval);
    unsubscribe();
    logPlanProcess('info', 'backend.codegen.sse.close', {
      userId: session.user.id,
      codeGenerationId,
    });
  });
};

export const getCodeGenerationByIdController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;

  const [codeGenerationRecord] = await getCodeGenerationById(session.user.id, codeGenerationId);
  const [plan] = codeGenerationRecord
    ? await getPlanById(session.user.id, codeGenerationRecord.planId)
    : [null];

  const hydratedCodeGeneration = await hydrateCodeGenerationArtifact(codeGenerationRecord ?? null);

  ResponseWriter.success(
    response,
    codeGenerationResponseService.enrichForResponse(hydratedCodeGeneration ?? null, plan),
    'Code generation loaded.'
  );
};

export const restoreCodeGenerationPreviewController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const session = (await getAuthSession(request)) as Session | null;

  if (session?.user === null || session?.user === undefined) {
    throw new UnauthorizedError();
  }

  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;
  const [record] = await getCodeGenerationById(session.user.id, codeGenerationId);

  if (!record) {
    throw new NotFoundError('Code generation not found.');
  }

  if (!isStoredArtifactReady(record)) {
    ResponseWriter.badRequest(response, 'Stored project artifact is not ready yet.');
    return;
  }

  if (!record.jobId) {
    ResponseWriter.badRequest(response, 'Code generation job metadata is unavailable.');
    return;
  }

  const restoreJob = {
    type: 'restore' as const,
    codeGenerationId: record.id,
    planId: record.planId,
    jobId: record.jobId,
    userId: session.user.id,
    workerId: createWorkerId('codegen-restore', record.jobId),
    assignedAt: new Date().toISOString(),
  };

  try {
    await enqueueCodeGenerationRestore(restoreJob);
  } catch {
    throw new ServiceUnavailableError(
      'Preview restore queue is unavailable. Start Redis and try again.'
    );
  }

  const [plan] = await getPlanById(session.user.id, record.planId);
  const hydratedCodeGeneration = await hydrateCodeGenerationArtifact(record);

  ResponseWriter.accepted(
    response,
    codeGenerationResponseService.enrichForResponse(hydratedCodeGeneration, plan),
    'Preview restore queued.'
  );
};
