import { describe, expect, test } from 'bun:test';

import {
  createCodeGenerationSandboxControlToken,
  verifyCodeGenerationSandboxControlToken,
} from '@repo/service-integrations/plans';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemorySandboxGateway } from '../../../testing/in-memory-sandbox-gateway';
import {
  buildStoredCodeGeneration,
  InMemoryPresenceSessionRepository,
} from '../../preview-presence/__fixtures__/in-memory-presence-session-repository';

import type { PreviewJobPayload } from '@repo/shared-types';
import type { LegacySandboxClient } from '@repo/shared-types/code-generation-worker/features/code-generation/sandbox/sandbox-control-server';
import type { SandboxControlDependencies } from 'code-generation-worker/src/features/code-generation/sandbox/sandbox-control-server.ts';

// The production module wires @repo/database at import time; a placeholder URL lets it load.
// No query is ever sent: every dependency below is an in-memory fake.
process.env.DATABASE_URL ??= 'postgresql://unit-test:unused@127.0.0.1:1/unused';
const { handleSandboxHeartbeatRequest, handleSandboxStopRequest } =
  await import('code-generation-worker/src/features/code-generation/sandbox/sandbox-control-server.ts');

const TEST_TOKEN_SECRET = 'sandbox-control-test-secret-0123456789abcdef';
const CONTROL_ORIGIN = 'http://localhost:3001';
const E2B_FAILURE_MESSAGE = 'E2B request timed out';

/** Stands in for the e2b `Sandbox` statics when the E2B API fails with a non-not-found error. */
class UnavailableLegacySandboxClient implements LegacySandboxClient {
  async setTimeout(): Promise<void> {
    throw new Error(E2B_FAILURE_MESSAGE);
  }

  async kill(): Promise<unknown> {
    throw new Error(E2B_FAILURE_MESSAGE);
  }
}

function buildLegacyFailureHarness() {
  const clock = new FakeClock(new Date('2026-11-28T12:00:00.000Z'));
  const repository = new InMemoryPresenceSessionRepository();

  const dependencies: SandboxControlDependencies = {
    presenceRepository: repository,
    sandboxGateway: new InMemorySandboxGateway(),
    legacySandboxClient: new UnavailableLegacySandboxClient(),
    previewJobQueue: new InMemoryJobQueueProducer<PreviewJobPayload>(),
    verifyControlToken: (token, expected) =>
      verifyCodeGenerationSandboxControlToken(token, expected, {
        secret: TEST_TOKEN_SECRET,
        now: clock.now(),
      }),
    publishProjectEventSafely: async () => {},
    publishLegacyCodegenEventSafely: async () => {},
    clock,
    previewPresenceWindowMs: 90_000,
    allowedOrigins: [CONTROL_ORIGIN],
  };

  const row = buildStoredCodeGeneration({
    id: '00000000-0000-4000-8000-0000000000aa',
    projectId: null,
    sandboxId: 'legacy-sandbox',
    sandboxStatus: 'ready',
    sandboxErrorMessage: null,
  });
  repository.codeGenerations.push(row);

  function controlRequest(route: 'heartbeat' | 'stop'): Request {
    const token = createCodeGenerationSandboxControlToken(
      { codeGenerationId: row.id, userId: row.userId, planId: row.planId, jobId: row.jobId ?? '' },
      { secret: TEST_TOKEN_SECRET, now: clock.now() }
    ).token;
    const url = new URL(`http://localhost:3006/sandbox/${route}`);
    url.searchParams.set('codeGenerationId', row.id);
    return new Request(url.toString(), {
      method: 'POST',
      headers: { origin: CONTROL_ORIGIN, authorization: `Bearer ${token}` },
    });
  }

  return { repository, dependencies, controlRequest };
}

describe('sandbox control server — legacy rows when E2B fails', () => {
  test('a legacy heartbeat whose E2B call fails marks the row failed and rejects so the server answers 500', async () => {
    const harness = buildLegacyFailureHarness();

    const outcome = handleSandboxHeartbeatRequest(
      harness.controlRequest('heartbeat'),
      harness.dependencies
    );

    await expect(outcome).rejects.toThrow(E2B_FAILURE_MESSAGE);
    const stored = harness.repository.codeGenerationById('00000000-0000-4000-8000-0000000000aa')!;
    expect(stored.sandboxStatus).toBe('failed');
    expect(stored.sandboxErrorMessage).toBe(E2B_FAILURE_MESSAGE);
  });

  test('a legacy stop whose E2B kill fails marks the row failed, not stopped, and rejects so the server answers 500', async () => {
    const harness = buildLegacyFailureHarness();

    const outcome = handleSandboxStopRequest(harness.controlRequest('stop'), harness.dependencies);

    await expect(outcome).rejects.toThrow(E2B_FAILURE_MESSAGE);
    const stored = harness.repository.codeGenerationById('00000000-0000-4000-8000-0000000000aa')!;
    expect(stored.sandboxStatus).toBe('failed');
    expect(stored.sandboxErrorMessage).toBe(E2B_FAILURE_MESSAGE);
  });
});
