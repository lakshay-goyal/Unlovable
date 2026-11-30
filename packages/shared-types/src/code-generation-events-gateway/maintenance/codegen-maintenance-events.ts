import type { PipelineLogger } from '../../durable-job-runtime/index';
import type { JobEventStreamWriter } from '../../durable-job-runtime/queue/job-queue-types';

export type PublishDependencies = { eventWriter: JobEventStreamWriter; log: PipelineLogger };
