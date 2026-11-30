/**
 * Database writers for the `codeGeneration` row lifecycle.
 *
 * A job moves running → completed/failed while its preview sandbox moves through
 * its own status column (creating → syncing → ready → …). These helpers are the
 * only place that mutates those columns, keeping the SQL out of the worker/runner
 * logic. `markCompleted` also offloads the XML artifact to S3 when configured.
 */

/**
 * Database writers for the `codeGeneration` row lifecycle.
 *
 * A job moves running → completed/failed while its preview sandbox moves through
 * its own status column (creating → syncing → ready → …). These helpers are the
 * only place that mutates those columns, keeping the SQL out of the worker/runner
 * logic. `markCompleted` also offloads the XML artifact to S3 when configured.
 */
/**
 * Database writers for the `codeGeneration` row lifecycle.
 *
 * A job moves running → completed/failed while its preview sandbox moves through
 * its own status column (creating → syncing → ready → …). These helpers are the
 * only place that mutates those columns, keeping the SQL out of the worker/runner
 * logic. `markCompleted` also offloads the XML artifact to S3 when configured.
 */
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

import type {
  CodeGenerationSandboxStatus,
  CodeGenerationWorkerJob,
} from '@repo/service-integrations/plans';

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
