/**
 * Job handlers — the two units of work the worker loop dispatches to.
 *
 * `processJob` runs a fresh generation: stream code from OpenRouter while the
 * sandbox boots in parallel, parse + persist the artifact, then build + start the
 * preview. `processRestoreJob` rebuilds a preview for an already-completed
 * generation from its stored XML/files (no LLM call). `isRestoreJob` discriminates
 * the queue payload.
 */

import { eq } from 'drizzle-orm';

import { db } from '@repo/database';
import { codeGeneration, promptPlan } from '@repo/database/schema';
import { getCodegenPreviewTemplate } from '@repo/service-integrations/codegen-templates';
import {
  logGenerationPipelineEvent,
  type CodeGenerationRestoreWorkerJob,
  type CodeGenerationWorkerJob,
  type CodeGenerationWorkerQueueJob,
  type GeneratedCodeFile,
} from '@repo/service-integrations/plans';
import {
  downloadArtifactXml,
  isS3ArtifactStorageConfigured,
} from '@repo/service-integrations/storage';

import { parseCompletedActions } from './artifact-parser';
import { publishSafely, publishStageLog } from './events';
import { streamCodeGeneration } from './openrouter';
import { markCompleted, markRunning, updateSandboxState } from './repository';
import { SandboxPreviewRunner } from './sandbox-preview-runner';

export function isRestoreJob(
  job: CodeGenerationWorkerQueueJob
): job is CodeGenerationRestoreWorkerJob {
  return 'type' in job && job.type === 'restore';
}

async function loadStoredArtifactXml(record: {
  artifactXml?: string | null;
  artifactS3Key?: string | null;
}) {
  if (record.artifactS3Key && isS3ArtifactStorageConfigured()) {
    return downloadArtifactXml(record.artifactS3Key);
  }

  if (record.artifactXml) {
    return record.artifactXml;
  }

  throw new Error('No stored XML artifact is available for preview restore.');
}

export async function processRestoreJob(restoreJob: CodeGenerationRestoreWorkerJob) {
  const [record] = await db
    .select()
    .from(codeGeneration)
    .where(eq(codeGeneration.id, restoreJob.codeGenerationId))
    .limit(1);

  if (!record || record.userId !== restoreJob.userId) {
    throw new Error('Code generation record not found.');
  }

  if (record.status !== 'completed') {
    throw new Error('Only completed code generations can restore preview.');
  }

  const [plan] = await db
    .select()
    .from(promptPlan)
    .where(eq(promptPlan.id, record.planId))
    .limit(1);

  if (!plan || !record.jobId) {
    throw new Error('Plan context is unavailable for preview restore.');
  }

  const job: CodeGenerationWorkerJob = {
    jobId: record.jobId,
    codeGenerationId: record.id,
    planId: record.planId,
    userId: record.userId,
    prompt: plan.prompt,
    techStack: plan.techStack as CodeGenerationWorkerJob['techStack'],
    mode: plan.mode as CodeGenerationWorkerJob['mode'],
    generatedPlan: plan.generatedPlan as CodeGenerationWorkerJob['generatedPlan'],
    queryMeaning: plan.queryMeaning as CodeGenerationWorkerJob['queryMeaning'],
    createdAt: record.createdAt.toISOString(),
    workerId: restoreJob.workerId,
    assignedAt: restoreJob.assignedAt,
  };

  logGenerationPipelineEvent('info', 'codegen.worker.restore.start', {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
  });

  await publishStageLog(job, {
    stage: 'restore.preview.start',
    message: 'Restoring saved project preview from stored artifact.',
  });

  let files = Array.isArray(record.files) ? (record.files as GeneratedCodeFile[]) : [];

  if (!files.length) {
    const artifactXml = await loadStoredArtifactXml(record);
    const parsed = parseCompletedActions(artifactXml);
    files = parsed.files;
  }

  if (!files.length) {
    throw new Error('Stored project files are unavailable for preview restore.');
  }

  await updateSandboxState(job, {
    status: 'creating',
    sandboxId: null,
    template: null,
    previewUrl: null,
    port: null,
    errorMessage: null,
    startedAt: new Date(),
    readyAt: null,
  });

  const previewTemplate = getCodegenPreviewTemplate(job.techStack);
  const sandboxPreview = previewTemplate ? new SandboxPreviewRunner(job, previewTemplate) : null;

  if (!sandboxPreview) {
    await updateSandboxState(job, {
      status: 'unsupported',
      errorMessage: 'Preview is only available for React and Next.js projects.',
    });
    return;
  }

  try {
    await sandboxPreview.buildAndStart(files);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'E2B preview restore failed.';
    await sandboxPreview.fail(message);
    await publishStageLog(job, {
      stage: 'restore.preview.failed',
      level: 'error',
      message,
    });
    throw error;
  }

  await publishStageLog(job, {
    stage: 'restore.preview.completed',
    message: 'Restored saved project preview in a new E2B sandbox.',
    metadata: {
      files: files.length,
    },
  });
}

