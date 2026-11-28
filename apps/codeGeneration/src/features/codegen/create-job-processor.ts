// Built by spec 06 of feature 001-architecture-revamp.
import type { JobHandlerContext } from '@repo/pipeline-runtime';
import { NotImplementedYetError, type CodegenCreateJobPayload } from '@repo/types';

export async function processCreateJob(
  _payload: CodegenCreateJobPayload,
  _context: JobHandlerContext
): Promise<void> {
  throw new NotImplementedYetError('processCreateJob', 'spec 06');
}
