/**
 * HTTP control plane for live preview sandboxes.
 *
 * The playground client holds a short-lived control token and calls this server
 * to report presence (`/sandbox/heartbeat`) or tear a preview down (`/sandbox/stop`).
 * Every request is authenticated by verifying the token against the `codeGeneration`
 * row it claims to control before anything else happens.
 *
 * Rows linked to a project (spec 09) map onto the project's preview session: a heartbeat
 * only writes a timestamp, and a heartbeat for a paused or missing preview asks the Preview
 * Manager to resume it. Rows created before projects existed keep today's behaviour.
 */
import {
  buildPreviewEnsureJobId,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  PREVIEW_JOBS_STREAM,
} from '@repo/config/constants';
import { logPlanProcess, verifyCodeGenerationSandboxControlToken } from '@repo/config/plans';
import { RedisStreamJobQueue, systemClock } from '@repo/pipeline-runtime';
import { sandboxControlBodySchema, sandboxControlRequestSchema } from '@repo/validation';
import type { CodeGenerationStreamEvent, PreviewJobPayload, ProjectStreamEvent } from '@repo/types';
import { Sandbox, SandboxNotFoundError } from 'e2b';

import { serviceConfiguration } from '../../config/service-config';
import { workerEventPublisher } from '../events/worker-event-publisher';
import { createE2bSandboxGateway } from '../preview/e2b-sandbox-gateway';

import {
  LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS,
  PRESENCE_STOPPED_MESSAGE,
} from '../preview-presence/presence-constants';
import { presenceSessionRepository } from '../preview-presence/presence-session-repository';
import { sandboxControlAllowedOrigins, sandboxControlPort } from './config';
import type { Clock, JobQueueProducer } from '@repo/types/pipeline-runtime/job-queue-types';
import type { SandboxGateway } from '@repo/types/codeGeneration/features/preview/sandbox-gateway';
import type {
  ControlledCodeGenerationRow,
  PresenceSessionRepository,
} from '@repo/types/codeGeneration/features/preview-presence/presence-session-repository';
import type {
  LegacySandboxClient,
  ProjectPreviewStatus,
  VerifiedControlRequest,
} from '@repo/types/codeGeneration/features/codegen/sandbox-control-server';

const LEGACY_SANDBOX_REQUEST_TIMEOUT_MS = 30_000;

export type SandboxControlDependencies = {
  presenceRepository: PresenceSessionRepository;
  sandboxGateway: SandboxGateway;
  legacySandboxClient: LegacySandboxClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  verifyControlToken: typeof verifyCodeGenerationSandboxControlToken;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  publishLegacyCodegenEventSafely: (event: CodeGenerationStreamEvent) => Promise<void>;
  clock: Clock;
  previewPresenceWindowMs: number;
  allowedOrigins: string[];
};

function getCorsHeaders(request: Request, allowedOrigins: string[]) {
  const origin = request.headers.get('origin');
  const allowOrigin =
    origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))
      ? origin
      : (allowedOrigins[0] ?? 'http://localhost:3001');

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json',
  };
}

function jsonResponse(
  request: Request,
  dependencies: Pick<SandboxControlDependencies, 'allowedOrigins'>,
  status: number,
  data: Record<string, unknown>
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: getCorsHeaders(request, dependencies.allowedOrigins),
  });
}

