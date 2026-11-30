/**
 * The codegen reaper: fails rows a crashed worker left in progress forever.
 *
 * Every 60 s (see `start-maintenance.ts`) one pass fails stale turns, the
 * code_generation rows behind them, stale legacy code_generation rows and
 * preview sessions stuck in `creating`, and publishes one event per row that
 * moved, so the client stops spinning and shows the error.
 */

/**
 * The codegen reaper: fails rows a crashed worker left in progress forever.
 *
 * Every 60 s (see `start-maintenance.ts`) one pass fails stale turns, the
 * code_generation rows behind them, stale legacy code_generation rows and
 * preview sessions stuck in `creating`, and publishes one event per row that
 * moved, so the client stops spinning and shows the error.
 */
/**
 * The codegen reaper: fails rows a crashed worker left in progress forever.
 *
 * Every 60 s (see `start-maintenance.ts`) one pass fails stale turns, the
 * code_generation rows behind them, stale legacy code_generation rows and
 * preview sessions stuck in `creating`, and publishes one event per row that
 * moved, so the client stops spinning and shows the error.
 */
/**
 * The codegen reaper: fails rows a crashed worker left in progress forever.
 *
 * Every 60 s (see `start-maintenance.ts`) one pass fails stale turns, the
 * code_generation rows behind them, stale legacy code_generation rows and
 * preview sessions stuck in `creating`, and publishes one event per row that
 * moved, so the client stops spinning and shows the error.
 */
import {
  PREVIEW_CREATION_STALE_MESSAGE,
  STALE_JOB_MESSAGE,
  STALE_LEGACY_CODE_GENERATION_AFTER_MS,
  STALE_PREVIEW_CREATION_AFTER_MS,
  STALE_TURN_AFTER_MS,
} from '../generation-events-gateway-config';

import {
  publishLegacyCodegenErrorSafely,
  publishProjectEventSafely,
} from './codegen-maintenance-events';

import type { CodegenReaperPassCounts } from '@repo/shared-types/code-generation-events-gateway/maintenance/stale-code-generation-recovery';
import type {
  StaleCodegenRowsRepository,
  StaleTurnRow,
} from '@repo/shared-types/code-generation-events-gateway/maintenance/stale-codegen-rows.repository';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type {
  Clock,
  JobEventStreamWriter,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class StaleCodeGenerationRecoveryTask {
  constructor(
    private readonly dependencies: {
      repository: StaleCodegenRowsRepository;
      eventWriter: JobEventStreamWriter;
      clock: Clock;
      log: PipelineLogger;
    }
  ) {}

  async runOneReaperPass(): Promise<CodegenReaperPassCounts> {
    const { repository, clock, log } = this.dependencies;

    // Step 1: work out the cutoffs from one "now", so the whole pass agrees on the time.
    const now = clock.now();
    const createdAt = now.toISOString();
    const turnCutoff = new Date(now.getTime() - STALE_TURN_AFTER_MS);
    const legacyCutoff = new Date(now.getTime() - STALE_LEGACY_CODE_GENERATION_AFTER_MS);
    const previewCutoff = new Date(now.getTime() - STALE_PREVIEW_CREATION_AFTER_MS);

    // Step 2: fail stale turns, then the code_generation row behind each create turn.
    const staleTurns = await repository.failStaleTurns({
      startedBefore: turnCutoff,
      queuedBefore: turnCutoff,
      message: STALE_JOB_MESSAGE,
    });
    for (const turnRow of staleTurns) {
      await this.publishTurnFailed(turnRow, createdAt);
      await this.failCodeGenerationBehindTurn(turnRow, createdAt);
    }

    // Step 3: fail legacy code_generation rows (no turn) that nobody updated for too long.
    const legacyRows = await repository.failStaleLegacyCodeGenerations({
      updatedBefore: legacyCutoff,
      message: STALE_JOB_MESSAGE,
    });
    for (const row of legacyRows) {
      await publishLegacyCodegenErrorSafely(this.dependencies, {
        row,
        message: STALE_JOB_MESSAGE,
        createdAt,
      });
    }

    // Step 4: fail preview sessions stuck in `creating`.
    const previewRows = await repository.failStalePreviewCreations({
      updatedBefore: previewCutoff,
      message: PREVIEW_CREATION_STALE_MESSAGE,
    });
    for (const row of previewRows) {
      await publishProjectEventSafely(this.dependencies, {
        type: 'preview_failed',
        projectId: row.projectId,
        revisionId: row.revisionId,
        message: PREVIEW_CREATION_STALE_MESSAGE,
        willRepair: false,
        createdAt,
      });
    }

    // Step 5: log the counts (info only when something moved) and return them.
    const counts = {
      turns: staleTurns.length,
      legacyCodeGenerations: legacyRows.length,
      previewSessions: previewRows.length,
    };
    const hasMovedRows = counts.turns + counts.legacyCodeGenerations + counts.previewSessions > 0;
    log(hasMovedRows ? 'info' : 'debug', 'codegen.orchestrator.reaper.pass_completed', counts);
    return counts;
  }

  private async publishTurnFailed(turnRow: StaleTurnRow, createdAt: string): Promise<void> {
    await publishProjectEventSafely(this.dependencies, {
      type: 'turn_failed',
      projectId: turnRow.projectId,
      turnId: turnRow.turnId,
      reason: 'stale_job',
      message: STALE_JOB_MESSAGE,
      createdAt,
    });
  }

  /**
   * A create turn has a code_generation row the legacy screens watch; fail it too.
   * Errors are logged with the turnId and swallowed: the turn already moved, so
   * stopping here would leave the other turns without their events for good.
   */
  private async failCodeGenerationBehindTurn(
    turnRow: StaleTurnRow,
    createdAt: string
  ): Promise<void> {
    if (!turnRow.codeGenerationId) return;
    try {
      const row = await this.dependencies.repository.failCodeGenerationIfActive({
        codeGenerationId: turnRow.codeGenerationId,
        message: STALE_JOB_MESSAGE,
      });
      if (!row) return;
      await publishLegacyCodegenErrorSafely(this.dependencies, {
        row,
        message: STALE_JOB_MESSAGE,
        createdAt,
      });
    } catch (error) {
      this.dependencies.log('warn', 'codegen.orchestrator.reaper.code_generation_failed', {
        turnId: turnRow.turnId,
        codeGenerationId: turnRow.codeGenerationId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
