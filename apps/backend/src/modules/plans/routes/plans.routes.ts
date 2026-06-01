import { Router } from "express";

import {
  createPlanController,
  getLatestPlanController,
  getPlanByIdController,
} from "../controllers/plans.controller";

export const plansRouter = Router();

plansRouter.post("/api/plans", createPlanController);
plansRouter.get("/api/plans/latest", getLatestPlanController);
plansRouter.get("/api/plans/:id", getPlanByIdController);
