import type { StoredStream } from '@repo/shared-types/web/features/plan/components/plan-stream-details';

import { parseStoredStream } from '@/features/plan/utils/stored-stream';

/**
 * Hands the plan stream credentials from the page that created the job to the plan
 * page. sessionStorage is per tab and dies with it, which matches the stream token's
 * short lifetime. Every access is guarded: storage can be blocked or full.
 */
function planStreamKey(jobId: string): string {
  return `plan-stream:${jobId}`;
}

export function readPlanStreamSession(jobId: string): StoredStream | null {
  try {
    return parseStoredStream(sessionStorage.getItem(planStreamKey(jobId)));
  } catch {
    return null;
  }
}

export function writePlanStreamSession(jobId: string, stream: StoredStream): void {
  try {
    sessionStorage.setItem(
      planStreamKey(jobId),
      JSON.stringify({ url: stream.url, token: stream.token, expiresAt: stream.expiresAt })
    );
  } catch {
    // The plan page then shows saved progress without a live stream.
  }
}

export function removePlanStreamSession(jobId: string): void {
  try {
    sessionStorage.removeItem(planStreamKey(jobId));
  } catch {
    // Nothing to clean up.
  }
}
