import type { JobHandlerContext } from '../../../durable-job-runtime/queue/job-queue-types';
import type {
  CodegenCreateJobPayload,
  CodegenEditJobPayload,
  CodegenRepairJobPayload,
} from '../../../projects';

export type CodegenJobProcessors = {
  processCreateJob(payload: CodegenCreateJobPayload, context: JobHandlerContext): Promise<void>;
  processEditJob(payload: CodegenEditJobPayload, context: JobHandlerContext): Promise<void>;
  processRepairJob(payload: CodegenRepairJobPayload, context: JobHandlerContext): Promise<void>;
};
