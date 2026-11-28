// Built by spec 07 of feature 001-architecture-revamp.
import type { JobHandlerContext } from '@repo/pipeline-runtime';
import { NotImplementedYetError, type CodegenRepairJobPayload } from '@repo/types';

export async function processRepairJob(
  _payload: CodegenRepairJobPayload,
  _context: JobHandlerContext
): Promise<void> {
  throw new NotImplementedYetError('processRepairJob', 'spec 07');
}
