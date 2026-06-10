import { Router } from 'express';

import { asyncHandler, validateRequest } from '../../../middleware';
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
} from '../validators/plans.schema';

export const plansRouter = Router();

plansRouter.post(
  '/api/plans',
  validateRequest(CreatePlanSchema, 'body'),
  asyncHandler(createPlanController)
);

plansRouter.get('/api/plans', asyncHandler(getPlansController));

plansRouter.get('/api/plans/latest', asyncHandler(getLatestPlanController));

plansRouter.post(
  '/api/plans/:id/approve',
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
  asyncHandler(streamCodeGenerationEventsController)
);

plansRouter.post(
  '/api/code-generations/:id/restore-preview',
  validateRequest(CodeGenerationIdParamSchema, 'params'),
  asyncHandler(restoreCodeGenerationPreviewController)
);
