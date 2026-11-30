import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import { isUnfixableBuildError } from '../../../code-generation/sandbox/errors';

import { describeError } from './preview-error-message';

import type { TechStack } from '@repo/shared-types';
import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';

export class PreviewRepairScheduler {
  constructor(private readonly dependencies: PreviewProcessorDependencies) {}

  // Step 15: true when a repair turn was created and its codegen job enqueued.
  async tryStartRepairTurn(
    job: EnsureJob,
    targetRevisionId: string,
    errorText: string
  ): Promise<boolean> {
    const triggeredByTurnId = job.payload.triggeredByTurnId;
    const parent = triggeredByTurnId
      ? await this.dependencies.turnRepository.findTurnById(triggeredByTurnId)
      : null;
    if (!parent) return this.skipRepair(job, 'no_trigger');
    // HEAD came from another turn (a late job converged to it); that turn's own ensure repairs it.
    if (parent.resultRevisionId !== null && parent.resultRevisionId !== targetRevisionId) {
      return this.skipRepair(job, 'stale_trigger');
    }
    if (isUnfixableBuildError(errorText)) return this.skipRepair(job, 'unfixable');

    const parentAttempt = parent.kind === 'repair' ? parent.repairAttempt : 0;
    const repairAttempt = parentAttempt + 1;
    if (repairAttempt > this.dependencies.configuration.previewMaxRepairAttempts) {
      return this.skipRepair(job, 'limit');
    }

    const repairTurn = await this.dependencies.turnRepository.createRepairTurn({
      projectId: job.project.id,
      threadId: parent.threadId,
      userId: job.payload.userId,
      parentTurnId: parent.id,
      baseRevisionId: targetRevisionId,
      repairAttempt,
      errorText,
    });
    if (!repairTurn) return this.skipRepair(job, 'turn_active');

    try {
      await this.dependencies.codegenJobQueue.enqueueJob({
        jobId: repairTurn.jobId,
        payload: {
          kind: 'codegen.repair',
          projectId: job.project.id,
          threadId: parent.threadId,
          turnId: repairTurn.id,
          parentTurnId: parent.id,
          userId: job.payload.userId,
          baseRevisionId: targetRevisionId,
          repairAttempt,
          errorText,
          techStack: job.project.techStack as TechStack,
        },
      });
    } catch (error) {
      // The queued repair turn is failed later by the stale-turn reaper (spec 16).
      logGenerationPipelineEvent('error', 'codegen.preview.ensure.repair_enqueue_failed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        repairTurnId: repairTurn.id,
        error: describeError(error),
      });
      return false;
    }
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.repair_enqueued', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      repairTurnId: repairTurn.id,
      repairAttempt,
    });
    return true;
  }

  private skipRepair(
    job: EnsureJob,
    reason: 'limit' | 'unfixable' | 'no_trigger' | 'stale_trigger' | 'turn_active'
  ): false {
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.repair_skipped', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      reason,
    });
    return false;
  }
}
