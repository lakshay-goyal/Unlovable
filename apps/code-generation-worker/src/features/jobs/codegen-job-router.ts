import { PermanentJobFailure } from '@repo/durable-job-runtime';

import { processCreateJob } from '../code-generation/create/create-job-processor';
import { processEditJob } from '../edits/edit-job-processor';
import { processRepairJob } from '../edits/repair-job-processor';

import type { CodegenJobPayload } from '@repo/shared-types';
import type { CodegenJobProcessors } from '@repo/shared-types/code-generation-worker/features/jobs/codegen-job-router';
import type {
  JobEnvelope,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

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
