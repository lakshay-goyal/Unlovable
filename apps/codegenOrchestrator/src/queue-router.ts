/**
 * Request → worker queue router.
 *
 * Pops code generation request jobs off the request queue, stamps each with a
 * worker id + assignment time, pushes it onto the worker queue, and emits a
 * `queued` stream event so the client sees the job was accepted. `QueueRouter`
 * (from pipeline-runtime) owns the Redis loop + reconnect; this wires the codegen
 * queues, log stages, and job/event mappers.
 */

import { CODEGEN_EVENTS_CHANNEL, CODEGEN_REQUEST_QUEUE, CODEGEN_WORKER_QUEUE } from '@repo/config';
import {
  type CodeGenerationRequestJob,
  type CodeGenerationStreamEvent,
  type CodeGenerationWorkerJob,
} from '@repo/config/plans';
import { logPlanProcess } from '@repo/config/plans';
import { QueueRouter, createWorkerId } from '@repo/pipeline-runtime';
import { createRedisClient, redisRetryMs } from './config';

export const queueRouter = new QueueRouter<CodeGenerationRequestJob, CodeGenerationWorkerJob>({
  requestQueue: CODEGEN_REQUEST_QUEUE,
  workerQueue: CODEGEN_WORKER_QUEUE,
  redisRetryMs,
  createClient: createRedisClient,
  log: logPlanProcess,
  routerStartStage: 'codegen.orchestrator.queue.router.start',
  queueUnavailableStage: 'codegen.orchestrator.redis.queue_unavailable',
  workerEnqueueFailedStage: 'codegen.orchestrator.worker.enqueue.failed',
  getJobFields: (job) => ({
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
  }),
  createWorkerJob: (job) => ({
    ...job,
    workerId: createWorkerId('codegen-worker', job.jobId),
    assignedAt: new Date().toISOString(),
  }),
  publishQueuedEvent: (eventClient, job) =>
    eventClient.publishJson<CodeGenerationStreamEvent>(CODEGEN_EVENTS_CHANNEL, {
      type: 'queued',
      jobId: job.jobId,
      codeGenerationId: job.codeGenerationId,
      planId: job.planId,
      message: 'Code generation queued.',
      createdAt: new Date().toISOString(),
    }) as Promise<void>,
});
