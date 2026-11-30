import { LEGACY_READY_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import type { PreviewSessionRepository } from './preview-session-repository';
import type { CodeGenerationSandboxStatus, CodeGenerationStreamEvent } from '@repo/shared-types';
import type {
  LegacyCodegenPreviewMirrorContract,
  LegacyRow,
} from '@repo/shared-types/code-generation-worker/features/preview/sessions/legacy-codegen-preview-mirror';
import type { Clock } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/**
 * Mirrors preview progress onto the project's legacy `code_generation` row and its legacy
 * event stream, so the current web playground keeps working. Projects without a row are skipped.
 */

export class LegacyCodegenPreviewMirror implements LegacyCodegenPreviewMirrorContract {
  private readonly sessionRepository: PreviewSessionRepository;
  private readonly publishLegacyCodegenEventSafely: (
    event: CodeGenerationStreamEvent
  ) => Promise<void>;
  private readonly clock: Clock;

  constructor(dependencies: {
    sessionRepository: PreviewSessionRepository;
    publishLegacyCodegenEventSafely: (event: CodeGenerationStreamEvent) => Promise<void>;
    clock: Clock;
  }) {
    this.sessionRepository = dependencies.sessionRepository;
    this.publishLegacyCodegenEventSafely = dependencies.publishLegacyCodegenEventSafely;
    this.clock = dependencies.clock;
  }

  async mirrorSandboxStatus(input: {
    projectId: string;
    workerName: string;
    status: CodeGenerationSandboxStatus;
    message: string;
    sandboxId: string | null;
    templateAlias: string | null;
    port: number | null;
  }): Promise<void> {
    // Step 1: only projects that came from the legacy flow have a row to mirror onto.
    const row = await this.sessionRepository.findLatestCodeGenerationForProject(input.projectId);
    if (!row) return;
    const now = this.clock.now();

    // Step 2: update the row's sandbox columns.
    await this.sessionRepository.updateLegacyCodeGenerationSandboxColumns({
      codeGenerationId: row.id,
      status: input.status,
      sandboxId: input.sandboxId,
      templateAlias: input.templateAlias,
      ...(input.port !== null ? { port: input.port } : {}),
      now,
    });

    // Step 3: publish the legacy event.
    await this.publishLegacyCodegenEventSafely(this.buildStatusEvent(row, input, now));
  }

  async mirrorSandboxReady(input: {
    projectId: string;
    workerName: string;
    sandboxId: string;
    templateAlias: string;
    previewUrl: string;
    port: number;
    note?: string;
  }): Promise<void> {
    const row = await this.sessionRepository.findLatestCodeGenerationForProject(input.projectId);
    if (!row) return;
    const now = this.clock.now();

    await this.sessionRepository.updateLegacyCodeGenerationSandboxColumns({
      codeGenerationId: row.id,
      status: 'ready',
      sandboxId: input.sandboxId,
      templateAlias: input.templateAlias,
      previewUrl: input.previewUrl,
      port: input.port,
      errorMessage: null,
      readyAt: now,
      now,
    });

    // The legacy playground expects `sandbox_status ready` right before `sandbox_ready`.
    await this.publishLegacyCodegenEventSafely(
      this.buildStatusEvent(
        row,
        { ...input, status: 'ready', message: input.note ?? LEGACY_READY_MESSAGE },
        now
      )
    );
    await this.publishLegacyCodegenEventSafely({
      type: 'sandbox_ready',
      jobId: row.jobId ?? '',
      codeGenerationId: row.id,
      planId: row.planId,
      workerId: input.workerName,
      sandboxId: input.sandboxId,
      template: input.templateAlias,
      previewUrl: input.previewUrl,
      port: input.port,
      createdAt: now.toISOString(),
    });
  }

  async mirrorSandboxError(input: {
    projectId: string;
    workerName: string;
    sandboxId: string | null;
    templateAlias: string | null;
    message: string;
  }): Promise<void> {
    const row = await this.sessionRepository.findLatestCodeGenerationForProject(input.projectId);
    if (!row) return;
    const now = this.clock.now();

    await this.sessionRepository.updateLegacyCodeGenerationSandboxColumns({
      codeGenerationId: row.id,
      status: 'failed',
      sandboxId: input.sandboxId,
      templateAlias: input.templateAlias,
      errorMessage: input.message,
      now,
    });

    await this.publishLegacyCodegenEventSafely({
      type: 'sandbox_error',
      jobId: row.jobId ?? '',
      codeGenerationId: row.id,
      planId: row.planId,
      workerId: input.workerName,
      ...(input.sandboxId !== null ? { sandboxId: input.sandboxId } : {}),
      ...(input.templateAlias !== null ? { template: input.templateAlias } : {}),
      message: input.message,
      createdAt: now.toISOString(),
    });
  }

  private buildStatusEvent(
    row: LegacyRow,
    input: {
      workerName: string;
      status: CodeGenerationSandboxStatus;
      message: string;
      sandboxId: string | null;
      templateAlias: string | null;
      port: number | null;
      previewUrl?: string;
    },
    now: Date
  ): CodeGenerationStreamEvent {
    return {
      type: 'sandbox_status',
      jobId: row.jobId ?? '',
      codeGenerationId: row.id,
      planId: row.planId,
      workerId: input.workerName,
      status: input.status,
      ...(input.sandboxId !== null ? { sandboxId: input.sandboxId } : {}),
      ...(input.templateAlias !== null ? { template: input.templateAlias } : {}),
      ...(input.previewUrl !== undefined ? { previewUrl: input.previewUrl } : {}),
      ...(input.port !== null ? { port: input.port } : {}),
      message: input.message,
      createdAt: now.toISOString(),
    };
  }
}
