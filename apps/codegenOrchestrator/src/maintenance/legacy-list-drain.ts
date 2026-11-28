/**
 * Boot-time drain of the old codegen Redis lists.
 *
 * Before the durable job streams, the backend pushed codegen requests onto
 * `codegen:requests` and the router moved them to `codegen:workers`. Items still
 * sitting there at deploy time would be stranded, so on every boot this drain
 * pops them all: each referenced code_generation row is failed with a message
 * asking the user to approve again (legacy requests carry no project or turn),
 * and old restore requests are dropped. Called by `start-maintenance.ts`.
 */

import {
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_RESTORE_QUEUE,
  CODEGEN_WORKER_QUEUE,
} from '@repo/config/constants';
import type { JobEventStreamWriter, PipelineLogger } from '@repo/pipeline-runtime';
import { z } from 'zod';

import { LEGACY_DRAIN_MAX_ITEMS_PER_LIST, LEGACY_QUEUED_REQUEST_MESSAGE } from '../config';
import { publishLegacyCodegenErrorSafely } from './codegen-maintenance-events';
import type { StaleCodegenRowsRepository } from './stale-codegen-rows.repository';

/** The one method of `RedisJsonClient` the drain needs (BLPOP + JSON.parse). */
export type LegacyListReader = {
  blockingPopJson<TValue>(queue: string, timeoutSeconds?: number): Promise<TValue | null>;
};

/** Wait at most one second on an empty list: an empty drain costs one short BLPOP per list. */
const LEGACY_POP_TIMEOUT_SECONDS = 1;

const DRAIN_ITEM_FAILED_STAGE = 'codegen.orchestrator.legacy_drain.item_failed';

/** The one field the drain reads from a legacy item; other legacy fields are ignored. */
const legacyCodegenItemSchema = z.object({ codeGenerationId: z.string().min(1) }).passthrough();

type DrainCodegenInput = {
  listReader: LegacyListReader;
  repository: StaleCodegenRowsRepository;
  eventWriter: JobEventStreamWriter;
  log: PipelineLogger;
};

export type CodegenDrainResult = {
  failedRows: number;
  droppedRestores: number;
  /**
   * Items the drain could not handle: corrupt JSON, no `codeGenerationId`, or an
   * error while failing the row (for example Postgres down). Each one has an
   * `item_failed` log line with its queue and, when known, its codeGenerationId.
   */
  unreadable: number;
};

/** What happened to one popped item; `empty` means the list is drained. */
type PopOutcome =
  | { kind: 'empty' }
  | { kind: 'item'; item: unknown }
  | { kind: 'corrupt' }
  | {
      kind: 'reader_broken';
    };

export async function drainLegacyCodegenLists(
  input: DrainCodegenInput
): Promise<CodegenDrainResult> {
  const result: CodegenDrainResult = { failedRows: 0, droppedRestores: 0, unreadable: 0 };

  // Step 1: fail the rows behind every queued request (both the request and worker list).
  for (const queue of [CODEGEN_REQUEST_QUEUE, CODEGEN_WORKER_QUEUE]) {
    await drainOneList(input, queue, result, async (item) => {
      await failRowOfLegacyRequest(input, queue, item, result);
    });
  }

  // Step 2: drop old restore requests; the new preview manager restores on demand.
  await drainOneList(input, CODEGEN_RESTORE_QUEUE, result, async (item) => {
    input.log('info', 'codegen.orchestrator.legacy_drain.restore_dropped', {
      codeGenerationId: readCodeGenerationId(item) ?? undefined,
    });
    result.droppedRestores += 1;
  });

  input.log('info', 'codegen.orchestrator.legacy_drain.completed', result);
  return result;
}

/** Pops items from one list until it is empty, the reader breaks, or the safety cap is hit. */
async function drainOneList(
  input: DrainCodegenInput,
  queue: string,
  result: CodegenDrainResult,
  handleItem: (item: unknown) => Promise<void>
): Promise<void> {
  for (let popped = 0; popped < LEGACY_DRAIN_MAX_ITEMS_PER_LIST; popped += 1) {
    const outcome = await popOneItem(input, queue);
    if (outcome.kind === 'empty' || outcome.kind === 'reader_broken') return;
    if (outcome.kind === 'corrupt') {
      result.unreadable += 1;
      continue;
    }
    // Read the id before handling, so a failed item can still be traced to its row.
    const codeGenerationId = readCodeGenerationId(outcome.item) ?? undefined;
    try {
      await handleItem(outcome.item);
    } catch (error) {
      result.unreadable += 1;
      input.log('warn', DRAIN_ITEM_FAILED_STAGE, {
        queue,
        codeGenerationId,
        error: describeError(error),
      });
    }
  }
}

/**
 * A `SyntaxError` means one corrupt item (already off the list), so the drain keeps
 * going. Any other error (Redis down) stops this list after one log line, so boot
 * is never held up by thousands of failing pops.
 */
async function popOneItem(input: DrainCodegenInput, queue: string): Promise<PopOutcome> {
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

async function failRowOfLegacyRequest(
  input: DrainCodegenInput,
  queue: string,
  item: unknown,
  result: CodegenDrainResult
): Promise<void> {
  const codeGenerationId = readCodeGenerationId(item);
  if (!codeGenerationId) {
    result.unreadable += 1;
    input.log('warn', DRAIN_ITEM_FAILED_STAGE, { queue, reason: 'missing codeGenerationId' });
    return;
  }

  const row = await input.repository.failCodeGenerationIfActive({
    codeGenerationId,
    message: LEGACY_QUEUED_REQUEST_MESSAGE,
  });
  if (!row) return;

  result.failedRows += 1;
  await publishLegacyCodegenErrorSafely(input, {
    row,
    message: LEGACY_QUEUED_REQUEST_MESSAGE,
    createdAt: new Date().toISOString(),
  });
}

/** Returns the item's `codeGenerationId` when it is a non-empty string, else null. */
function readCodeGenerationId(item: unknown): string | null {
  const parsed = legacyCodegenItemSchema.safeParse(item);
  return parsed.success ? parsed.data.codeGenerationId : null;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
