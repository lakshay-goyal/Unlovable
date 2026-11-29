import { describe, expect, test } from 'bun:test';
import { LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS } from 'code-generation-worker/src/features/preview-presence/presence-constants.ts';
import { SandboxNotFoundError } from 'e2b';

import {
  buildPreviewEnsureJobId,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
} from '@repo/service-integrations/constants';
import {
  createCodeGenerationSandboxControlToken,
  verifyCodeGenerationSandboxControlToken,
} from '@repo/service-integrations/plans';

import { FakeClock, InMemoryJobQueueProducer } from '../../../durable-job-runtime/testing';
import { InMemorySandboxGateway } from '../../testing/in-memory-sandbox-gateway';
import {
  buildStoredCodeGeneration,
  buildStoredSession,
  InMemoryPresenceSessionRepository,
  type StoredCodeGeneration,
} from '../preview-presence/__fixtures__/in-memory-presence-session-repository';

import type {
  CodeGenerationStreamEvent,
  PreviewJobPayload,
  ProjectStreamEvent,
} from '@repo/shared-types';
import type { LegacySandboxClient } from '@repo/shared-types/code-generation-worker/features/code-generation/sandbox-control-server';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';
import type { SandboxControlDependencies } from 'code-generation-worker/src/features/code-generation/sandbox-control-server.ts';

// The production module wires @repo/database at import time; a placeholder URL lets it load.
// No query is ever sent: every dependency below is an in-memory fake.
process.env.DATABASE_URL ??= 'postgresql://unit-test:unused@127.0.0.1:1/unused';
const { handleSandboxHeartbeatRequest, handleSandboxStopRequest } =
  await import('code-generation-worker/src/features/code-generation/sandbox-control-server.ts');

const TEST_TOKEN_SECRET = 'sandbox-control-test-secret-0123456789abcdef';
const PRESENCE_WINDOW_MS = 90_000;
const CONTROL_ORIGIN = 'http://localhost:3001';
const CODE_GENERATION_ID = '00000000-0000-4000-8000-000000000001';

/** Stands in for the e2b `Sandbox` statics; throws e2b's own not-found error like the real API. */
class FakeLegacySandboxClient implements LegacySandboxClient {
  readonly liveSandboxTimeouts = new Map<string, number | null>();

  async setTimeout(sandboxId: string, timeoutMs: number): Promise<void> {
    if (!this.liveSandboxTimeouts.has(sandboxId)) {
      throw new SandboxNotFoundError(`Sandbox ${sandboxId} not found`);
    }
    this.liveSandboxTimeouts.set(sandboxId, timeoutMs);
  }

  async kill(sandboxId: string): Promise<unknown> {
    if (!this.liveSandboxTimeouts.delete(sandboxId)) {
      throw new SandboxNotFoundError(`Sandbox ${sandboxId} not found`);
    }
    return true;
  }
}

class FailingJobQueue implements JobQueueProducer<PreviewJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
  }
}

