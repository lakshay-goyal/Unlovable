/** Waits between worker polling attempts or Redis subscription retries. */
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
