import { CODEGEN_EVENTS_CHANNEL, CODEGEN_RESTORE_QUEUE, CODEGEN_WORKER_QUEUE } from '@repo/config';
import {
  logPlanProcess,
  verifyCodeGenerationSandboxControlToken,
  type CodeGenerationSandboxStatus,
  type CodeGenerationStreamEvent,
  type CodeGenerationRestoreWorkerJob,
  type CodeGenerationWorkerJob,
  type CodeGenerationWorkerQueueJob,
  type GeneratedCodeAction,
  type GeneratedCodeFile,
} from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';
import {
  getCodegenPreviewTemplate,
  getCodegenPreviewTemplateAlias,
  type CodegenPreviewTemplate,
} from '@repo/config/codegen-templates';
import {
  buildArtifactS3Key,
  downloadArtifactXml,
  isS3ArtifactStorageConfigured,
  uploadArtifactXml,
} from '@repo/config/storage';
import { db } from '@repo/db';
import { codeGeneration, promptPlan } from '@repo/db/schema';
import { sleep } from '@repo/pipeline-runtime';
import { eq } from 'drizzle-orm';
import { Sandbox, SandboxNotFoundError } from 'e2b';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ArtifactMetadataParser,
  getLanguageFromPath,
  parseCompletedActions,
} from './artifact-parser';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
let workerClient = redisJsonClient(redisUrl);
let eventClient = redisJsonClient(redisUrl);
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const defaultCodegenModel = 'moonshotai/kimi-k2.5';
const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions';
const sandboxRequestTimeoutMs = Number(process.env.E2B_REQUEST_TIMEOUT_MS ?? 120_000);
const sandboxCommandTimeoutMs = Number(process.env.E2B_COMMAND_TIMEOUT_MS ?? 120_000);
const sandboxInstallTimeoutMs = Number(process.env.E2B_INSTALL_TIMEOUT_MS ?? 180_000);
const sandboxBuildTimeoutMs = Number(process.env.E2B_BUILD_TIMEOUT_MS ?? 240_000);
const sandboxStartTimeoutMs = Number(process.env.E2B_START_TIMEOUT_MS ?? 180_000);
const sandboxInitialTimeoutMs = Number(process.env.E2B_SANDBOX_INITIAL_TIMEOUT_MS ?? 900_000);
const sandboxHeartbeatTimeoutMs = Number(process.env.E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS ?? 180_000);
// Server-side keepalive cadence used while building (no browser client attached
// to send heartbeats). Must be well under the sandbox timeout.
const sandboxKeepAliveIntervalMs = Number(process.env.E2B_SANDBOX_HEARTBEAT_INTERVAL_MS ?? 30_000);
// Max codegen repair passes for a failing production build (compile/type/import
// errors only — OOM/SIGKILL/sandbox-loss are not code-fixable and are skipped).
const sandboxBuildRepairAttempts = Number(process.env.CODEGEN_BUILD_REPAIR_ATTEMPTS ?? 2);
// Char budget for the build error + files bundled into a repair re-prompt.
const buildRepairErrorChars = Number(process.env.CODEGEN_BUILD_REPAIR_ERROR_CHARS ?? 6_000);
const buildRepairFilesChars = Number(process.env.CODEGEN_BUILD_REPAIR_FILES_CHARS ?? 60_000);
// Max dev-server stderr lines republished per (re)start. A panicking app logs on
// every request; without a cap the SSE/Redis fan-out floods and rotates logs.
const startStderrPublishCap = Number(process.env.CODEGEN_START_STDERR_PUBLISH_CAP ?? 50);

/** Flatten an e2b command failure (message + stderr/stdout) into one string. */
function buildErrorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { message?: string; stderr?: string; stdout?: string };
    const text = [e.message, e.stderr, e.stdout].filter(Boolean).join('\n').trim();
    if (text) {
      return text.slice(-buildRepairErrorChars);
    }
  }
  return error instanceof Error ? error.message : 'Build failed.';
}

/**
 * True when a build failure is an infra/resource problem (OOM, SIGKILL, lost
 * sandbox), not a code error — re-prompting codegen cannot fix these.
 */
function isUnfixableBuildError(message: string): boolean {
  return /signal:\s*killed|SIGKILL|Forced quit|out of memory|heap out of memory|JavaScript heap|\bKilled\b|Sandbox\s+\S+\s+not found/i.test(
    message
  );
}
const sandboxControlPort = Number(process.env.CODEGENERATION_CONTROL_PORT ?? 3005);
const sandboxControlAllowedOrigins = (
  process.env.CODEGENERATION_ALLOWED_ORIGINS ??
  process.env.BACKEND_ALLOWED_ORIGINS ??
  'http://localhost:3001,http://127.0.0.1:3001'
)
  .split(',')
  .map((origin: string) => origin.trim())
  .filter(Boolean);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const starterRootCandidates = [
  path.resolve(process.cwd(), '../../unlovable/starters'),
  path.resolve(process.cwd(), 'unlovable/starters'),
  path.resolve(moduleDir, '../../../unlovable/starters'),
  path.resolve(moduleDir, '../../../../../unlovable/starters'),
];
const skippedStarterDirectories = new Set(['.git', '.next', 'dist', 'node_modules', 'out']);
const skippedStarterExtensions = new Set([
  '.avif',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.png',
  '.webp',
]);

async function publish(event: CodeGenerationStreamEvent) {
  await eventClient.publishJson(CODEGEN_EVENTS_CHANNEL, event);
}

