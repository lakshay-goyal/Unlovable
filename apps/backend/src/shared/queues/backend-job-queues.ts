import {
  CODEGEN_JOBS_STREAM,
  JOB_DEDUPLICATE_SECONDS,
  PLAN_JOBS_STREAM,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  PREVIEW_JOBS_STREAM,
} from '@repo/config';
import { RedisStreamJobQueue } from '@repo/pipeline-runtime';

import { env } from '../../config/env';

import type { CodegenJobPayload, PlanGenerateJobPayload, PreviewJobPayload } from '@repo/types';
import type { JobQueueProducer } from '@repo/types/pipeline-runtime/job-queue-types';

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