function buildControlHarness(
  options: { previewJobQueue?: JobQueueProducer<PreviewJobPayload> } = {}
) {
  const clock = new FakeClock(new Date('2026-11-28T12:00:00.000Z'));
  const repository = new InMemoryPresenceSessionRepository();
  const gateway = new InMemorySandboxGateway();
  const legacyClient = new FakeLegacySandboxClient();
  const queue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  const projectEvents: ProjectStreamEvent[] = [];
  const legacyEvents: CodeGenerationStreamEvent[] = [];

  const dependencies: SandboxControlDependencies = {
    presenceRepository: repository,
    sandboxGateway: gateway,
    legacySandboxClient: legacyClient,
    previewJobQueue: options.previewJobQueue ?? queue,
    verifyControlToken: (token, expected) =>
      verifyCodeGenerationSandboxControlToken(token, expected, {
        secret: TEST_TOKEN_SECRET,
        now: clock.now(),
      }),
    publishProjectEventSafely: async (event) => {
      projectEvents.push(event);
    },
    publishLegacyCodegenEventSafely: async (event) => {
      legacyEvents.push(event);
    },
    clock,
    previewPresenceWindowMs: PRESENCE_WINDOW_MS,
    allowedOrigins: [CONTROL_ORIGIN],
  };

  function addCodeGeneration(overrides: Partial<StoredCodeGeneration> & { id: string }) {
    const row = buildStoredCodeGeneration(overrides);
    repository.codeGenerations.push(row);
    return row;
  }

  function tokenFor(row: Pick<StoredCodeGeneration, 'id' | 'userId' | 'planId' | 'jobId'>): string {
    return createCodeGenerationSandboxControlToken(
      { codeGenerationId: row.id, userId: row.userId, planId: row.planId, jobId: row.jobId ?? '' },
      { secret: TEST_TOKEN_SECRET, now: clock.now() }
    ).token;
  }

  function controlRequest(
    route: 'heartbeat' | 'stop',
    credentials: { token?: string; codeGenerationId?: string }
  ): Request {
    const url = new URL(`http://localhost:3006/sandbox/${route}`);
    if (credentials.codeGenerationId) {
      url.searchParams.set('codeGenerationId', credentials.codeGenerationId);
    }
    const headers: Record<string, string> = { origin: CONTROL_ORIGIN };
    if (credentials.token) headers.authorization = `Bearer ${credentials.token}`;
    return new Request(url.toString(), { method: 'POST', headers });
  }

  async function heartbeat(row: StoredCodeGeneration) {
    const response = await handleSandboxHeartbeatRequest(
      controlRequest('heartbeat', { token: tokenFor(row), codeGenerationId: row.id }),
      dependencies
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  async function stop(row: StoredCodeGeneration) {
    const response = await handleSandboxStopRequest(
      controlRequest('stop', { token: tokenFor(row), codeGenerationId: row.id }),
      dependencies
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  return {
    clock,
    repository,
    gateway,
    legacyClient,
    queue,
    projectEvents,
    legacyEvents,
    dependencies,
    addCodeGeneration,
    tokenFor,
    controlRequest,
    heartbeat,
    stop,
  };
}

/** A project-linked code generation with a sandbox the in-memory gateway knows about. */
async function addProjectPreview(
  harness: ReturnType<typeof buildControlHarness>,
  session: { status: 'creating' | 'ready' | 'paused' }
) {
  const { sandboxId } = await harness.gateway.createSandbox({
    templateAlias: 'unlovable-vite',
    metadata: { projectId: 'project-1' },
    timeoutMs: 1_000,
  });
  if (session.status === 'paused') await harness.gateway.pauseSandbox(sandboxId);
  harness.repository.sessions.push(
    buildStoredSession({
      id: 'session-1',
      projectId: 'project-1',
      revisionId: 'revision-5',
      sandboxId,
      status: session.status,
    })
  );
  harness.repository.projects.push({
    id: 'project-1',
    userId: 'user-1',
    headRevisionId: 'revision-5',
  });
  const row = harness.addCodeGeneration({
    id: '00000000-0000-4000-8000-000000000001',
    projectId: 'project-1',
    sandboxId,
  });
  return { row, sandboxId };
}

describe('sandbox control server — request checks', () => {
  // TP15 (R8, E13)
  test('TP15 a request without token or code generation id is rejected with 400', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({ id: '00000000-0000-4000-8000-000000000001' });

    const noToken = await handleSandboxHeartbeatRequest(
      harness.controlRequest('heartbeat', { codeGenerationId: row.id }),
      harness.dependencies
    );
    const noId = await handleSandboxStopRequest(
      harness.controlRequest('stop', { token: harness.tokenFor(row) }),
      harness.dependencies
    );

    expect(noToken.status).toBe(400);
    expect(noId.status).toBe(400);
    expect(await noToken.json()).toMatchObject({ success: false });
    expect(noToken.headers.get('access-control-allow-origin')).toBe(CONTROL_ORIGIN);
  });

  test('TP15 a token for code generation A used with id B is rejected with 401', async () => {
    const harness = buildControlHarness();
    const rowA = harness.addCodeGeneration({ id: '00000000-0000-4000-8000-00000000000a' });
    harness.addCodeGeneration({ id: '00000000-0000-4000-8000-00000000000b' });

    const response = await handleSandboxHeartbeatRequest(
      harness.controlRequest('heartbeat', {
        token: harness.tokenFor(rowA),
        codeGenerationId: '00000000-0000-4000-8000-00000000000b',
      }),
      harness.dependencies
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ success: false });
  });

  test('TP15 a valid token whose owner no longer matches the row is rejected with 401', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      userId: 'user-1',
    });
    const tokenForSomeoneElse = harness.tokenFor({ ...row, userId: 'user-2' });

    const response = await handleSandboxStopRequest(
      harness.controlRequest('stop', { token: tokenForSomeoneElse, codeGenerationId: row.id }),
      harness.dependencies
    );

    expect(response.status).toBe(401);
  });

  test('TP15 a valid token for a code generation that does not exist is answered 404', async () => {
    const harness = buildControlHarness();
    const ghost = buildStoredCodeGeneration({ id: '00000000-0000-4000-8000-0000000000ff' });

    const response = await handleSandboxHeartbeatRequest(
      harness.controlRequest('heartbeat', {
        token: harness.tokenFor(ghost),
        codeGenerationId: ghost.id,
      }),
      harness.dependencies
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ success: false });
  });
});

