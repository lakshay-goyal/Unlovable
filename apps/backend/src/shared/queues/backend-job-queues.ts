import { RedisStreamJobQueue } from '@repo/durable-job-runtime';
import { env } from '@repo/utils/config/backend';
import {
  CODEGEN_JOBS_STREAM,
  JOB_DEDUPLICATE_SECONDS,
  PLAN_JOBS_STREAM,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  PREVIEW_JOBS_STREAM,
} from '@repo/utils/constants';

import type {
  CodegenJobPayload,
  PlanGenerateJobPayload,
  PreviewJobPayload,
} from '@repo/shared-types';
import type { JobQueueProducer } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export const planJobQueue: JobQueueProducer<PlanGenerateJobPayload> = new RedisStreamJobQueue({
  redisUrl: env.redisUrl,
  streamKey: PLAN_JOBS_STREAM,
  defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS,
});

export const codegenJobQueue: JobQueueProducer<CodegenJobPayload> = new RedisStreamJobQueue({
  redisUrl: env.redisUrl,
  streamKey: CODEGEN_JOBS_STREAM,
  defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS,
});

export const previewJobQueue: JobQueueProducer<PreviewJobPayload> = new RedisStreamJobQueue({
  redisUrl: env.redisUrl,
  streamKey: PREVIEW_JOBS_STREAM,
  defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
});
