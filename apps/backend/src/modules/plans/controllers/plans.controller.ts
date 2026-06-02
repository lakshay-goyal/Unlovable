import type { RequestHandler } from "express";

import ResponseWriter from "../../../http/response-writer";
import { getAuthSession } from "../../../utils/auth-session";
import {
  createPlan,
  getLatestPlan,
  getPlanById,
  getPlans,
} from "../services/plans.service";
import { readCreatePlanBody } from "../validators/plans.validator";

export const createPlanController: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    const session = await getAuthSession(request);

    if (!session?.user) {
      ResponseWriter.unauthorized(response);
      return;
    }

    const payload = readCreatePlanBody(request);

    if ("error" in payload) {
      ResponseWriter.badRequest(response, payload.error);
      return;
    }

    const [createdPlan] = await createPlan(session.user.id, payload);

    ResponseWriter.success(response, { plan: createdPlan }, "Plan created.");
  } catch (error) {
    next(error);
  }
};

export const getLatestPlanController: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    const session = await getAuthSession(request);

    if (!session?.user) {
      ResponseWriter.unauthorized(response);
      return;
    }

    const [plan] = await getLatestPlan(session.user.id);

    ResponseWriter.success(response, { plan: plan ?? null }, "Plan loaded.");
  } catch (error) {
    next(error);
  }
};

export const getPlansController: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    const session = await getAuthSession(request);

    if (!session?.user) {
      ResponseWriter.unauthorized(response);
      return;
    }

    const plans = await getPlans(session.user.id);

    ResponseWriter.success(response, { plans }, "Plans loaded.");
  } catch (error) {
    next(error);
  }
};

export const getPlanByIdController: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    const session = await getAuthSession(request);

    if (!session?.user) {
      ResponseWriter.unauthorized(response);
      return;
    }

    const planId = request.params.id;

    if (typeof planId !== "string") {
      ResponseWriter.badRequest(response, "Plan ID is required.");
      return;
    }

    const [plan] = await getPlanById(session.user.id, planId);

    ResponseWriter.success(response, { plan: plan ?? null }, "Plan loaded.");
  } catch (error) {
    next(error);
  }
};
