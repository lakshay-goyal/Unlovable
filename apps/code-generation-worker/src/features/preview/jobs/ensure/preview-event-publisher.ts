import type { CodeGenerationSandboxStatus, PreviewProgressStatus } from '@repo/shared-types';
import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';
export class PreviewEventPublisher {
  constructor(private readonly dependencies: PreviewProcessorDependencies) {}

  async publishPreviewReady(
    job: EnsureJob,
    targetRevisionId: string,
    previewUrl: string,
    legacyNote?: string
  ): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_ready',
      projectId: job.project.id,
      revisionId: targetRevisionId,
      sandboxId,
      previewUrl,
      createdAt: this.dependencies.clock.now().toISOString(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxReady({
      projectId: job.project.id,
      workerName: job.context.workerName,
      sandboxId,
      templateAlias: job.templateAlias,
      previewUrl,
      port: job.template.port,
      note: legacyNote,
    });
  }

  async publishPreviewFailed(
    job: EnsureJob,
    targetRevisionId: string,
    message: string,
    willRepair: boolean
  ): Promise<void> {
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_failed',
      projectId: job.project.id,
      revisionId: targetRevisionId,
      message,
      willRepair,
      createdAt: this.dependencies.clock.now().toISOString(),
    });
  }

  async publishPreviewStatus(
    job: EnsureJob,
    input: {
      status: PreviewProgressStatus;
      legacyStatus: CodeGenerationSandboxStatus;
      message: string;
      sandboxId: string | null;
    }
  ): Promise<void> {
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_status',
      projectId: job.project.id,
      revisionId: job.targetRevisionId,
      status: input.status,
      message: input.message,
      createdAt: this.dependencies.clock.now().toISOString(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxStatus({
      projectId: job.project.id,
      workerName: job.context.workerName,
      status: input.legacyStatus,
      message: input.message,
      sandboxId: input.sandboxId,
      templateAlias: job.templateAlias,
      port: null,
    });
  }

  private requireSandboxId(job: EnsureJob): string {
    if (!job.progress.sandboxId) {
      throw new Error(`The preview job for project ${job.project.id} has no sandbox yet.`);
    }
    return job.progress.sandboxId;
  }
}
