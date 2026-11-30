import { systemClock } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';

import { workerEventPublisher } from '../events/worker-event-publisher';
import { createE2bSandboxGateway } from '../preview/sandbox/e2b-sandbox-gateway';

import { presenceSessionRepository } from './presence-session-repository';
import { PreviewKeepAliveSweeper } from './preview-keepalive-sweeper';

import type { PreviewKeepAliveLoopDependencies } from '@repo/shared-types/code-generation-worker/features/preview-presence/preview-keepalive-loop';

/**
 * Runs the preview keep-alive sweep on a timer (spec 09), for the `presence` role.
 * One sweep at a time: a tick that fires while a sweep still runs is skipped.
 * `index.ts` calls startPreviewKeepAliveLoop / stopPreviewKeepAliveLoop.
 */

export class PreviewKeepAliveLoop {
  private intervalHandle: unknown = null;
  private currentSweep: Promise<void> | null = null;

  constructor(private readonly dependencies: PreviewKeepAliveLoopDependencies) {}

  start(): void {
    const setIntervalFunction = this.dependencies.setIntervalFunction ?? setInterval;
    this.intervalHandle = setIntervalFunction(
      () => void this.runTickUnlessBusy(),
      this.dependencies.intervalMs
    );
  }

  async stop(): Promise<void> {
    if (this.intervalHandle !== null) {
      const clearIntervalFunction =
        this.dependencies.clearIntervalFunction ??
        ((handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>));
      clearIntervalFunction(this.intervalHandle);
      this.intervalHandle = null;
    }
    await this.currentSweep;
  }

  private async runTickUnlessBusy(): Promise<void> {
    if (this.currentSweep) {
      logGenerationPipelineEvent('debug', 'codegen.presence.loop.tick_skipped', {});
      return;
    }
    this.currentSweep = this.runSweepAndLogFailure();
    try {
      await this.currentSweep;
    } finally {
      this.currentSweep = null;
    }
  }

  /** A failed sweep is logged and never rethrown, so the timer keeps going. */
  private async runSweepAndLogFailure(): Promise<void> {
    try {
      await this.dependencies.sweeper.runOneKeepAliveSweep();
    } catch (error) {
      logGenerationPipelineEvent('error', 'codegen.presence.sweep.failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

let loop: PreviewKeepAliveLoop | null = null;

// eslint-disable-next-line @typescript-eslint/require-await -- Preserve the asynchronous interface and reject synchronous implementation failures.
export async function startPreviewKeepAliveLoop(): Promise<void> {
  const sweeper = new PreviewKeepAliveSweeper({
    presenceRepository: presenceSessionRepository,
    sandboxGateway: createE2bSandboxGateway(),
    publishProjectEventSafely: workerEventPublisher.publishProjectEventSafely,
    clock: systemClock,
    configuration: serviceConfiguration,
  });
  loop = new PreviewKeepAliveLoop({
    sweeper,
    intervalMs: serviceConfiguration.previewKeepAliveIntervalMs,
  });
  logGenerationPipelineEvent('info', 'codegen.presence.loop.start', {
    intervalMs: serviceConfiguration.previewKeepAliveIntervalMs,
  });
  loop.start();
}

export async function stopPreviewKeepAliveLoop(): Promise<void> {
  await loop?.stop();
}
