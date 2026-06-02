import { Router } from "express";

import {
  createPlanController,
  getLatestPlanController,
  getPlanByIdController,
  getPlansController,
} from "../controllers/plans.controller";

export const plansRouter = Router();

plansRouter.post("/api/plans", createPlanController);
plansRouter.get("/api/plans", getPlansController);
plansRouter.get("/api/plans/latest", getLatestPlanController);
plansRouter.get("/api/plans/:id", getPlanByIdController);
