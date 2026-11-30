import type { StreamMetadata } from '@repo/shared-types';
import type { StoredStream } from '@repo/shared-types/web/features/plan/components/plan-stream-details';

import { readPlanStreamSession, writePlanStreamSession } from '@/shared/stream/plan-stream-session';

export function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info('[plan-generation]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export function resolveStreamMetadata(
  jobId: string,
  initialStream?: StreamMetadata | null
): StoredStream | null {
  if (initialStream?.url) {
    writePlanStreamSession(jobId, initialStream);
    return initialStream;
  }

  return readPlanStreamSession(jobId);
}

export function getStatusLabel(status?: string): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Generating';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'assigned':
      return 'Assigned';
    case undefined:
    default:
      return 'Saved';
  }
}
