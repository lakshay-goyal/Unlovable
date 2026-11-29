import { Router } from 'express';

import { asyncHandler, validateRequest } from '../../../middleware';
import { rateLimitRequests } from '../../limits/middleware/rate-limit.middleware';
import {
  approvePlanController,
  createPlanController,
  getCodeGenerationByIdController,
  getLatestPlanController,
  getPlanByIdController,
  getPlansController,
  restoreCodeGenerationPreviewController,
  streamCodeGenerationEventsController,
} from '../controllers/plans.controller';
import {
  CreatePlanSchema,
  PlanIdParamSchema,
  CodeGenerationIdParamSchema,
  CodeGenerationEventsQuerySchema,
} from '../validators/plans.schema';

export const plansRouter = Router();

// Rate limits run before validation so a flood of bad requests is refused cheaply.
plansRouter.post(
  '/api/plans',
  rateLimitRequests('plans.create'),
  validateRequest(CreatePlanSchema, 'body'),
  asyncHandler(createPlanController)
);

plansRouter.get('/api/plans', asyncHandler(getPlansController));

plansRouter.get('/api/plans/latest', asyncHandler(getLatestPlanController));

plansRouter.post(
  '/api/plans/:id/approve',
  rateLimitRequests('plans.approve'),
  validateRequest(PlanIdParamSchema, 'params'),
  asyncHandler(approvePlanController)
);

plansRouter.get(
  '/api/plans/:id',
  validateRequest(PlanIdParamSchema, 'params'),
  asyncHandler(getPlanByIdController)
);

plansRouter.get(
  '/api/code-generations/:id',
  validateRequest(CodeGenerationIdParamSchema, 'params'),
  asyncHandler(getCodeGenerationByIdController)
);

plansRouter.get(
  '/api/code-generations/:id/events',
  validateRequest(CodeGenerationIdParamSchema, 'params'),
  validateRequest(CodeGenerationEventsQuerySchema, 'query'),
  asyncHandler(streamCodeGenerationEventsController)
);

plansRouter.post(
  '/api/code-generations/:id/restore-preview',
  rateLimitRequests('codegen.restore'),
  validateRequest(CodeGenerationIdParamSchema, 'params'),
  asyncHandler(restoreCodeGenerationPreviewController)
);
