/**
 * The plan reaper: fails plans a crashed worker left in progress forever.
 *
 * Every 60 s (see `start-maintenance.ts`) one pass fails plans that nobody has
 * updated for 15 min and publishes one plan `error` event per plan that moved,
 * so the client stops spinning and shows the error.
 */

import { PLAN_REAPER_WORKER_ID, STALE_PLAN_AFTER_MS, STALE_PLAN_MESSAGE } from '../config';

import type { PlanStreamEvent } from '@repo/config/plans';
import type { PipelineLogger } from '@repo/types/pipeline-runtime/index';
import type { Clock } from '@repo/types/pipeline-runtime/job-queue-types';
import type {
  FailedPlanRow,
  StalePlanRowsRepository,
} from '@repo/types/planOrchestrator/maintenance/stale-plan-rows.repository';

export class StalePlanReaper {
  constructor(
    private readonly dependencies: {
      repository: StalePlanRowsRepository;
      publishPlanEvent(event: PlanStreamEvent): Promise<void>;
      clock: Clock;
      log: PipelineLogger;
    }
  ) {}

  async runOneReaperPass(): Promise<{ plans: number }> {
    const { repository, clock, log } = this.dependencies;

    // Step 1: work out the cutoff.
    const now = clock.now();
    const updatedBefore = new Date(now.getTime() - STALE_PLAN_AFTER_MS);

    // Step 2: fail stale plans and publish one error event per plan that moved.
    const stalePlans = await repository.failStalePlans({
      updatedBefore,
      message: STALE_PLAN_MESSAGE,
    });
    for (const plan of stalePlans) {
      await this.publishPlanErrorSafely(plan, now.toISOString());
    }

    // Step 3: log the count (info only when something moved) and return it.
    const counts = { plans: stalePlans.length };
    log(counts.plans > 0 ? 'info' : 'debug', 'orchestrator.reaper.pass_completed', counts);
    return counts;
  }

  /**
   * The plan has already moved to failed, so a failed publish is logged and the
   * pass goes on: stopping would leave the other moved plans without their events.
   */
  private async publishPlanErrorSafely(plan: FailedPlanRow, createdAt: string): Promise<void> {
    try {
      await this.dependencies.publishPlanEvent({
        type: 'error',
        jobId: plan.jobId ?? '',
        planId: plan.planId,
        workerId: PLAN_REAPER_WORKER_ID,
        message: STALE_PLAN_MESSAGE,
        createdAt,
      });
    } catch (error) {
      this.dependencies.log('warn', 'orchestrator.event.publish_failed', {
        planId: plan.planId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