export async function processJob(job: CodeGenerationWorkerJob) {
  logGenerationPipelineEvent('info', 'codegen.worker.job.start', {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
  });
  await markRunning(job);
  await publishStageLog(job, {
    stage: 'worker.claimed',
    message: 'Code generation worker claimed the job.',
  });
  await publishSafely({
    type: 'claimed',
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    message: 'Worker started generating code.',
    createdAt: new Date().toISOString(),
  });

  const previewTemplate = getCodegenPreviewTemplate(job.techStack);
  let sandboxPreview = previewTemplate ? new SandboxPreviewRunner(job, previewTemplate) : null;

  if (!sandboxPreview) {
    await updateSandboxState(job, {
      status: 'unsupported',
      errorMessage: 'Preview is only available for React and Next.js projects.',
    });
    await publishSafely({
      type: 'sandbox_status',
      jobId: job.jobId,
      codeGenerationId: job.codeGenerationId,
      planId: job.planId,
      workerId: job.workerId,
      status: 'unsupported',
      message: 'Preview is only available for React and Next.js projects.',
      createdAt: new Date().toISOString(),
    });
  }

  const sandboxSetupPromise = sandboxPreview
    ? sandboxPreview.create().catch(async (error) => {
        const message = error instanceof Error ? error.message : 'Unable to create E2B sandbox.';
        await sandboxPreview?.fail(message);
        await publishStageLog(job, {
          stage: 'sandbox.create.failed',
          level: 'error',
          message,
        });
        sandboxPreview = null;
      })
    : Promise.resolve();

  const [artifactXml] = await Promise.all([
    streamCodeGeneration(job, sandboxPreview),
    sandboxSetupPromise,
  ]);
  await publishStageLog(job, {
    stage: 'xml.parse.start',
    message: 'Parsing completed XML artifact for persistence.',
    metadata: {
      characters: artifactXml.length,
    },
  });
  const { files, actions } = parseCompletedActions(artifactXml);

  if (files.length === 0) {
    await publishStageLog(job, {
      stage: 'xml.parse.empty_files',
      level: 'error',
      message: 'Completed XML did not contain any file actions.',
      metadata: {
        actions: actions.length,
      },
    });
    throw new Error('Code generation finished without any file actions.');
  }

  await markCompleted(job, artifactXml, files, actions);
  await publishStageLog(job, {
    stage: 'db.persist.completed',
    message: 'Persisted generated XML and parsed files.',
    metadata: {
      files: files.length,
      actions: actions.length,
    },
  });

  if (sandboxPreview) {
    try {
      await sandboxPreview.buildAndStart(files);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'E2B preview failed.';
      await sandboxPreview.fail(message);
      await publishStageLog(job, {
        stage: 'sandbox.failed',
        level: 'error',
        message,
      });
    }
  }

  await publishSafely({
    type: 'completed',
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    filesCount: files.length,
    actionsCount: actions.length,
    createdAt: new Date().toISOString(),
  });
}
