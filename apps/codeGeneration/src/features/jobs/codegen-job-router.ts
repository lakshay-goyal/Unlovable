import {
  PermanentJobFailure,
  type JobEnvelope,
  type JobHandlerContext,
} from '@repo/pipeline-runtime';
import type {
  CodegenCreateJobPayload,
  CodegenEditJobPayload,
  CodegenJobPayload,
  CodegenRepairJobPayload,
} from '@repo/types';

import { processCreateJob } from '../codegen/create-job-processor';
import { processEditJob } from '../edits/edit-job-processor';
import { processRepairJob } from '../edits/repair-job-processor';

export type CodegenJobProcessors = {
  processCreateJob(payload: CodegenCreateJobPayload, context: JobHandlerContext): Promise<void>;
  processEditJob(payload: CodegenEditJobPayload, context: JobHandlerContext): Promise<void>;
  processRepairJob(payload: CodegenRepairJobPayload, context: JobHandlerContext): Promise<void>;
};

/** Sends each codegen job to the processor for its kind; an unknown kind can never succeed. */
export function createCodegenJobRouter(processors: CodegenJobProcessors) {
  return async (
    envelope: JobEnvelope<CodegenJobPayload>,
    context: JobHandlerContext
  ): Promise<void> => {
    const payload = envelope.payload;
    switch (payload.kind) {
      case 'codegen.create':
        return processors.processCreateJob(payload, context);
      case 'codegen.edit':
        return processors.processEditJob(payload, context);
      case 'codegen.repair':
        return processors.processRepairJob(payload, context);
      default: {
        const unknownKind = (payload as { kind?: unknown }).kind;
        throw new PermanentJobFailure(`Unknown codegen job kind "${String(unknownKind)}".`);
      }
    }
  };
}

export const routeCodegenJobToProcessor = createCodegenJobRouter({
  processCreateJob,
  processEditJob,
  processRepairJob,
});
