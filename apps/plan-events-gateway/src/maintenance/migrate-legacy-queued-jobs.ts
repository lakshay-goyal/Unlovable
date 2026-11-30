/**
 * Boot-time drain of the old plan Redis lists.
 *
 * Before the durable job streams, the backend pushed plan requests onto
 * `plans:requests` and the router moved them to `plans:workers`. Items still
 * sitting there at deploy time would be stranded, so on every boot this drain
 * pops them all and enqueues each as a durable `plan.generate` job with the same
 * `jobId`. Called by `start-maintenance.ts`.
 */

/**
 * Boot-time drain of the old plan Redis lists.
 *
 * Before the durable job streams, the backend pushed plan requests onto
 * `plans:requests` and the router moved them to `plans:workers`. Items still
 * sitting there at deploy time would be stranded, so on every boot this drain
 * pops them all and enqueues each as a durable `plan.generate` job with the same
 * `jobId`. Called by `start-maintenance.ts`.
 */
/**
 * Boot-time drain of the old plan Redis lists.
 *
 * Before the durable job streams, the backend pushed plan requests onto
 * `plans:requests` and the router moved them to `plans:workers`. Items still
 * sitting there at deploy time would be stranded, so on every boot this drain
 * pops them all and enqueues each as a durable `plan.generate` job with the same
 * `jobId`. Called by `start-maintenance.ts`.
 */
/**
 * Boot-time drain of the old plan Redis lists.
 *
 * Before the durable job streams, the backend pushed plan requests onto
 * `plans:requests` and the router moved them to `plans:workers`. Items still
 * sitting there at deploy time would be stranded, so on every boot this drain
 * pops them all and enqueues each as a durable `plan.generate` job with the same
 * `jobId`. Called by `start-maintenance.ts`.
 */
import { PLAN_REQUEST_QUEUE, PLAN_WORKER_QUEUE } from '@repo/utils/constants';
import { LEGACY_POP_TIMEOUT_SECONDS } from '@repo/utils/constants/services/plan-events-gateway';
import { parsePlanJobPayload } from '@repo/validation-schemas';

import { LEGACY_DRAIN_MAX_ITEMS_PER_LIST } from '../generation-events-gateway-config';

import type {
  DrainPlanInput,
  LegacyPlanItem,
  PlanDrainResult,
  PopOutcome,
} from '@repo/shared-types/plan-events-gateway/maintenance/migrate-legacy-queued-jobs';

/** Wait at most one second on an empty list: an empty drain costs one short BLPOP per list. */

const DRAIN_ITEM_FAILED_STAGE = 'orchestrator.legacy_drain.item_failed';

export async function drainLegacyPlanLists(input: DrainPlanInput): Promise<PlanDrainResult> {
  const result: PlanDrainResult = { requeued: 0, failed: 0 };

  for (const queue of [PLAN_REQUEST_QUEUE, PLAN_WORKER_QUEUE]) {
    await drainOneList(input, queue, result);
  }

  input.log('info', 'orchestrator.legacy_drain.completed', result);
  return result;
}

/** Pops items from one list until it is empty, the reader breaks, or the safety cap is hit. */
async function drainOneList(
  input: DrainPlanInput,
  queue: string,
  result: PlanDrainResult
): Promise<void> {
  for (let popped = 0; popped < LEGACY_DRAIN_MAX_ITEMS_PER_LIST; popped += 1) {
    const outcome = await popOneItem(input, queue);
    if (outcome.kind === 'empty' || outcome.kind === 'reader_broken') return;
    if (outcome.kind === 'corrupt') {
      result.failed += 1;
      continue;
    }
    const isRequeued = await requeueLegacyPlanItem(input, queue, outcome.item);
    if (isRequeued) {
      result.requeued += 1;
    } else {
      result.failed += 1;
    }
  }
}

/**
 * A `SyntaxError` means one corrupt item (already off the list), so the drain keeps
 * going. Any other error (Redis down) stops this list after one log line, so boot
 * is never held up by thousands of failing pops.
 */
async function popOneItem(input: DrainPlanInput, queue: string): Promise<PopOutcome> {
  try {
    const item = await input.listReader.blockingPopJson<unknown>(queue, LEGACY_POP_TIMEOUT_SECONDS);
    if (item === null) return { kind: 'empty' };
    return { kind: 'item', item };
  } catch (error) {
    input.log('warn', DRAIN_ITEM_FAILED_STAGE, { queue, error: describeError(error) });
    if (error instanceof SyntaxError) return { kind: 'corrupt' };
    return { kind: 'reader_broken' };
  }
}

/**
 * Validates one item and enqueues it as a durable job. Returns false (and logs
 * `item_failed` with its ids) when the item is invalid or the enqueue fails;
 * the item is already off the list, so the reaper later fails the stuck plan row.
 */
async function requeueLegacyPlanItem(
  input: DrainPlanInput,
  queue: string,
  rawItem: unknown
): Promise<boolean> {
  const isObject = typeof rawItem === 'object' && rawItem !== null;
  const item: LegacyPlanItem = isObject ? (rawItem as LegacyPlanItem) : {};
  const jobId = typeof item.jobId === 'string' ? item.jobId : '';
  const planId = typeof item.planId === 'string' ? item.planId : '';
  try {
    if (jobId === '') throw new Error('The legacy plan item has no jobId.');
    // Only the job fields are copied; legacy extras (workerId, assignedAt) are dropped.
    const payload = parsePlanJobPayload({
      kind: 'plan.generate',
      planId: item.planId,
      userId: item.userId,
      prompt: item.prompt,
      techStack: item.techStack,
      mode: item.mode,
      createdAt: item.createdAt,
    });
    const enqueueResult = await input.planJobQueue.enqueueJob({ jobId, payload });
    input.log('info', 'orchestrator.legacy_drain.plan_requeued', {
      jobId,
      planId,
      status: enqueueResult.status,
    });
    return true;
  } catch (error) {
    input.log('warn', DRAIN_ITEM_FAILED_STAGE, {
      queue,
      jobId,
      planId,
      error: describeError(error),
    });
    return false;
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