describe('sandbox control server — request body and id validation', () => {
  /** Checks tokens against the harness clock so a freshly minted token is still valid. */
  function useHarnessClockForTokens(harness: ReturnType<typeof buildControlHarness>) {
    harness.dependencies.verifyControlToken = (token, expected) =>
      verifyCodeGenerationSandboxControlToken(token, expected, {
        secret: TEST_TOKEN_SECRET,
        now: harness.clock.now(),
      });
  }

  function postControl(route: 'heartbeat' | 'stop', init: { body?: string; query?: string }) {
    const url = new URL(`http://localhost:3006/sandbox/${route}`);
    if (init.query !== undefined) url.searchParams.set('codeGenerationId', init.query);
    return new Request(url.toString(), {
      method: 'POST',
      headers: { origin: CONTROL_ORIGIN, 'content-type': 'application/json' },
      body: init.body,
    });
  }

  test('a code generation id that is not a UUID is rejected with 400 before the token is checked', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({ id: CODE_GENERATION_ID });

    const response = await handleSandboxHeartbeatRequest(
      harness.controlRequest('heartbeat', {
        token: harness.tokenFor(row),
        codeGenerationId: 'cg-1',
      }),
      harness.dependencies
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      message: 'Code generation ID must be a UUID.',
    });
  });

  test('a JSON body carrying the token and code generation id is accepted', async () => {
    const harness = buildControlHarness();
    useHarnessClockForTokens(harness);
    const { row } = await addProjectPreview(harness, { status: 'ready' });

    const response = await handleSandboxHeartbeatRequest(
      postControl('heartbeat', {
        body: JSON.stringify({ token: harness.tokenFor(row), codeGenerationId: row.id }),
      }),
      harness.dependencies
    );

    expect(response.status).toBe(200);
  });

  test('a JSON body whose fields are not strings is rejected with 400', async () => {
    const harness = buildControlHarness();

    const response = await handleSandboxStopRequest(
      postControl('stop', { body: JSON.stringify({ token: 42, codeGenerationId: ['x'] }) }),
      harness.dependencies
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      message: 'Sandbox control token and code generation ID are required.',
    });
  });

  test('a plain-text body is not read as a token and the request is rejected with 400', async () => {
    const harness = buildControlHarness();
    useHarnessClockForTokens(harness);
    const row = harness.addCodeGeneration({ id: CODE_GENERATION_ID });

    const response = await handleSandboxHeartbeatRequest(
      postControl('heartbeat', { body: harness.tokenFor(row), query: row.id }),
      harness.dependencies
    );

    expect(response.status).toBe(400);
  });
});