/** Reads a JSON body's credential fields; an empty or non-JSON body contributes nothing. */
async function readSandboxControlBody(request: Request) {
  const text = await request.text().catch(() => '');
  if (!text) return {};
  try {
    const parsed = sandboxControlBodySchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Gathers credentials from the Bearer header, the query string, then a JSON body. */
async function readSandboxControlRequest(request: Request) {
  const url = new URL(request.url);
  const authHeader = request.headers.get('authorization');
  let token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
  let codeGenerationId = url.searchParams.get('codeGenerationId') ?? '';

  if (!token || !codeGenerationId) {
    const body = await readSandboxControlBody(request);
    token ||= body.token ?? '';
    codeGenerationId ||= body.codeGenerationId ?? '';
  }

  return { token, codeGenerationId };
}

/** Reads the credentials, checks the token and loads the row it controls (400 / 401 / 404). */
async function verifyControlledCodeGeneration(
  request: Request,
  dependencies: SandboxControlDependencies
): Promise<VerifiedControlRequest> {
  const rawCredentials = await readSandboxControlRequest(request);

  if (!rawCredentials.token || !rawCredentials.codeGenerationId) {
    return {
      error: jsonResponse(request, dependencies, 400, {
        success: false,
        message: 'Sandbox control token and code generation ID are required.',
      }),
    };
  }

  const credentials = sandboxControlRequestSchema.safeParse(rawCredentials);

  if (!credentials.success) {
    return {
      error: jsonResponse(request, dependencies, 400, {
        success: false,
        message: 'Code generation ID must be a UUID.',
      }),
    };
  }

  const { token, codeGenerationId } = credentials.data;

  const payload = dependencies.verifyControlToken(token, { codeGenerationId });

  if (!payload) {
    return {
      error: jsonResponse(request, dependencies, 401, {
        success: false,
        message: 'Invalid or expired sandbox control token.',
      }),
    };
  }

  const record = await dependencies.presenceRepository.findCodeGenerationForControlToken(
    payload.codeGenerationId
  );

  if (!record) {
    return {
      error: jsonResponse(request, dependencies, 404, {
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
      error: jsonResponse(request, dependencies, 401, {
        success: false,
        message: 'Sandbox control token does not match this code generation.',
      }),
    };
  }

  return { record };
}

// ----- Heartbeat -----

export async function handleSandboxHeartbeatRequest(
  request: Request,
  dependencies: SandboxControlDependencies
): Promise<Response> {
  // Step 1: check who is asking.
  const verified = await verifyControlledCodeGeneration(request, dependencies);
  if ('error' in verified) return verified.error;
  const { record } = verified;

  // Step 2: rows from before projects existed keep the old behaviour (R10).
  if (record.projectId === null) {
    return handleLegacySandboxHeartbeat(request, record, dependencies);
  }

  // Step 3: presence is a timestamp on the project's active session (R9).
  const projectId = record.projectId;
  const session = await dependencies.presenceRepository.touchActivePreviewSessionHeartbeat({
    projectId,
    now: dependencies.clock.now(),
  });
  logPlanProcess('debug', 'codegen.presence.heartbeat.touched', {
    projectId,
    sessionId: session?.id ?? null,
  });

  // Step 4: a paused or missing preview is woken up by the Preview Manager.
  let resumeEnqueued = false;
  if (session === null || session.status === 'paused') {
    resumeEnqueued = await enqueueHeartbeatResumeForProject(projectId, dependencies);
  }

  // Step 5: answer with what the client should show.
  return jsonResponse(request, dependencies, 200, {
    success: true,
    sandboxId: session?.sandboxId ?? null,
    timeoutMs: dependencies.previewPresenceWindowMs,
    status: describeProjectPreviewStatus(session?.status ?? null, resumeEnqueued),
  });
}

function describeProjectPreviewStatus(
  sessionStatus: 'creating' | 'ready' | 'paused' | null,
  resumeEnqueued: boolean
): ProjectPreviewStatus {
  if (sessionStatus !== null) return sessionStatus;
  return resumeEnqueued ? 'resuming' : 'none';
}

/** Returns true when a resume job was handed to the queue; never throws (R13). */
async function enqueueHeartbeatResumeForProject(
  projectId: string,
  dependencies: SandboxControlDependencies
): Promise<boolean> {
  const project = await dependencies.presenceRepository.findProjectHeadRevision(projectId);
  if (!project || project.headRevisionId === null) return false; // nothing built yet (E4)

  const headRevisionId = project.headRevisionId;
  try {
    const { status } = await dependencies.previewJobQueue.enqueueJob({
      jobId: buildPreviewEnsureJobId(projectId, headRevisionId),
      deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      payload: {
        kind: 'preview.ensure',
        projectId,
        userId: project.userId,
        revisionId: headRevisionId,
        triggeredByTurnId: null,
        reason: 'heartbeat_resume',
      },
    });
    logPlanProcess('info', 'codegen.presence.heartbeat.resume_enqueued', { projectId, status });
    return true;
  } catch (error) {
    logPlanProcess('error', 'codegen.presence.heartbeat.enqueue_failed', {
      projectId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

async function handleLegacySandboxHeartbeat(
  request: Request,
  record: ControlledCodeGenerationRow,
  dependencies: SandboxControlDependencies
): Promise<Response> {
  if (!record.sandboxId) {
    return jsonResponse(request, dependencies, 400, {
      success: false,
      message: 'Code generation does not have a sandbox yet.',
    });
  }

  if (record.sandboxStatus === 'stopped') {
    return jsonResponse(request, dependencies, 200, {
      success: true,
      sandboxId: record.sandboxId,
      stopped: true,
      timeoutMs: LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS,
    });
  }

  try {
    await dependencies.legacySandboxClient.setTimeout(
      record.sandboxId,
      LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS,
      { requestTimeoutMs: LEGACY_SANDBOX_REQUEST_TIMEOUT_MS }
    );
    await dependencies.presenceRepository.updateLegacyCodeGenerationSandboxState({
      codeGenerationId: record.id,
      errorMessage: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to extend E2B sandbox.';
    await dependencies.presenceRepository.updateLegacyCodeGenerationSandboxState({
      codeGenerationId: record.id,
      status: 'failed',
      errorMessage: message,
    });

    if (error instanceof SandboxNotFoundError) {
      return jsonResponse(request, dependencies, 404, {
        success: false,
        message: 'Sandbox was not found or already timed out.',
      });
    }

    throw error;
  }

  return jsonResponse(request, dependencies, 200, {
    success: true,
    sandboxId: record.sandboxId,
    timeoutMs: LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS,
  });
}

// ----- Stop -----

export async function handleSandboxStopRequest(
  request: Request,
  dependencies: SandboxControlDependencies
): Promise<Response> {
  // Step 1: check who is asking.
  const verified = await verifyControlledCodeGeneration(request, dependencies);
  if ('error' in verified) return verified.error;
  const { record } = verified;

  // Step 2: rows from before projects existed keep the old behaviour (R12).
  if (record.projectId === null) {
    return handleLegacySandboxStop(request, record, dependencies);
  }

  // Step 3: stop the project's preview session (R11).
  const sandboxId = await stopProjectPreview(record, record.projectId, dependencies);
  return jsonResponse(request, dependencies, 200, { success: true, stopped: true, sandboxId });
}

/** Kills the active session's sandbox, stops the session and the legacy row; returns the sandbox id. */
async function stopProjectPreview(
  record: ControlledCodeGenerationRow,
  projectId: string,
  dependencies: SandboxControlDependencies
): Promise<string | null> {
  const { presenceRepository } = dependencies;
  const session = await presenceRepository.findActivePreviewSessionForProject(projectId);
  const sandboxId = session?.sandboxId ?? null;

  // An E2B error (not "missing") rejects here, before anything is written (TP27).
  if (sandboxId !== null) await dependencies.sandboxGateway.killSandbox(sandboxId);

  const now = dependencies.clock.now();
  const sessionStopped =
    session !== null &&
    (await presenceRepository.markPreviewSessionStopped({ sessionId: session.id, endedAt: now }));
  await presenceRepository.updateLegacyCodeGenerationSandboxState({
    codeGenerationId: record.id,
    status: 'stopped',
    errorMessage: null,
  });
  if (!sessionStopped) return sandboxId; // nothing was running, or a repeated stop

  logPlanProcess('info', 'codegen.presence.session.stopped', {
    sessionId: session.id,
    reason: 'user_stop',
  });
  await publishProjectPreviewStopped(
    { projectId, revisionId: session.revisionId ?? null, sandboxId, now },
    dependencies
  );
  return sandboxId;
}

async function publishProjectPreviewStopped(
  input: { projectId: string; revisionId: string | null; sandboxId: string | null; now: Date },
  dependencies: SandboxControlDependencies
): Promise<void> {
  const createdAt = input.now.toISOString();
  await dependencies.publishProjectEventSafely({
    type: 'preview_status',
    projectId: input.projectId,
    revisionId: input.revisionId,
    status: 'stopped',
    message: PRESENCE_STOPPED_MESSAGE,
    createdAt,
  });

  const latest = await dependencies.presenceRepository.findLatestCodeGenerationForProject(
    input.projectId
  );
  if (!latest) return;
  await dependencies.publishLegacyCodegenEventSafely({
    type: 'sandbox_status',
    jobId: latest.jobId ?? '',
    codeGenerationId: latest.id,
    planId: latest.planId,
    workerId: 'codegen-control',
    status: 'stopped',
    ...(input.sandboxId !== null ? { sandboxId: input.sandboxId } : {}),
    message: 'Preview sandbox stopped.',
    createdAt,
  });
}

async function handleLegacySandboxStop(
  request: Request,
  record: ControlledCodeGenerationRow,
  dependencies: SandboxControlDependencies
): Promise<Response> {
  if (!record.sandboxId) {
    return jsonResponse(request, dependencies, 200, { success: true, stopped: true });
  }

  try {
    await dependencies.legacySandboxClient.kill(record.sandboxId, {
      requestTimeoutMs: LEGACY_SANDBOX_REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    if (!(error instanceof SandboxNotFoundError)) {
      const message = error instanceof Error ? error.message : 'Unable to stop E2B sandbox.';
      await dependencies.presenceRepository.updateLegacyCodeGenerationSandboxState({
        codeGenerationId: record.id,
        status: 'failed',
        errorMessage: message,
      });
      throw error;
    }
  }

  await dependencies.presenceRepository.updateLegacyCodeGenerationSandboxState({
    codeGenerationId: record.id,
    status: 'stopped',
    errorMessage: null,
  });

  return jsonResponse(request, dependencies, 200, {
    success: true,
    stopped: true,
    sandboxId: record.sandboxId,
  });
}

// ----- Server -----

function buildProductionSandboxControlDependencies(): SandboxControlDependencies {
  return {
    presenceRepository: presenceSessionRepository,
    sandboxGateway: createE2bSandboxGateway(),
    legacySandboxClient: Sandbox,
    previewJobQueue: new RedisStreamJobQueue<PreviewJobPayload>({
      redisUrl: serviceConfiguration.redisUrl,
      streamKey: PREVIEW_JOBS_STREAM,
      defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    }),
    verifyControlToken: verifyCodeGenerationSandboxControlToken,
    publishProjectEventSafely: workerEventPublisher.publishProjectEventSafely,
    publishLegacyCodegenEventSafely: workerEventPublisher.publishLegacyCodegenEventSafely,
    clock: systemClock,
    previewPresenceWindowMs: serviceConfiguration.previewPresenceWindowMs,
    allowedOrigins: sandboxControlAllowedOrigins,
  };
}

export function startSandboxControlServer(): void {
  const dependencies = buildProductionSandboxControlDependencies();

  Bun.serve({
    port: sandboxControlPort,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: getCorsHeaders(request, dependencies.allowedOrigins),
        });
      }

      try {
        if (request.method === 'POST' && url.pathname === '/sandbox/heartbeat') {
          return await handleSandboxHeartbeatRequest(request, dependencies);
        }

        if (request.method === 'POST' && url.pathname === '/sandbox/stop') {
          return await handleSandboxStopRequest(request, dependencies);
        }

        return jsonResponse(request, dependencies, 404, {
          success: false,
          message: 'Sandbox control route not found.',
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Sandbox control failed.';
        logPlanProcess('error', 'codegen.sandbox.control.failed', {
          path: url.pathname,
          error: message,
        });
        return jsonResponse(request, dependencies, 500, {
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
