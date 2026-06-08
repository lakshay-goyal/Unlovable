import { Router } from 'express';

import {
  approvePlanController,
  createPlanController,
  getCodeGenerationByIdController,
  getLatestPlanController,
  getPlanByIdController,
  getPlansController,
} from '../controllers/plans.controller';

export const plansRouter = Router();

plansRouter.post('/api/plans', createPlanController);
plansRouter.get('/api/plans', getPlansController);
plansRouter.get('/api/plans/latest', getLatestPlanController);
plansRouter.post('/api/plans/:id/approve', approvePlanController);
plansRouter.get('/api/plans/:id', getPlanByIdController);
plansRouter.get('/api/code-generations/:id', getCodeGenerationByIdController);
