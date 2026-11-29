/** Waits between worker polling attempts or Redis subscription retries. */
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Builds a human-readable worker label from its role and the first eight job-ID characters. */
export function createWorkerIdForJob(prefix: string, jobId: string) {
  return `${prefix}-${jobId.slice(0, 8)}`;
}
