import { randomUUID } from "node:crypto";

import {
  createCodeGenerationSandboxControlToken,
  createCodeGenerationStreamToken,
  createPlanStreamToken,
  type CodeGenerationRequestJob,
  type GeneratedPlan,
  logPlanProcess,
  type PlanRequestJob,
} from "@repo/config";
import { getCodegenPreviewTemplate } from "@repo/config/codegen-templates";
import type { RequestHandler } from "express";

import { env } from "../../../config/env";
import ResponseWriter from "../../../http/response-writer";
import { getAuthSession } from "../../../utils/auth-session";
import {
  createCodeGeneration,
  createPlan,
  enqueueCodeGenerationRequest,
  enqueuePlanRequest,
  getCodeGenerationById,
  getLatestPlan,
  getLatestCodeGenerationForPlan,
  getPlanById,
  getPlans,
  markCodeGenerationQueueFailed,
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

function getCodeGenerationStreamUrl(jobId: string, token: string) {
  const baseUrl = env.codegenOrchestratorWsUrl ?? env.codegenOrchestratorUrl;
  const url = new URL("/ws/codegen", baseUrl);

  if (url.protocol === "http:") {
    url.protocol = "ws:";
  } else if (url.protocol === "https:") {
    url.protocol = "wss:";
  }

  url.searchParams.set("jobId", jobId);
  url.searchParams.set("token", token);

  return url.toString();
}

function enrichCodeGenerationForResponse<TCodeGeneration extends {
  id: string;
  jobId?: string | null;
  planId: string;
} | null | undefined>(
  codeGeneration: TCodeGeneration,
  plan: { id: string; techStack: string; userId: string } | null | undefined,
) {
  if (!codeGeneration || !plan || !codeGeneration.jobId) {
    return {
      codeGeneration,
      sandboxControl: null,
    };
  }

  const template = getCodegenPreviewTemplate(
    plan.techStack as CodeGenerationRequestJob["techStack"],
  );
  const { token, expiresAt } = createCodeGenerationSandboxControlToken({
    jobId: codeGeneration.jobId,
    codeGenerationId: codeGeneration.id,
    planId: plan.id,
    userId: plan.userId,
  });

  return {
    codeGeneration: {
      ...codeGeneration,
      techStack: plan.techStack,
      templateKind: template?.kind ?? null,
    },
    sandboxControl: {
      url: env.codegenerationControlUrl,
      token,
      expiresAt,
      heartbeatIntervalMs: env.codegenerationSandboxHeartbeatIntervalMs,
    },
  };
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

function hasGeneratedPlan(value: unknown): value is GeneratedPlan {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as { title?: unknown }).title === "string" &&
    typeof (value as { summary?: unknown }).summary === "string" &&
    Array.isArray((value as { sections?: unknown }).sections)
  );
}

export const approvePlanController: RequestHandler = async (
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

    if (!plan) {
      ResponseWriter.notFound(response, "Plan not found.");
      return;
    }

    if (plan.status !== "completed") {
      ResponseWriter.badRequest(response, "Plan must be completed before approval.");
      return;
    }

    if (!hasGeneratedPlan(plan.generatedPlan)) {
      ResponseWriter.badRequest(response, "Plan does not have generated content.");
      return;
    }

    if (plan.queryValidation && !(plan.queryValidation as { isValid?: boolean }).isValid) {
      ResponseWriter.badRequest(response, "Invalid plans cannot be approved.");
      return;
    }

    const [existingCodeGeneration] = await getLatestCodeGenerationForPlan(
      session.user.id,
      plan.id,
    );

    if (
      existingCodeGeneration &&
      ["queued", "assigned", "running", "completed"].includes(
        existingCodeGeneration.status,
      )
    ) {
      const existingJobId = existingCodeGeneration.jobId;

      if (!existingJobId) {
        const enriched = enrichCodeGenerationForResponse(
          existingCodeGeneration,
          plan,
        );
        ResponseWriter.success(
          response,
          enriched,
          "Code generation already exists.",
        );
        return;
      }

      const { token, expiresAt } = createCodeGenerationStreamToken({
        jobId: existingJobId,
        codeGenerationId: existingCodeGeneration.id,
        planId: plan.id,
        userId: session.user.id,
      });

      const enriched = enrichCodeGenerationForResponse(
        existingCodeGeneration,
        plan,
      );
      ResponseWriter.success(
        response,
        {
          ...enriched,
          jobId: existingJobId,
          stream: {
            url: getCodeGenerationStreamUrl(existingJobId, token),
            token,
            expiresAt,
          },
        },
        "Code generation already exists.",
      );
      return;
    }

    const jobId = randomUUID();
    const codeGenerationId = randomUUID();
    const createdAt = new Date().toISOString();
    const [createdCodeGeneration] = await createCodeGeneration(
      session.user.id,
      plan.id,
      {
        codeGenerationId,
        jobId,
      },
    );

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
      techStack: plan.techStack as CodeGenerationRequestJob["techStack"],
      mode: plan.mode as CodeGenerationRequestJob["mode"],
      generatedPlan: plan.generatedPlan,
      queryMeaning: plan.queryMeaning as CodeGenerationRequestJob["queryMeaning"],
      createdAt,
    };

    try {
      await enqueueCodeGenerationRequest(job);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Redis queue unavailable.";

      await markCodeGenerationQueueFailed(codeGenerationId, errorMessage);
      ResponseWriter.serviceUnavailable(
        response,
        "Code generation queue is unavailable. Start Redis and try again.",
      );
      return;
    }

    ResponseWriter.accepted(
      response,
      {
        ...enrichCodeGenerationForResponse(createdCodeGeneration, plan),
        jobId,
        stream: {
          url: getCodeGenerationStreamUrl(jobId, token),
          token,
          expiresAt,
        },
      },
      "Code generation queued.",
    );
  } catch (error) {
    next(error);
  }
};

export const getCodeGenerationByIdController: RequestHandler = async (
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

    const codeGenerationId = request.params.id;

    if (typeof codeGenerationId !== "string") {
      ResponseWriter.badRequest(response, "Code generation ID is required.");
      return;
    }

    const [codeGeneration] = await getCodeGenerationById(
      session.user.id,
      codeGenerationId,
    );
    const [plan] = codeGeneration
      ? await getPlanById(session.user.id, codeGeneration.planId)
      : [null];

    ResponseWriter.success(
      response,
      enrichCodeGenerationForResponse(codeGeneration ?? null, plan),
      "Code generation loaded.",
    );
  } catch (error) {
    next(error);
  }
};
