import {
  PLAN_EVENTS_CHANNEL,
  PLAN_WORKER_QUEUE,
  createEmptyGeneratedPlan,
  createInvalidQueryPlan,
  type GeneratedPlan,
  type PlanStreamEvent,
  type PlanWorkerJob,
  type QueryMeaning,
  type QueryValidationResult,
  logPlanProcess,
  redisJsonClient,
} from "@repo/config";
import { db } from "@repo/db";
import { promptPlan } from "@repo/db/schema";
import { eq } from "drizzle-orm";

import { analyzePlanQuery } from "./query-intelligence";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
let workerClient = redisJsonClient(redisUrl);
let eventClient = redisJsonClient(redisUrl);
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const meaningStreamDelayMs = Number(
  process.env.PLAN_MEANING_STREAM_DELAY_MS ?? 8,
);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function publish(event: PlanStreamEvent) {
  logPlanProcess("debug", "worker.event.publish.start", {
    jobId: event.jobId,
    planId: event.planId,
    eventType: event.type,
    channel: PLAN_EVENTS_CHANNEL,
  });
  await eventClient.publishJson(PLAN_EVENTS_CHANNEL, event);
  logPlanProcess("debug", "worker.event.publish.success", {
    jobId: event.jobId,
    planId: event.planId,
    eventType: event.type,
    channel: PLAN_EVENTS_CHANNEL,
  });
}

async function publishSafely(event: PlanStreamEvent) {
  try {
    await publish(event);
  } catch (error) {
    logPlanProcess("error", "worker.event.publish.failed", {
      jobId: event.jobId,
      planId: event.planId,
      eventType: event.type,
      error: error instanceof Error ? error.message : "Unknown Redis error",
    });
    eventClient.disconnect();
    eventClient = redisJsonClient(redisUrl);
  }
}

async function markRunning(job: PlanWorkerJob) {
  logPlanProcess("info", "worker.db.mark_running.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
  await db
    .update(promptPlan)
    .set({
      status: "running",
      workerId: job.workerId,
      startedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess("info", "worker.db.mark_running.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

async function markCompleted(job: PlanWorkerJob, plan: GeneratedPlan) {
  logPlanProcess("info", "worker.db.mark_completed.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    sections: plan.sections.length,
  });
  await db
    .update(promptPlan)
    .set({
      status: "completed",
      generatedPlan: plan,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess("info", "worker.db.mark_completed.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    sections: plan.sections.length,
  });
}

async function markQueryValidation(
  job: PlanWorkerJob,
  validation: QueryValidationResult,
) {
  logPlanProcess("info", "worker.db.query_validation.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    status: validation.status,
  });
  await db
    .update(promptPlan)
    .set({
      queryValidation: validation,
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess("info", "worker.db.query_validation.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    status: validation.status,
  });
}

async function markQueryMeaning(job: PlanWorkerJob, meaning: QueryMeaning) {
  logPlanProcess("info", "worker.db.query_meaning.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
  await db
    .update(promptPlan)
    .set({
      queryMeaning: meaning,
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess("info", "worker.db.query_meaning.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

async function streamEnhancedPrompt(job: PlanWorkerJob, enhancedPrompt: string) {
  logPlanProcess("info", "worker.meaning.stream.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    characters: enhancedPrompt.length,
  });

  for (const delta of Array.from(enhancedPrompt)) {
    await publishSafely({
      type: "query_meaning_delta",
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      delta,
      createdAt: new Date().toISOString(),
    });

    if (meaningStreamDelayMs > 0) {
      await sleep(meaningStreamDelayMs);
    }
  }

  logPlanProcess("info", "worker.meaning.stream.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    characters: enhancedPrompt.length,
  });
}

async function markFailed(job: PlanWorkerJob, message: string) {
  logPlanProcess("warn", "worker.db.mark_failed.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    error: message,
  });
  await db
    .update(promptPlan)
    .set({
      status: "failed",
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess("warn", "worker.db.mark_failed.success", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

async function processJob(job: PlanWorkerJob) {
  logPlanProcess("info", "worker.job.start", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    userId: job.userId,
    techStack: job.techStack,
    mode: job.mode,
  });
  await markRunning(job);
  await publishSafely({
    type: "claimed",
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    message: "Worker started generating the plan.",
    createdAt: new Date().toISOString(),
  });

  const queryAnalysis = await analyzePlanQuery({
    query: job.prompt,
    techStack: job.techStack,
    mode: job.mode,
  });

  if (!queryAnalysis.validation) {
    throw new Error("Query validation did not return a result.");
  }

  await markQueryValidation(job, queryAnalysis.validation);
  await publishSafely({
    type: "query_validation",
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    validation: queryAnalysis.validation,
    createdAt: new Date().toISOString(),
  });

  if (!queryAnalysis.validation.isValid) {
    const invalidPlan = createInvalidQueryPlan();

    await markCompleted(job, invalidPlan);
    await publishSafely({
      type: "completed",
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      plan: invalidPlan,
      createdAt: new Date().toISOString(),
    });
    logPlanProcess("info", "worker.job.completed.invalid_query", {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
    });
    return;
  }

  if (!queryAnalysis.meaning) {
    throw new Error("Query meaning extraction did not return a result.");
  }

  await markQueryMeaning(job, queryAnalysis.meaning);
  await streamEnhancedPrompt(job, queryAnalysis.meaning.enhancedPrompt);
  await publishSafely({
    type: "query_meaning",
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    meaning: queryAnalysis.meaning,
    createdAt: new Date().toISOString(),
  });

  const plan = createEmptyGeneratedPlan(queryAnalysis.meaning.conciseSummary);
  logPlanProcess("info", "worker.plan.empty_created", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });

  await markCompleted(job, plan);
  await publishSafely({
    type: "completed",
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    plan,
    createdAt: new Date().toISOString(),
  });
  logPlanProcess("info", "worker.job.completed", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

async function startWorker() {
  logPlanProcess("info", "worker.start", {
    queue: PLAN_WORKER_QUEUE,
  });

  for (;;) {
    let job: PlanWorkerJob | null = null;

    try {
      job = await workerClient.blockingPopJson<PlanWorkerJob>(
        PLAN_WORKER_QUEUE,
        0,
      );
    } catch (error) {
      logPlanProcess("error", "worker.redis.queue_unavailable", {
        queue: PLAN_WORKER_QUEUE,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : "Unknown Redis error",
      });
      workerClient.disconnect();
      workerClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
      continue;
    }

    if (!job) {
      continue;
    }

    logPlanProcess("info", "worker.queue.job.received", {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      queue: PLAN_WORKER_QUEUE,
    });

    try {
      await processJob(job);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Plan generation failed.";

      logPlanProcess("error", "worker.job.failed", {
        jobId: job.jobId,
        planId: job.planId,
        workerId: job.workerId,
        error: message,
      });

      try {
        await markFailed(job, message);
      } catch (markFailedError) {
        logPlanProcess("error", "worker.db.mark_failed.failed", {
          jobId: job.jobId,
          planId: job.planId,
          workerId: job.workerId,
          error:
            markFailedError instanceof Error
              ? markFailedError.message
              : "Unknown database error",
        });
      }

      await publishSafely({
        type: "error",
        jobId: job.jobId,
        planId: job.planId,
        workerId: job.workerId,
        message,
        createdAt: new Date().toISOString(),
      });
    }
  }
}

void startWorker();
