import type { Request, RequestHandler, Response } from 'express';

import ResponseWriter from '../../../http/response-writer';
import { requireSessionUserId } from '../../../utils/require-session-user';
import { codeGenerationReadService } from '../services/code-generation-read.service';
import { codegenEventsSseService } from '../services/codegen-events-sse.service';
import { generationStartService } from '../services/generation-start.service';
import { planSubmissionService } from '../services/plan-submission.service';
import {
  getLatestPlanForUser,
  getPlanForUser,
  getPlansWithLatestCodeGeneration,
} from '../services/plans.service';
import { previewRestoreService } from '../services/preview-restore.service';
import type {
  CodeGenerationIdParam,
  CreatePlanInput,
  PlanIdParam,
} from '../validators/plans.schema';

// Each controller: read the session user, call one service method, write the response.

export const createPlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const payload = request.body as CreatePlanInput;

  if (payload.mode === 'build') {
    const result = await generationStartService.startGenerationForBuildMode({ userId, payload });
    ResponseWriter.accepted(response, result.data, result.message);
    return;
  }

  const body = await planSubmissionService.submitPlanRequest({ userId, payload });
  ResponseWriter.accepted(response, body, 'Plan generation queued.');
};

export const getLatestPlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const body = await getLatestPlanForUser(userId);
  ResponseWriter.success(response, body, 'Plan loaded.');
};

export const getPlansController: RequestHandler = async (request: Request, response: Response) => {
  const userId = await requireSessionUserId(request);
  const plans = await getPlansWithLatestCodeGeneration(userId);
  ResponseWriter.success(response, { plans }, 'Plans loaded.');
};

export const getPlanByIdController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const { id: planId } = request.params as unknown as PlanIdParam;
  const body = await getPlanForUser(userId, planId);
  ResponseWriter.success(response, body, 'Plan loaded.');
};

export const approvePlanController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const { id: planId } = request.params as unknown as PlanIdParam;
  const result = await generationStartService.startGenerationForApprovedPlan({ userId, planId });

  if (result.statusCode === 202) {
    ResponseWriter.accepted(response, result.data, result.message);
  } else {
    ResponseWriter.success(response, result.data, result.message);
  }
};

export const streamCodeGenerationEventsController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;
  await codegenEventsSseService.streamCodeGenerationEvents({
    request,
    response,
    userId,
    codeGenerationId,
  });
};

export const getCodeGenerationByIdController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;
  const body = await codeGenerationReadService.getCodeGenerationForUser({
    userId,
    codeGenerationId,
  });
  ResponseWriter.success(response, body, 'Code generation loaded.');
};

export const restoreCodeGenerationPreviewController: RequestHandler = async (
  request: Request,
  response: Response
) => {
  const userId = await requireSessionUserId(request);
  const { id: codeGenerationId } = request.params as unknown as CodeGenerationIdParam;
  const body = await previewRestoreService.restorePreviewForCodeGeneration({
    userId,
    codeGenerationId,
  });
  ResponseWriter.accepted(response, body, 'Preview restore queued.');
};