async function publishSafely(event: CodeGenerationStreamEvent) {
  try {
    await publish(event);
  } catch (error) {
    logPlanProcess('error', 'codegen.worker.event.publish.failed', {
      jobId: event.jobId,
      codeGenerationId: event.codeGenerationId,
      eventType: event.type,
      error: error instanceof Error ? error.message : 'Unknown Redis error',
    });
    eventClient.disconnect();
    eventClient = redisJsonClient(redisUrl);
  }
}

async function publishStageLog(
  job: CodeGenerationWorkerJob,
  input: {
    stage: string;
    level?: 'debug' | 'info' | 'warn' | 'error';
    message: string;
    metadata?: Record<string, string | number | boolean | null>;
  }
) {
  logPlanProcess(input.level ?? 'info', `codegen.${input.stage}`, {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
    // Persist the message to the worker log too (previously only streamed over
    // SSE), so build/install stderr is recoverable for post-mortem debugging.
    ...(input.message ? { message: input.message.slice(-1_000) } : {}),
    ...(input.metadata ?? {}),
  });
  await publishSafely({
    type: 'stage_log',
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    stage: input.stage,
    level: input.level ?? 'info',
    message: input.message,
    metadata: input.metadata,
    createdAt: new Date().toISOString(),
  });
}

async function markRunning(job: CodeGenerationWorkerJob) {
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

async function markCompleted(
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

async function markFailed(job: CodeGenerationWorkerJob, message: string) {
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

async function updateSandboxState(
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

async function updateSandboxControlState(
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

function getCorsHeaders(request: Request) {
  const origin = request.headers.get('origin');
  const allowOrigin =
    origin &&
    (sandboxControlAllowedOrigins.includes('*') || sandboxControlAllowedOrigins.includes(origin))
      ? origin
      : (sandboxControlAllowedOrigins[0] ?? 'http://localhost:3001');

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json',
  };
}

function jsonResponse(request: Request, status: number, data: Record<string, unknown>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: getCorsHeaders(request),
  });
}

async function readSandboxControlRequest(request: Request) {
  const url = new URL(request.url);
  const authHeader = request.headers.get('authorization');
  let token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
  let codeGenerationId = url.searchParams.get('codeGenerationId') ?? '';

  if (!token || !codeGenerationId) {
    const body = await request.text().catch(() => '');

    if (body) {
      try {
        const parsed = JSON.parse(body) as {
          token?: unknown;
          codeGenerationId?: unknown;
        };
        if (!token && typeof parsed.token === 'string') {
          token = parsed.token;
        }
        if (!codeGenerationId && typeof parsed.codeGenerationId === 'string') {
          codeGenerationId = parsed.codeGenerationId;
        }
      } catch {
        if (!token) {
          token = body.trim();
        }
      }
    }
  }

  return { token, codeGenerationId };
}

type ControlledSandbox =
  | {
      error: Response;
    }
  | {
      payload: NonNullable<ReturnType<typeof verifyCodeGenerationSandboxControlToken>>;
      record: typeof codeGeneration.$inferSelect;
    };

async function getControlledSandbox(request: Request): Promise<ControlledSandbox> {
  const { token, codeGenerationId } = await readSandboxControlRequest(request);

  if (!token || !codeGenerationId) {
    return {
      error: jsonResponse(request, 400, {
        success: false,
        message: 'Sandbox control token and code generation ID are required.',
      }),
    };
  }

  const payload = verifyCodeGenerationSandboxControlToken(token, {
    codeGenerationId,
  });

  if (!payload) {
    return {
      error: jsonResponse(request, 401, {
        success: false,
        message: 'Invalid or expired sandbox control token.',
      }),
    };
  }

  const [record] = await db
    .select()
    .from(codeGeneration)
    .where(eq(codeGeneration.id, payload.codeGenerationId))
    .limit(1);

  if (!record) {
    return {
      error: jsonResponse(request, 404, {
        success: false,
        message: 'Code generation not found.',
      }),
    };
  }

  if (
    record.userId !== payload.userId ||
    record.planId !== payload.planId ||
    record.jobId !== payload.jobId
  ) {
    return {
      error: jsonResponse(request, 401, {
        success: false,
        message: 'Sandbox control token does not match this code generation.',
      }),
    };
  }

  return { payload, record };
}

async function handleSandboxHeartbeat(request: Request) {
  const controlled = await getControlledSandbox(request);

  if ('error' in controlled) {
    return controlled.error;
  }

  const { record } = controlled;

  if (!record.sandboxId) {
    return jsonResponse(request, 400, {
      success: false,
      message: 'Code generation does not have a sandbox yet.',
    });
  }

  if (record.sandboxStatus === 'stopped') {
    return jsonResponse(request, 200, {
      success: true,
      sandboxId: record.sandboxId,
      stopped: true,
      timeoutMs: sandboxHeartbeatTimeoutMs,
    });
  }

  try {
    await Sandbox.setTimeout(record.sandboxId, sandboxHeartbeatTimeoutMs, {
      requestTimeoutMs: 30_000,
    });
    await updateSandboxControlState(record.id, {
      errorMessage: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to extend E2B sandbox.';
    await updateSandboxControlState(record.id, {
      status: 'failed',
      errorMessage: message,
    });

    if (error instanceof SandboxNotFoundError) {
      return jsonResponse(request, 404, {
        success: false,
        message: 'Sandbox was not found or already timed out.',
      });
    }

    throw error;
  }

  return jsonResponse(request, 200, {
    success: true,
    sandboxId: record.sandboxId,
    timeoutMs: sandboxHeartbeatTimeoutMs,
  });
}

async function handleSandboxStop(request: Request) {
  const controlled = await getControlledSandbox(request);

  if ('error' in controlled) {
    return controlled.error;
  }

  const { record } = controlled;

  if (!record.sandboxId) {
    return jsonResponse(request, 200, {
      success: true,
      stopped: true,
    });
  }

  try {
    await Sandbox.kill(record.sandboxId, {
      requestTimeoutMs: 30_000,
    });
  } catch (error) {
    if (!(error instanceof SandboxNotFoundError)) {
      const message = error instanceof Error ? error.message : 'Unable to stop E2B sandbox.';
      await updateSandboxControlState(record.id, {
        status: 'failed',
        errorMessage: message,
      });
      throw error;
    }
  }

  await updateSandboxControlState(record.id, {
    status: 'stopped',
    errorMessage: null,
  });

  return jsonResponse(request, 200, {
    success: true,
    stopped: true,
    sandboxId: record.sandboxId,
  });
}

function startSandboxControlServer() {
  Bun.serve({
    port: sandboxControlPort,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: getCorsHeaders(request),
        });
      }

      try {
        if (request.method === 'POST' && url.pathname === '/sandbox/heartbeat') {
          return await handleSandboxHeartbeat(request);
        }

        if (request.method === 'POST' && url.pathname === '/sandbox/stop') {
          return await handleSandboxStop(request);
        }

        return jsonResponse(request, 404, {
          success: false,
          message: 'Sandbox control route not found.',
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Sandbox control failed.';
        logPlanProcess('error', 'codegen.sandbox.control.failed', {
          path: url.pathname,
          error: message,
        });
        return jsonResponse(request, 500, {
          success: false,
          message,
        });
      }
    },
  });

  logPlanProcess('info', 'codegen.sandbox.control.start', {
    port: sandboxControlPort,
  });
}

function getSandboxPreviewUrl(sandbox: Sandbox, port: number) {
  return `https://${sandbox.getHost(port)}`;
}

function getSandboxTemplateAlias(template: CodegenPreviewTemplate) {
  const envOverride =
    template.kind === 'vite' ? process.env.E2B_VITE_TEMPLATE : process.env.E2B_NEXT_TEMPLATE;

  return envOverride ?? getCodegenPreviewTemplateAlias(template);
}

function sanitizeGeneratedFilePath(filePath: string) {
  const normalized = path.posix.normalize(filePath.replaceAll('\\', '/'));

  if (
    !normalized ||
    normalized === '.' ||
    path.posix.isAbsolute(normalized) ||
    normalized.startsWith('../') ||
    normalized === '..' ||
    normalized.includes('/../')
  ) {
    return null;
  }

  const segments = normalized.split('/');
  const blockedSegments = new Set(['node_modules', '.git', 'dist', '.next']);

  if (segments.some((segment) => blockedSegments.has(segment))) {
    return null;
  }

  return normalized;
}

async function pathExists(inputPath: string) {
  try {
    await readdir(inputPath);
    return true;
  } catch {
    return false;
  }
}

async function getStarterRoot(template: CodegenPreviewTemplate) {
  for (const rootCandidate of starterRootCandidates) {
    const starterRoot = path.join(rootCandidate, template.starterName);

    if (await pathExists(starterRoot)) {
      return starterRoot;
    }
  }

  return null;
}

async function readStarterFiles(root: string, current = root): Promise<GeneratedCodeFile[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith('.') || entry.name === '.gitignore')
      .filter((entry) => !entry.isDirectory() || !skippedStarterDirectories.has(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(async (entry) => {
        const absolutePath = path.join(current, entry.name);

        if (entry.isDirectory()) {
          return readStarterFiles(root, absolutePath);
        }

        const extension = path.extname(entry.name).toLowerCase();

        if (skippedStarterExtensions.has(extension)) {
          return [];
        }

        const relativePath = path.relative(root, absolutePath).split(path.sep).join('/');

        return [
          {
            path: relativePath,
            content: await readFile(absolutePath, 'utf8'),
            language: getLanguageFromPath(relativePath),
          },
        ];
      })
  );

  return files.flat();
}

async function getStarterFiles(template: CodegenPreviewTemplate) {
  const starterRoot = await getStarterRoot(template);

  if (!starterRoot) {
    return [];
  }

  return readStarterFiles(starterRoot);
}

function isStarterInfrastructureFile(file: GeneratedCodeFile) {
  return (
    file.path.startsWith('components/ui/') ||
    file.path.startsWith('hooks/') ||
    file.path === 'components.json' ||
    file.path === 'lib/utils.ts' ||
    file.path === 'tsconfig.json'
  );
}

function mergePackageJsonDependencies(
  generatedPackage: GeneratedCodeFile,
  starterPackage: GeneratedCodeFile
) {
  try {
    const generated = JSON.parse(generatedPackage.content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const starter = JSON.parse(starterPackage.content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    return {
      ...generatedPackage,
      content: `${JSON.stringify(
        {
          ...generated,
          dependencies: {
            ...(starter.dependencies ?? {}),
            ...(generated.dependencies ?? {}),
          },
          devDependencies: {
            ...(starter.devDependencies ?? {}),
            ...(generated.devDependencies ?? {}),
          },
        },
        null,
        2
      )}\n`,
    };
  } catch {
    return generatedPackage;
  }
}

const sandboxIncrementalSyncIntervalMs = Number(
  process.env.E2B_INCREMENTAL_SYNC_INTERVAL_MS ?? 2_000
);

class SandboxPreviewRunner {
  private sandbox: Sandbox | null = null;
  private readonly writtenFiles = new Map<string, string>();
  private hasSyncedStarter = false;
  private pendingXml: string | null = null;
  private lastIncrementalSyncAt = 0;
  /** Last non-fatal production build error, surfaced after a successful preview. */
  private lastBuildError: string | null = null;
  /** Rolling buffer of the dev-server stderr, used to drive the repair loop. */
  private startStderr = '';
  readonly templateAlias: string;

  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly template: CodegenPreviewTemplate
  ) {
    this.templateAlias = getSandboxTemplateAlias(template);
  }

  get sandboxId() {
    return this.sandbox?.sandboxId;
  }

  async markStatus(
    status: CodeGenerationSandboxStatus,
    message: string,
    input: {
      previewUrl?: string;
      errorMessage?: string;
      readyAt?: Date;
    } = {}
  ) {
    await updateSandboxState(this.job, {
      status,
      sandboxId: this.sandbox?.sandboxId ?? null,
      template: this.templateAlias,
      port: this.template.port,
      previewUrl: 'previewUrl' in input ? (input.previewUrl ?? null) : undefined,
      errorMessage: 'errorMessage' in input ? (input.errorMessage ?? null) : undefined,
      startedAt: status === 'creating' ? new Date() : undefined,
      readyAt: 'readyAt' in input ? (input.readyAt ?? null) : undefined,
    });

    await publishSafely({
      type: 'sandbox_status',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      status,
      sandboxId: this.sandbox?.sandboxId,
      template: this.templateAlias,
      previewUrl: input.previewUrl,
      port: this.template.port,
      message,
      createdAt: new Date().toISOString(),
    });
  }

  async create() {
    await this.markStatus('creating', 'Creating E2B preview sandbox.');
    this.sandbox = await Sandbox.create(this.templateAlias, {
      metadata: {
        app: 'unlovable',
        jobId: this.job.jobId,
        codeGenerationId: this.job.codeGenerationId,
        planId: this.job.planId,
        template: this.templateAlias,
      },
      secure: false,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs: sandboxInitialTimeoutMs,
    });
    await this.markStatus('syncing', 'E2B sandbox created; syncing starter files.');
    await this.syncStarterFiles();

    if (this.pendingXml) {
      const pendingXml = this.pendingXml;
      this.pendingXml = null;
      await this.syncXml(pendingXml);
    }
  }

  private async syncStarterFiles() {
    if (!this.sandbox || this.hasSyncedStarter) {
      return;
    }

    const starterFiles = await getStarterFiles(this.template);
    this.hasSyncedStarter = true;

    if (!starterFiles.length) {
      await publishStageLog(this.job, {
        stage: 'sandbox.starter_sync.skipped',
        level: 'warn',
        message: 'Starter files were not found locally; relying on the E2B template contents.',
        metadata: {
          starter: this.template.starterName,
          template: this.templateAlias,
        },
      });
      return;
    }

    await this.syncFiles(starterFiles, 'starter');
    await publishStageLog(this.job, {
      stage: 'sandbox.starter_sync.completed',
      message: 'Synced local starter files into the E2B sandbox.',
      metadata: {
        files: starterFiles.length,
        starter: this.template.starterName,
        template: this.templateAlias,
      },
    });
  }

  private async restoreStarterInfrastructure() {
    if (!this.sandbox) {
      return;
    }

    const infrastructureFiles = (await getStarterFiles(this.template)).filter(
      isStarterInfrastructureFile
    );

    if (!infrastructureFiles.length) {
      return;
    }

    await this.syncFiles(infrastructureFiles, 'starter');
    await publishStageLog(this.job, {
      stage: 'sandbox.starter_infrastructure_restored',
      message: 'Restored starter shadcn infrastructure before building.',
      metadata: {
        files: infrastructureFiles.length,
        starter: this.template.starterName,
      },
    });
  }

  private async prepareGeneratedFilesForBuild(files: GeneratedCodeFile[]) {
    const starterPackage = (await getStarterFiles(this.template)).find(
      (file) => file.path === 'package.json'
    );

    if (!starterPackage) {
      return files;
    }

    return files.map((file) =>
      file.path === 'package.json' ? mergePackageJsonDependencies(file, starterPackage) : file
    );
  }

  async syncFiles(files: GeneratedCodeFile[], source: 'starter' | 'incremental' | 'final') {
    if (!this.sandbox || files.length === 0) {
      return;
    }

    const entries = files
      .map((file) => {
        const safePath = sanitizeGeneratedFilePath(file.path);

        if (!safePath) {
          return null;
        }

        if (source !== 'final' && this.writtenFiles.get(safePath) === file.content) {
          return null;
        }

        this.writtenFiles.set(safePath, file.content);

        return {
          path: `${this.template.appDir}/${safePath}`,
          data: file.content,
        };
      })
      .filter((entry): entry is { path: string; data: string } => Boolean(entry));

    if (!entries.length) {
      return;
    }

    await this.sandbox.files.writeFiles(entries, {
      requestTimeoutMs: sandboxRequestTimeoutMs,
    });
    await this.markStatus(
      'syncing',
      `${source === 'final' ? 'Final' : source === 'starter' ? 'Starter' : 'Incremental'} E2B file sync wrote ${entries.length} file${entries.length === 1 ? '' : 's'}.`
    );
  }

  async syncXml(xml: string) {
    if (!this.sandbox) {
      this.pendingXml = xml;
      return;
    }

    // Throttle incremental syncs so per-chunk reparses and sandbox writes do
    // not slow the LLM stream; the final sync in buildAndStart writes the
    // complete artifact regardless.
    const now = Date.now();

    if (now - this.lastIncrementalSyncAt < sandboxIncrementalSyncIntervalMs) {
      return;
    }

    this.lastIncrementalSyncAt = now;
    const { files } = parseCompletedActions(xml);
    await this.syncFiles(files, 'incremental');
  }

  private async runCommand(
    status: Extract<CodeGenerationSandboxStatus, 'installing' | 'building' | 'starting'>,
    command: string,
    message: string,
    timeoutMs: number
  ) {
    if (!this.sandbox) {
      throw new Error('Sandbox has not been created.');
    }

    await this.markStatus(status, message);
    await publishStageLog(this.job, {
      stage: `sandbox.${status}.start`,
      message,
      metadata: {
        command,
        template: this.templateAlias,
      },
    });

    return this.sandbox.commands.run(command, {
      cwd: this.template.appDir,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs,
      onStdout: async (data) => {
        await publishStageLog(this.job, {
          stage: `sandbox.${status}.stdout`,
          level: 'debug',
          message: data.slice(-1_000),
        });
      },
      onStderr: async (data) => {
        await publishStageLog(this.job, {
          stage: `sandbox.${status}.stderr`,
          level: 'warn',
          message: data.slice(-1_000),
        });
      },
    });
  }

  async buildAndStart(files: GeneratedCodeFile[]) {
    if (!this.sandbox) {
      await this.create();
    }

    if (!this.sandbox) {
      throw new Error('Unable to create E2B sandbox.');
    }

    const sandbox = this.sandbox;

    // The sandbox timeout is normally refreshed by client heartbeats from the
    // playground. During a server-side build no client is attached, so without a
    // server-side keepalive the sandbox is reaped mid-build and every following
    // call fails with "Sandbox not found". Re-assert the timeout on an interval
    // for the whole install→build→start sequence.
    const refreshSandboxTimeout = async () => {
      try {
        await sandbox.setTimeout(sandboxInitialTimeoutMs, { requestTimeoutMs: 30_000 });
      } catch (error) {
        await publishStageLog(this.job, {
          stage: 'sandbox.keepalive.failed',
          level: 'warn',
          message: error instanceof Error ? error.message : 'Unable to refresh sandbox timeout.',
        });
      }
    };

    await refreshSandboxTimeout();
    const keepAlive = setInterval(() => {
      void refreshSandboxTimeout();
    }, sandboxKeepAliveIntervalMs);

    try {
      await this.syncStarterFiles();
      const buildFiles = await this.prepareGeneratedFilesForBuild(files);
      await this.syncFiles(buildFiles, 'final');
      await this.restoreStarterInfrastructure();
      await this.runCommand(
        'installing',
        this.template.installCommand,
        'Installing generated app dependencies in E2B.',
        sandboxInstallTimeoutMs
      );

      const previewHost = sandbox.getHost(this.template.port);
      const commandEnvs =
        this.template.kind === 'vite'
          ? { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: previewHost }
          : undefined;

      // Build + start with a self-repair loop. The dev server serves directly
      // from source, so a failed production build (often an OOM on heavy apps)
      // is non-fatal. A *code* error — a failed build or a dev server that boots
      // but errors on every request — is fed back to codegen to patch the files,
      // then rebuilt/restarted, up to a cap. When the server is reachable but
      // still erroring after repairs, the URL is emitted anyway so the preview
      // (with its in-app error overlay) is viewable.
      for (let attempt = 0; attempt <= sandboxBuildRepairAttempts; attempt += 1) {
        this.lastBuildError = null;
        try {
          await this.runCommand(
            'building',
            this.template.buildCommand,
            attempt === 0
              ? 'Building generated app in E2B.'
              : `Rebuilding generated app after repair (attempt ${attempt}).`,
            sandboxBuildTimeoutMs
          );
        } catch (error) {
          this.lastBuildError = buildErrorText(error);
          await publishStageLog(this.job, {
            stage: 'sandbox.building.skipped',
            level: 'warn',
            message: `Production build failed; continuing with dev server. ${this.lastBuildError}`,
          });
        }

        await this.restartDevServer(sandbox, commandEnvs, attempt);
        const verdict = await this.probeDevServer(sandbox);

        if (verdict === 'healthy') {
          await this.emitReady(sandbox, previewHost);
          return;
        }

        const errorText = [this.startStderr, this.lastBuildError]
          .filter(Boolean)
          .join('\n')
          .slice(-buildRepairErrorChars);
        const codeFixable = errorText.length > 0 && !isUnfixableBuildError(errorText);

        if (attempt < sandboxBuildRepairAttempts && codeFixable) {
          const repaired = await this.repairBuildErrors(
            errorText || 'The generated app failed to start.'
          );
          if (repaired) {
            continue;
          }
        }

        // No further repair: emit the URL if the server is at least reachable
        // (so the running app + its error overlay are viewable); otherwise fail.
        if (verdict === 'up') {
          await this.emitReady(
            sandbox,
            previewHost,
            'Preview started with runtime errors; open it to see the in-app error overlay.'
          );
          return;
        }

        throw new Error(
          `Preview failed to start. ${errorText || 'Dev server did not respond.'}`.slice(0, 2_000)
        );
      }
    } finally {
      clearInterval(keepAlive);
    }
  }

  /** Mark the sandbox ready and publish the preview URL. */
  private async emitReady(sandbox: Sandbox, previewHost: string, note?: string) {
    const previewUrl = `https://${previewHost}`;
    const readyAt = new Date();
    await this.markStatus('ready', note ?? 'Generated app preview is ready.', {
      previewUrl,
      readyAt,
    });
    await publishSafely({
      type: 'sandbox_ready',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      sandboxId: sandbox.sandboxId,
      template: this.templateAlias,
      previewUrl,
      port: this.template.port,
      createdAt: readyAt.toISOString(),
    });
  }

  /** Kill any running dev server, then (re)start it in the background. */
  private async restartDevServer(
    sandbox: Sandbox,
    envs: Record<string, string> | undefined,
    attempt: number
  ) {
    await sandbox.commands
      .run('pkill -f vite || true; pkill -f "next dev" || true; pkill -f next-server || true', {
        cwd: this.template.appDir,
        requestTimeoutMs: sandboxRequestTimeoutMs,
        timeoutMs: 30_000,
      })
      .catch(() => {});

    this.startStderr = '';
    let stderrEvents = 0;
    await this.markStatus(
      'starting',
      attempt === 0
        ? 'Starting generated app preview in E2B.'
        : `Restarting preview after repair (attempt ${attempt}).`
    );
    // Long-running dev server: disable the command timeout (a finite timeoutMs
    // rejects later, off the await, as an unhandled rejection that crashes the
    // worker). Don't await completion; swallow any late error. A misbehaving app
    // can panic on every request, so cap how many stderr lines we republish
    // while still accumulating the full tail for the repair re-prompt.
    void sandbox.commands
      .run(this.template.startCommand, {
        background: true,
        cwd: this.template.appDir,
        envs,
        requestTimeoutMs: sandboxRequestTimeoutMs,
        timeoutMs: 0,
        onStdout: async (data) => {
          await publishStageLog(this.job, {
            stage: 'sandbox.starting.stdout',
            level: 'debug',
            message: data.slice(-1_000),
          });
        },
        onStderr: async (data) => {
          this.startStderr = (this.startStderr + data).slice(-buildRepairErrorChars);
          stderrEvents += 1;
          if (stderrEvents <= startStderrPublishCap) {
            await publishStageLog(this.job, {
              stage: 'sandbox.starting.stderr',
              level: 'warn',
              message: data.slice(-1_000),
            });
          }
        },
      })
      .catch(() => {});
  }

  /**
   * Probe the dev server: `healthy` = responds 2xx/3xx, `up` = responds but
   * errors (e.g. 500), `down` = no response within the window.
   */
  private async probeDevServer(sandbox: Sandbox): Promise<'healthy' | 'up' | 'down'> {
    const port = this.template.port;
    const script = `verdict=DOWN; for i in $(seq 1 60); do code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${port} 2>/dev/null || echo 000); if [ "$code" != "000" ]; then verdict=UP; fi; case "$code" in 2*|3*) echo HEALTHY; exit 0;; esac; sleep 2; done; echo "$verdict"; exit 0`;
    const result = await sandbox.commands.run(script, {
      cwd: this.template.appDir,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs: sandboxStartTimeoutMs,
    });
    const out = (result.stdout ?? '').trim();
    return out.includes('HEALTHY') ? 'healthy' : out.includes('UP') ? 'up' : 'down';
  }

  /**
   * Feed a build/start error and the current files back to codegen, apply the
   * returned patch, and report whether any files changed.
   */
  private async repairBuildErrors(errorText: string): Promise<boolean> {
    const files: { path: string; content: string }[] = [];
    let budget = buildRepairFilesChars;
    for (const [path, content] of this.writtenFiles) {
      if (budget <= 0) {
        break;
      }
      const clipped = content.length > budget ? content.slice(0, budget) : content;
      files.push({ path, content: clipped });
      budget -= clipped.length;
    }

    if (!files.length) {
      return false;
    }

    await publishStageLog(this.job, {
      stage: 'preview.repair.start',
      level: 'warn',
      message: 'Sending preview error back to codegen for repair.',
      metadata: { files: files.length, errorChars: errorText.length },
    });

    let xml = '';
    try {
      const response = await fetch(openRouterUrl, {
        method: 'POST',
        headers: getOpenRouterHeaders(),
        body: JSON.stringify({
          model: process.env.OPENROUTER_CODEGEN_MODEL ?? defaultCodegenModel,
          messages: [
            {
              role: 'system',
              content: `${getCodeGenerationSystemPrompt(this.job.techStack)}\n\nREPAIR MODE: The generated project failed to build or start in the preview sandbox. Fix the reported error (compile/type/import/CSS/config). Return the SAME Bolt XML format containing ONLY the files that must change, each with full corrected content. Keep changes minimal and targeted; do not add backend services or new features.`,
            },
            {
              role: 'user',
              content: JSON.stringify({
                task: 'fix-preview-errors',
                techStack: this.job.techStack,
                error: errorText,
                files,
              }),
            },
          ],
          stream: false,
        }),
      });

      if (!response.ok) {
        await publishStageLog(this.job, {
          stage: 'preview.repair.failed',
          level: 'warn',
          message: `Repair request failed: HTTP ${response.status}.`,
        });
        return false;
      }

      const data = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      xml = data.choices?.[0]?.message?.content ?? '';
    } catch (error) {
      await publishStageLog(this.job, {
        stage: 'preview.repair.failed',
        level: 'warn',
        message: error instanceof Error ? error.message : 'Repair request error.',
      });
      return false;
    }

    const { files: patched } = parseCompletedActions(xml);

    if (!patched.length) {
      await publishStageLog(this.job, {
        stage: 'preview.repair.no_changes',
        level: 'warn',
        message: 'Repair returned no file changes.',
      });
      return false;
    }

    await this.syncFiles(patched, 'incremental');
    await publishStageLog(this.job, {
      stage: 'preview.repair.applied',
      message: 'Applied codegen repair patch; rebuilding.',
      metadata: { files: patched.length },
    });
    return true;
  }

  async fail(message: string) {
    await this.markStatus('failed', message, {
      errorMessage: message,
    });
    await publishSafely({
      type: 'sandbox_error',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      sandboxId: this.sandbox?.sandboxId,
      template: this.templateAlias,
      message,
      createdAt: new Date().toISOString(),
    });
  }
}

const baseCodeGenerationSystemPrompt =
  'You are a code generation service for a frontend playground. Return only one XML document in the Bolt format. Use <boltArtifact id="..." title="..."> with multiple <boltAction> children. Each action content must be wrapped in <![CDATA[...]]>. Supported actions are type="chatbot-header", type="shell", type="file" with filePath, and type="chatbot-footer". You must include at least one type="file" action with a valid filePath, and for complete projects include package/config/source files. The starter shape depends on the selected stack: React/Vite starts from a clean starter with no shadcn/ui preinstalled, while Next.js starts from a starter that already includes shadcn/ui files. Only use UI files that exist in the selected starter. Strictly use Tailwind CSS utility classes for layout, spacing, typography, colors, responsive behavior, states, and animations instead of vanilla CSS rules. Do not include markdown fences or prose outside XML.';

const reactCodeGenerationSystemPrompt = `${baseCodeGenerationSystemPrompt}

React-specific rules:
- Generate a React/Vite frontend application only.
- Do not create backend servers, API route handlers, database clients, ORM setup, migrations, or external persistence.
- If the user asks for data, auth-like flows, dashboards, CRUD, shopping carts, scheduling, forms, or similar app behavior, implement it entirely on the frontend using in-memory state, local component state, React context, reducers, or static seed data.
- If the user explicitly requests backend behavior while the selected tech stack is React, represent it as mocked in-memory frontend behavior and avoid server-side files.
- Build React UI from scratch using plain components, local composition, and the existing Vite starter files only.
- Do not import shadcn/ui components, do not reference "@/components/ui/*", and do not create components/ui files in React output.
- If you need reusable controls, create them from scratch in local feature components for this app.
- Use Tailwind classes in JSX/TSX for all styling. Do not add custom vanilla CSS files or CSS modules; keep src/index.css limited to the Tailwind import and minimal base setup if required.
- If you generate a Vite config, include server.allowedHosts with ".e2b.app" and keep the dev server on host "0.0.0.0" and port 3000.
- Keep generated code runnable in a Vite React preview.`;

const nextCodeGenerationSystemPrompt = `${baseCodeGenerationSystemPrompt}

Next.js-specific rules:
- Generate a Next.js application.
- Include backend logic only when the user explicitly asks for backend behavior, API endpoints, server actions, mutations, auth-like flows, CRUD, or server-side processing.
- Any backend logic must use in-memory data only. Do not add databases, ORM libraries, migrations, external persistence services, filesystem persistence, or instructions requiring a database.
- For data examples, use module-level in-memory arrays/maps, static seed data, or request-local values that are sufficient for the preview sandbox.
- The Next.js starter already includes shadcn/ui files. Reuse those existing files only.
- Before importing any "@/components/ui/*" module, ensure the file already exists in the Next starter. If it does not exist, either create the file by extending the starter's shadcn structure or choose a different UI approach.
- Do not run shadcn init, do not recreate existing shadcn components, and do not duplicate components/ui files that already exist in the starter.
- If a generated page uses "@/components/ui/input", "button", "card", or similar imports, the matching file must be present in the output and preserved in the sandbox.
- Use Tailwind classes in JSX/TSX for all page and component styling. Do not add custom vanilla CSS files or CSS modules; only touch app/globals.css when preserving the starter Tailwind/shadcn imports or required theme variables.
- If backend behavior is not requested, focus on the frontend UI and client-side interactions.`;

function getCodeGenerationSystemPrompt(techStack: CodeGenerationWorkerJob['techStack']) {
  if (techStack === 'nextjs') {
    return nextCodeGenerationSystemPrompt;
  }

  if (techStack === 'reactjs') {
    return reactCodeGenerationSystemPrompt;
  }

  return baseCodeGenerationSystemPrompt;
}

function createMessages(job: CodeGenerationWorkerJob) {
  return [
    {
      role: 'system',
      content: getCodeGenerationSystemPrompt(job.techStack),
    },
    {
      role: 'user',
      content: JSON.stringify({
        userQuery: job.prompt,
        techStack: job.techStack,
        mode: job.mode,
        queryMeaning: job.queryMeaning,
        approvedPlan: job.generatedPlan,
        requiredOutput:
          'Generate implementation code that follows the user query and approved plan. Include package files, source files, config files, and install shell commands when needed.',
      }),
    },
  ];
}

function getOpenRouterHeaders() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is required for code generation.');
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': process.env.OPENROUTER_SITE_URL ?? 'https://unlovable.local',
    'X-Title': process.env.OPENROUTER_SITE_NAME ?? 'Unlovable',
  };
}

async function streamCodeGeneration(
  job: CodeGenerationWorkerJob,
  sandboxPreview: SandboxPreviewRunner | null
) {
  await publishStageLog(job, {
    stage: 'openrouter.request.start',
    message: 'Sending approved plan to OpenRouter.',
    metadata: {
      model: process.env.OPENROUTER_CODEGEN_MODEL ?? defaultCodegenModel,
    },
  });
  const response = await fetch(openRouterUrl, {
    method: 'POST',
    headers: getOpenRouterHeaders(),
    body: JSON.stringify({
      model: process.env.OPENROUTER_CODEGEN_MODEL ?? defaultCodegenModel,
      messages: createMessages(job),
      temperature: Number(process.env.OPENROUTER_CODEGEN_TEMPERATURE ?? 0.2),
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const body = await response.text().catch(() => '');
    await publishStageLog(job, {
      stage: 'openrouter.request.failed',
      level: 'error',
      message: 'OpenRouter request failed before streaming.',
      metadata: {
        status: response.status,
      },
    });
    throw new Error(
      `OpenRouter code generation failed with ${response.status}: ${body.slice(0, 500)}`
    );
  }

  const decoder = new TextDecoder();
  const parser = new ArtifactMetadataParser(job, publishSafely);
  let sseBuffer = '';
  let artifactXml = '';
  let rawChunkIndex = 0;
  let hasReceivedFirstChunk = false;

  for await (const chunk of response.body) {
    sseBuffer += decoder.decode(chunk, { stream: true });
    const lines = sseBuffer.split(/\r?\n/);
    sseBuffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed.startsWith('data:')) {
        continue;
      }

      const data = trimmed.slice(5).trim();

      if (!data || data === '[DONE]') {
        continue;
      }

      const parsed = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: string } }>;
      };
      const delta = parsed.choices?.[0]?.delta?.content ?? '';

      if (!delta) {
        continue;
      }

      artifactXml += delta;
      if (!hasReceivedFirstChunk) {
        hasReceivedFirstChunk = true;
        await publishStageLog(job, {
          stage: 'openrouter.first_chunk',
          message: 'Received first XML chunk from OpenRouter.',
          metadata: {
            chunkIndex: rawChunkIndex,
            chunkLength: delta.length,
          },
        });
      }
      await publishSafely({
        type: 'xml_chunk',
        jobId: job.jobId,
        codeGenerationId: job.codeGenerationId,
        planId: job.planId,
        workerId: job.workerId,
        chunkIndex: rawChunkIndex,
        delta,
        createdAt: new Date().toISOString(),
      });
      rawChunkIndex += 1;
      await parser.push(delta);
      await sandboxPreview?.syncXml(artifactXml);
    }
  }

  await publishStageLog(job, {
    stage: 'openrouter.stream.completed',
    message: 'OpenRouter XML stream completed.',
    metadata: {
      chunks: rawChunkIndex,
      characters: artifactXml.length,
    },
  });

  return artifactXml;
}