describe('sandbox control server — heartbeat for a project', () => {
  // TP16 (R9)
  test('TP16 a heartbeat for a ready preview records presence and enqueues nothing', async () => {
    const harness = buildControlHarness();
    const { row, sandboxId } = await addProjectPreview(harness, { status: 'ready' });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'ready',
    });
    expect(harness.repository.sessionById('session-1')!.lastHeartbeatAt).toEqual(
      harness.clock.now()
    );
    expect(harness.queue.enqueuedJobs).toEqual([]);
    // Presence is a timestamp only: the heartbeat itself does not touch E2B (D9).
    expect(harness.gateway.sandboxes.get(sandboxId)!.timeoutMs).toBe(1_000);
  });

  // TP17 (R9, E3)
  test('TP17 two heartbeats for a paused preview enqueue exactly one resume of the HEAD revision', async () => {
    const harness = buildControlHarness();
    const { row, sandboxId } = await addProjectPreview(harness, { status: 'paused' });

    const first = await harness.heartbeat(row);
    harness.clock.advanceByMilliseconds(5_000);
    const second = await harness.heartbeat(row);

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ success: true, sandboxId, status: 'paused' });
    expect(second.body).toMatchObject({ success: true, status: 'paused' });
    expect(harness.repository.sessionById('session-1')!.lastHeartbeatAt).toEqual(
      harness.clock.now()
    );
    expect(harness.queue.enqueuedJobs).toEqual([
      {
        jobId: buildPreviewEnsureJobId('project-1', 'revision-5'),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload: {
          kind: 'preview.ensure',
          projectId: 'project-1',
          userId: 'user-1',
          revisionId: 'revision-5',
          triggeredByTurnId: null,
          reason: 'heartbeat_resume',
        },
      },
    ]);
  });

  test('TP17 a heartbeat for a project whose session is gone asks for a new preview (resuming)', async () => {
    const harness = buildControlHarness();
    harness.repository.projects.push({
      id: 'project-1',
      userId: 'user-1',
      headRevisionId: 'revision-5',
    });
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-1',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId: null,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'resuming',
    });
    expect(harness.queue.enqueuedJobs.map((job) => job.payload)).toEqual([
      expect.objectContaining({
        kind: 'preview.ensure',
        reason: 'heartbeat_resume',
        revisionId: 'revision-5',
      }),
    ]);
  });

  // TP18 (R9, E4)
  test('TP18 a heartbeat while the first generation still runs (no HEAD, no session) enqueues nothing', async () => {
    const harness = buildControlHarness();
    harness.repository.projects.push({ id: 'project-1', userId: 'user-1', headRevisionId: null });
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-1',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId: null,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'none',
    });
    expect(harness.queue.enqueuedJobs).toEqual([]);
  });

  // TP22 (R13, E12)
  test('TP22 Redis down while resuming still answers 200 with the session status', async () => {
    const harness = buildControlHarness({ previewJobQueue: new FailingJobQueue() });
    const { row, sandboxId } = await addProjectPreview(harness, { status: 'paused' });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'paused',
    });
    expect(harness.repository.sessionById('session-1')!.lastHeartbeatAt).toEqual(
      harness.clock.now()
    );
  });

  // TP24 (R9)
  test('TP24 a heartbeat for a code generation whose project was deleted answers 200 none', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-deleted',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId: null,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'none',
    });
    expect(harness.queue.enqueuedJobs).toEqual([]);
  });

  // TP25 (R13, R9)
  test('TP25 Redis down with no session does not claim a resume: 200 with status none', async () => {
    const harness = buildControlHarness({ previewJobQueue: new FailingJobQueue() });
    harness.repository.projects.push({
      id: 'project-1',
      userId: 'user-1',
      headRevisionId: 'revision-5',
    });
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-1',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId: null,
      timeoutMs: PRESENCE_WINDOW_MS,
      status: 'none',
    });
  });
});

describe('sandbox control server — legacy rows without a project', () => {
  // TP19 (R10, E11)
  test('TP19 a heartbeat for a legacy row extends its sandbox by the legacy timeout', async () => {
    const harness = buildControlHarness();
    harness.legacyClient.liveSandboxTimeouts.set('legacy-sandbox', null);
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-0000000000aa',
      projectId: null,
      sandboxId: 'legacy-sandbox',
      sandboxErrorMessage: 'old error',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      sandboxId: 'legacy-sandbox',
      timeoutMs: LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS,
    });
    expect(harness.legacyClient.liveSandboxTimeouts.get('legacy-sandbox')).toBe(
      LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS
    );
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-0000000000aa')!
        .sandboxErrorMessage
    ).toBeNull();
  });

  test('TP19 a heartbeat for a stopped legacy row answers stopped: true', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-0000000000aa',
      projectId: null,
      sandboxId: 'legacy-sandbox',
      sandboxStatus: 'stopped',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, sandboxId: 'legacy-sandbox', stopped: true });
  });

  test('TP19 a heartbeat for a legacy sandbox E2B no longer has answers 404 and marks the row failed', async () => {
    const harness = buildControlHarness();
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-0000000000aa',
      projectId: null,
      sandboxId: 'legacy-sandbox-gone',
    });

    const { status, body } = await harness.heartbeat(row);

    expect(status).toBe(404);
    expect(body).toMatchObject({ success: false });
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-0000000000aa')!.sandboxStatus
    ).toBe('failed');
  });

  // TP21 (R12)
  test('TP21 a stop for a legacy row kills its sandbox and marks the row stopped', async () => {
    const harness = buildControlHarness();
    harness.legacyClient.liveSandboxTimeouts.set('legacy-sandbox', null);
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-0000000000aa',
      projectId: null,
      sandboxId: 'legacy-sandbox',
    });

    const { status, body } = await harness.stop(row);

    expect(status).toBe(200);
    expect(body).toEqual({ success: true, stopped: true, sandboxId: 'legacy-sandbox' });
    expect(harness.legacyClient.liveSandboxTimeouts.has('legacy-sandbox')).toBe(false);
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-0000000000aa')!.sandboxStatus
    ).toBe('stopped');
  });
});

