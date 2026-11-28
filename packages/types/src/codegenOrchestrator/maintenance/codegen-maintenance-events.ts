import type { PipelineLogger } from '../../pipeline-runtime/index';
import type { JobEventStreamWriter } from '../../pipeline-runtime/job-queue-types';

export type PublishDependencies = { eventWriter: JobEventStreamWriter; log: PipelineLogger };
