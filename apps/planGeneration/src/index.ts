import {
  PLAN_EVENTS_CHANNEL,
  PLAN_WORKER_QUEUE,
  createDummyPlan,
  type GeneratedPlan,
  type PlanStreamEvent,
  type PlanWorkerJob,
  logPlanProcess,
  redisJsonClient,
} from "@repo/config";
import { db } from "@repo/db";
import { promptPlan } from "@repo/db/schema";
import { eq } from "drizzle-orm";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
let workerClient = redisJsonClient(redisUrl);
let eventClient = redisJsonClient(redisUrl);
const chunkDelayMs = Number(process.env.PLAN_WORKER_CHUNK_DELAY_MS ?? 450);
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);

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

  const plan = createDummyPlan(job);
  logPlanProcess("info", "worker.plan.created", {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    sections: plan.sections.length,
  });

  for (const [index, section] of plan.sections.entries()) {
    await sleep(chunkDelayMs);
    logPlanProcess("info", "worker.chunk.ready", {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      chunkIndex: index,
      sectionTitle: section.title,
    });
    await publishSafely({
      type: "chunk",
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      chunkIndex: index,
      content: section,
      createdAt: new Date().toISOString(),
    });
  }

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
