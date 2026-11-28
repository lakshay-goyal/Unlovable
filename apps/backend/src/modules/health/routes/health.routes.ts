import { Router } from 'express';

import { asyncHandler } from '../../../middleware';
import { getHealth, getReadiness } from '../controllers/health.controller';

export const healthRouter = Router();

healthRouter.get('/health', getHealth);
healthRouter.get('/health/ready', asyncHandler(getReadiness));
