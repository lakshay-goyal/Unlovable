/**
 * Database writers for the `codeGeneration` row lifecycle.
 *
 * A job moves running → completed/failed while its preview sandbox moves through
 * its own status column (creating → syncing → ready → …). These helpers are the
 * only place that mutates those columns, keeping the SQL out of the worker/runner
 * logic. `markCompleted` also offloads the XML artifact to S3 when configured.
 */

import { eq } from 'drizzle-orm';

import { db } from '@repo/database';
import { codeGeneration } from '@repo/database/schema';
import {
  buildArtifactS3Key,
  isS3ArtifactStorageConfigured,
  uploadArtifactXml,
} from '@repo/service-integrations/storage';

import { publishStageLog } from './events';

import type {
  CodeGenerationSandboxStatus,
  CodeGenerationWorkerJob,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/service-integrations/plans';

export async function markRunning(job: CodeGenerationWorkerJob) {
  await db
    .update(codeGeneration)
    .set({
      status: 'running',
      workerId: job.workerId,
      startedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

export async function markCompleted(
  job: CodeGenerationWorkerJob,
  artifactXml: string,
  files: GeneratedCodeFile[],
  actions: GeneratedCodeAction[]
) {
  let artifactS3Key: string | null = null;

  if (isS3ArtifactStorageConfigured()) {
    artifactS3Key = buildArtifactS3Key(job.userId, job.codeGenerationId);
    await uploadArtifactXml(artifactS3Key, artifactXml);
    await publishStageLog(job, {
      stage: 's3.artifact.uploaded',
      message: 'Persisted generated XML artifact to S3.',
      metadata: {
        key: artifactS3Key,
        characters: artifactXml.length,
      },
    });
  }

  await db
    .update(codeGeneration)
    .set({
      status: 'completed',
      artifactXml,
      artifactS3Key,
      files,
      actions,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

export async function markFailed(job: CodeGenerationWorkerJob, message: string) {
  await db
    .update(codeGeneration)
    .set({
      status: 'failed',
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

export async function updateSandboxState(
  job: CodeGenerationWorkerJob,
  input: {
    status: CodeGenerationSandboxStatus;
    sandboxId?: string | null;
    template?: string | null;
    previewUrl?: string | null;
    port?: number | null;
    errorMessage?: string | null;
    startedAt?: Date | null;
    readyAt?: Date | null;
  }
) {
  await db
    .update(codeGeneration)
    .set({
      sandboxStatus: input.status,
      ...(input.sandboxId !== undefined ? { sandboxId: input.sandboxId } : {}),
      ...(input.template !== undefined ? { sandboxTemplate: input.template } : {}),
      ...(input.previewUrl !== undefined ? { sandboxPreviewUrl: input.previewUrl } : {}),
      ...(input.port !== undefined ? { sandboxPort: input.port } : {}),
      ...(input.errorMessage !== undefined ? { sandboxErrorMessage: input.errorMessage } : {}),
      ...(input.startedAt !== undefined ? { sandboxStartedAt: input.startedAt } : {}),
      ...(input.readyAt !== undefined ? { sandboxReadyAt: input.readyAt } : {}),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

export async function updateSandboxControlState(
  codeGenerationId: string,
  input: {
    status?: CodeGenerationSandboxStatus;
    errorMessage?: string | null;
  } = {}
) {
  await db
    .update(codeGeneration)
    .set({
      ...(input.status ? { sandboxStatus: input.status } : {}),
      ...(input.errorMessage !== undefined ? { sandboxErrorMessage: input.errorMessage } : {}),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, codeGenerationId));
}
