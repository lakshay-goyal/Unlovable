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
    await this.runCommand(
      'building',
      this.template.buildCommand,
      'Building generated app in E2B.',
      sandboxBuildTimeoutMs
    );

    const previewHost = this.sandbox.getHost(this.template.port);
    const commandEnvs =
      this.template.kind === 'vite'
        ? {
            __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: previewHost,
          }
        : undefined;

    await this.markStatus('starting', 'Starting generated app preview in E2B.');
    await this.sandbox.commands.run(this.template.startCommand, {
      background: true,
      cwd: this.template.appDir,
      envs: commandEnvs,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs: sandboxCommandTimeoutMs,
      onStdout: async (data) => {
        await publishStageLog(this.job, {
          stage: 'sandbox.starting.stdout',
          level: 'debug',
          message: data.slice(-1_000),
        });
      },
      onStderr: async (data) => {
        await publishStageLog(this.job, {
          stage: 'sandbox.starting.stderr',
          level: 'warn',
          message: data.slice(-1_000),
        });
      },
    });

    await this.sandbox.commands.run(
      `for i in $(seq 1 90); do curl -fsS http://127.0.0.1:${this.template.port} >/dev/null && exit 0; sleep 2; done; exit 1`,
      {
        cwd: this.template.appDir,
        requestTimeoutMs: sandboxRequestTimeoutMs,
        timeoutMs: sandboxStartTimeoutMs,
      }
    );

    const previewUrl = `https://${previewHost}`;
    const readyAt = new Date();
    await this.markStatus('ready', 'Generated app preview is ready.', {
      previewUrl,
      readyAt,
    });
    await publishSafely({
      type: 'sandbox_ready',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      sandboxId: this.sandbox.sandboxId,
      template: this.templateAlias,
      previewUrl,
      port: this.template.port,
      createdAt: readyAt.toISOString(),
    });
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
        job = await workerClient.blockingPopJson<CodeGenerationWorkerJob>(
          CODEGEN_WORKER_QUEUE,
          0
        );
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
              markFailedError instanceof Error
                ? markFailedError.message
                : 'Unknown database error',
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
