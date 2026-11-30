import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { buildPreviewLockKey } from '@repo/utils/constants';
import { PREVIEW_JOB_KEEPALIVE_INTERVAL_MS } from '@repo/utils/constants/generation/preview';

import { PreviewLockBusyError, PreviewLockLostError } from './preview-errors';

import type { RepeatingTimer } from '@repo/shared-types/code-generation-worker/features/preview/locking/job-keepalive-ticker';
import type {
  PreviewJobLockContract,
  PreviewJobLockDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/locking/preview-job-lock';
import type {
  JobHandlerContext,
  RedisLockHandle,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/**
 * The project preview lock a preview job holds while it runs, plus the keep-alive that every
 * 30 seconds extends the lock, the job lease and the sandbox timeout. Shared by the ensure and
 * stop processors so both follow the same rules (spec 08 R5, R16, R20).
 */

export class PreviewJobLock implements PreviewJobLockContract {
  private hasLostLock = false;
  private sandboxIdToKeepAlive: string | null = null;
  private readonly timer: RepeatingTimer;

  private constructor(
    private readonly handle: RedisLockHandle,
    private readonly input: {
      projectId: string;
      logStagePrefix: string;
      context: JobHandlerContext;
      dependencies: PreviewJobLockDependencies;
    }
  ) {
    this.timer = input.dependencies.createRepeatingTimer();
  }

  /** Takes the project lock and starts the keep-alive; throws `PreviewLockBusyError` when another worker holds it. */
  static async acquireOrThrow(input: {
    projectId: string;
    logStagePrefix: string;
    context: JobHandlerContext;
    dependencies: PreviewJobLockDependencies;
  }): Promise<PreviewJobLock> {
    const handle = await input.dependencies.lockProvider.acquireLock({
      lockKey: buildPreviewLockKey(input.projectId),
      ttlMs: input.dependencies.configuration.previewLockTtlMs,
    });
    if (!handle) {
      logGenerationPipelineEvent('info', `${input.logStagePrefix}.lock_busy`, {
        projectId: input.projectId,
        jobId: input.context.jobId,
      });
      throw new PreviewLockBusyError(input.projectId);
    }
    const lock = new PreviewJobLock(handle, input);
    lock.timer.start(() => lock.keepJobAlive(), PREVIEW_JOB_KEEPALIVE_INTERVAL_MS);
    return lock;
  }

  /** From now on each keep-alive tick also extends this sandbox's idle timeout. */
  keepSandboxAlive(sandboxId: string): void {
    this.sandboxIdToKeepAlive = sandboxId;
  }

  /** Call before every DB status write: a lost lock means another worker may own the preview now. */
  throwIfLockWasLost(): void {
    if (this.hasLostLock) throw new PreviewLockLostError(this.input.projectId);
  }

  /** Stops the keep-alive and frees the lock (only if it is still ours). */
  async release(): Promise<void> {
    this.timer.stop();
    try {
      await this.handle.release();
    } catch (error) {
      // The lock expires on its own after its TTL, so a failed release only delays the next job.
      logGenerationPipelineEvent('warn', `${this.input.logStagePrefix}.lock_release_failed`, {
        jobId: this.input.context.jobId,
        projectId: this.input.projectId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // Each step runs on its own: one failing call must not skip the other two (R16).
  private async keepJobAlive(): Promise<void> {
    const { dependencies, context } = this.input;
    // Step 1: the lock first, because losing it decides whether this job may finish. An extend
    // that throws (Redis timeout) cannot prove we still hold it, so it counts as lost.
    let isStillHeld: boolean;
    try {
      isStillHeld = await this.handle.extend(dependencies.configuration.previewLockTtlMs);
    } catch (error) {
      this.logKeepAliveStepFailed('lock_extend', error);
      isStillHeld = false;
    }
    if (!isStillHeld && !this.hasLostLock) {
      this.hasLostLock = true;
      logGenerationPipelineEvent('warn', `${this.input.logStagePrefix}.lock_lost`, {
        projectId: this.input.projectId,
        jobId: context.jobId,
      });
    }
    // Step 2: tell the queue this job is still alive, so it is not handed to another worker.
    try {
      await context.extendLease();
    } catch (error) {
      // The next tick tries again; the lease outlives several missed ticks.
      this.logKeepAliveStepFailed('lease_extend', error);
    }
    // Step 3: keep the sandbox from pausing while we are still working in it.
    if (this.sandboxIdToKeepAlive) {
      try {
        await dependencies.sandboxGateway.extendSandboxTimeout(
          this.sandboxIdToKeepAlive,
          dependencies.configuration.previewSandboxIdleTimeoutMs
        );
      } catch (error) {
        // The next tick tries again; the idle timeout outlives several missed ticks.
        this.logKeepAliveStepFailed('sandbox_timeout_extend', error);
      }
    }
  }

  private logKeepAliveStepFailed(step: string, error: unknown): void {
    logGenerationPipelineEvent('warn', `${this.input.logStagePrefix}.keepalive_step_failed`, {
      jobId: this.input.context.jobId,
      projectId: this.input.projectId,
      step,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
