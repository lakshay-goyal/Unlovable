import { randomUUID } from "node:crypto";

import {
  createPlanStreamToken,
  logPlanProcess,
  type PlanRequestJob,
} from "@repo/config";
import type { RequestHandler } from "express";

import { env } from "../../../config/env";
import ResponseWriter from "../../../http/response-writer";
import { getAuthSession } from "../../../utils/auth-session";
import {
  createPlan,
  enqueuePlanRequest,
  getLatestPlan,
  getPlanById,
  getPlans,
  markPlanQueueFailed,
} from "../services/plans.service";
import { readCreatePlanBody } from "../validators/plans.validator";

function getPlanStreamUrl(jobId: string, token: string) {
  const baseUrl = env.planOrchestratorWsUrl ?? env.planOrchestratorUrl;
  const url = new URL("/ws/plans", baseUrl);

  if (url.protocol === "http:") {
    url.protocol = "ws:";
  } else if (url.protocol === "https:") {
    url.protocol = "wss:";
  }

  url.searchParams.set("jobId", jobId);
  url.searchParams.set("token", token);

  return url.toString();
}

export const createPlanController: RequestHandler = async (
  request,
  response,
  next,
) => {
  try {
    logPlanProcess("info", "backend.submit.received", {
      path: request.path,
      method: request.method,
    });

    const session = await getAuthSession(request);

    if (!session?.user) {
      logPlanProcess("warn", "backend.submit.unauthorized", {
        path: request.path,
      });
      ResponseWriter.unauthorized(response);
      return;
    }

    logPlanProcess("info", "backend.submit.authenticated", {
      userId: session.user.id,
    });

    const payload = readCreatePlanBody(request);

    if ("error" in payload) {
      logPlanProcess("warn", "backend.submit.validation_failed", {
        userId: session.user.id,
        error: payload.error,
      });
      ResponseWriter.badRequest(response, payload.error);
      return;
    }

    const jobId = randomUUID();
    const planId = randomUUID();
    const createdAt = new Date().toISOString();

    logPlanProcess("info", "backend.plan.create.start", {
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

    logPlanProcess("info", "backend.plan.create.success", {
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

    logPlanProcess("info", "backend.stream.token.created", {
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

    logPlanProcess("info", "backend.queue.enqueue.start", {
      userId: session.user.id,
      jobId,
      planId,
    });

    try {
      await enqueuePlanRequest(job);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Redis queue unavailable.";

      logPlanProcess("error", "backend.queue.enqueue.failed", {
        userId: session.user.id,
        jobId,
        planId,
        error: errorMessage,
      });

      await markPlanQueueFailed(planId, errorMessage);
      ResponseWriter.serviceUnavailable(
        response,
        "Plan queue is unavailable. Start Redis and try again.",
      );
      return;
    }

    logPlanProcess("info", "backend.queue.enqueue.success", {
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
          url: getPlanStreamUrl(jobId, token),
          token,
          expiresAt,
        },
      },
      "Plan generation queued.",
    );

    logPlanProcess("info", "backend.submit.accepted", {
      userId: session.user.id,
      jobId,
      planId,
      statusCode: 202,
    });
  } catch (error) {
    logPlanProcess("error", "backend.submit.failed", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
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
