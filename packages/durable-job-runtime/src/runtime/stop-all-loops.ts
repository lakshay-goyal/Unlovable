/**
 * Stops every loop concurrently on shutdown. A stop that rejects (or throws) is reported through
 * `onFailure` and never prevents the other loops from draining.
 */
/**
 * Stops every loop concurrently on shutdown. A stop that rejects (or throws) is reported through
 * `onFailure` and never prevents the other loops from draining.
 */
import type { StoppableLoop } from '@repo/shared-types/durable-job-runtime/runtime/stop-all-loops';

export async function stopAllLoops(
  loops: StoppableLoop[],
  onFailure: (name: string, error: unknown) => void
): Promise<void> {
  const results = await Promise.allSettled(loops.map(async (loop) => loop.stop()));
  results.forEach((result, index) => {
    if (result.status === 'rejected') onFailure(loops[index]!.name, result.reason);
  });
}
