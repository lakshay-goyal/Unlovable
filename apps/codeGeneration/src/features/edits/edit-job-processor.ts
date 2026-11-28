// Built by spec 07 of feature 001-architecture-revamp.
import type { JobHandlerContext } from '@repo/pipeline-runtime';
import { NotImplementedYetError, type CodegenEditJobPayload } from '@repo/types';

export async function processEditJob(
  _payload: CodegenEditJobPayload,
  _context: JobHandlerContext
): Promise<void> {
  throw new NotImplementedYetError('processEditJob', 'spec 07');
}