describe('sandbox control server — stop for a project', () => {
  // TP20 (R11, E14)
  test('TP20 a stop kills the session sandbox, stops the session and the legacy row, and announces both', async () => {
    const harness = buildControlHarness();
    const { row, sandboxId } = await addProjectPreview(harness, { status: 'ready' });

    const { status, body } = await harness.stop(row);

    expect(status).toBe(200);
    expect(body).toEqual({ success: true, stopped: true, sandboxId });
    expect(await harness.gateway.getSandboxState(sandboxId)).toBe('missing');
    expect(harness.repository.sessionById('session-1')!.status).toBe('stopped');
    expect(harness.repository.sessionById('session-1')!.endedAt).toEqual(harness.clock.now());
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-000000000001')!.sandboxStatus
    ).toBe('stopped');
    expect(harness.projectEvents).toEqual([
      expect.objectContaining({
        type: 'preview_status',
        projectId: 'project-1',
        status: 'stopped',
      }),
    ]);
    expect(harness.legacyEvents).toEqual([
      expect.objectContaining({
        type: 'sandbox_status',
        codeGenerationId: '00000000-0000-4000-8000-000000000001',
        planId: 'plan-1',
        status: 'stopped',
        message: 'Preview sandbox stopped.',
        sandboxId,
        workerId: 'codegen-control',
      }),
    ]);
  });

  // TP26 (R11, E14)
  test('TP26 a stop with no active session answers 200 with no sandbox and marks the row stopped', async () => {
    const harness = buildControlHarness();
    harness.repository.projects.push({
      id: 'project-1',
      userId: 'user-1',
      headRevisionId: 'revision-5',
    });
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-1',
    });

    const { status, body } = await harness.stop(row);

    expect(status).toBe(200);
    expect(body).toEqual({ success: true, stopped: true, sandboxId: null });
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-000000000001')!.sandboxStatus
    ).toBe('stopped');
  });

  test('TP26 a repeated stop (mobile unmount fires twice) announces preview_status stopped only once', async () => {
    const harness = buildControlHarness();
    const { row } = await addProjectPreview(harness, { status: 'ready' });

    const first = await harness.stop(row);
    const second = await harness.stop(row);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ success: true, stopped: true });
    expect(harness.projectEvents.filter((event) => event.type === 'preview_status')).toHaveLength(
      1
    );
  });

  // TP27 (R11)
  test('TP27 an E2B error while killing a project preview leaves the session active and announces nothing', async () => {
    const harness = buildControlHarness();
    const brokenGateway = new (class extends InMemorySandboxGateway {
      override async killSandbox(): Promise<'killed' | 'missing'> {
        throw new Error('E2B request timed out');
      }
    })();
    harness.dependencies.sandboxGateway = brokenGateway;
    const { sandboxId } = await brokenGateway.createSandbox({
      templateAlias: 'unlovable-vite',
      metadata: {},
      timeoutMs: 1_000,
    });
    harness.repository.sessions.push(
      buildStoredSession({ id: 'session-1', projectId: 'project-1', sandboxId, status: 'ready' })
    );
    const row = harness.addCodeGeneration({
      id: '00000000-0000-4000-8000-000000000001',
      projectId: 'project-1',
      sandboxId,
    });

    await expect(
      handleSandboxStopRequest(
        harness.controlRequest('stop', { token: harness.tokenFor(row), codeGenerationId: row.id }),
        harness.dependencies
      )
    ).rejects.toThrow('E2B request timed out');

    expect(harness.repository.sessionById('session-1')!.status).toBe('ready');
    expect(
      harness.repository.codeGenerationById('00000000-0000-4000-8000-000000000001')!.sandboxStatus
    ).toBe('ready');
    expect(harness.projectEvents).toEqual([]);
    expect(harness.legacyEvents).toEqual([]);
  });
});