function isRestoreJob(job: CodeGenerationWorkerQueueJob): job is CodeGenerationRestoreWorkerJob {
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

async function processRestoreJob(restoreJob: CodeGenerationRestoreWorkerJob) {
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

  logPlanProcess('info', 'codegen.worker.restore.start', {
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

async function processJob(job: CodeGenerationWorkerJob) {
  logPlanProcess('info', 'codegen.worker.job.start', {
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

async function startWorker() {
  logPlanProcess('info', 'codegen.worker.start', {
    queues: `${CODEGEN_RESTORE_QUEUE},${CODEGEN_WORKER_QUEUE}`,
  });

  for (;;) {
    let job: CodeGenerationWorkerQueueJob | null = null;

    try {
      job = await workerClient.blockingPopJson<CodeGenerationRestoreWorkerJob>(
        CODEGEN_RESTORE_QUEUE,
        1
      );

      if (!job) {
        job = await workerClient.blockingPopJson<CodeGenerationWorkerJob>(CODEGEN_WORKER_QUEUE, 0);
      }
    } catch (error) {
      logPlanProcess('error', 'codegen.worker.redis.queue_unavailable', {
        queues: `${CODEGEN_RESTORE_QUEUE},${CODEGEN_WORKER_QUEUE}`,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      workerClient.disconnect();
      workerClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
      continue;
    }

    if (!job) {
      continue;
    }

    try {
      if (isRestoreJob(job)) {
        await processRestoreJob(job);
      } else {
        await processJob(job);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Code generation failed.';
      const jobFields = isRestoreJob(job)
        ? {
            codeGenerationId: job.codeGenerationId,
            workerId: job.workerId,
          }
        : {
            jobId: job.jobId,
            planId: job.planId,
            codeGenerationId: job.codeGenerationId,
            workerId: job.workerId,
          };

      logPlanProcess('error', 'codegen.worker.job.failed', {
        ...jobFields,
        error: message,
      });

      if (!isRestoreJob(job)) {
        try {
          await markFailed(job, message);
        } catch (markFailedError) {
          logPlanProcess('error', 'codegen.worker.db.mark_failed.failed', {
            jobId: job.jobId,
            codeGenerationId: job.codeGenerationId,
            error:
              markFailedError instanceof Error ? markFailedError.message : 'Unknown database error',
          });
        }

        await publishSafely({
          type: 'error',
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          planId: job.planId,
          workerId: job.workerId,
          message,
          createdAt: new Date().toISOString(),
        });
      } else {
        await updateSandboxControlState(job.codeGenerationId, {
          status: 'failed',
          errorMessage: message,
        });

        await publishSafely({
          type: 'sandbox_error',
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          planId: job.planId,
          workerId: job.workerId,
          message,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
}

startSandboxControlServer();
void startWorker();
