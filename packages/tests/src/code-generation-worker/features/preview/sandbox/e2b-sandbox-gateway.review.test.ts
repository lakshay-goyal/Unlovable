/**
 * Spec 08 review (001-architecture-revamp) F6, F13: the gateway reads e2b 2.28's real
 * not-found answers (`Sandbox.kill` resolves `false` on 404) and drops cached handles of
 * sandboxes E2B no longer knows.
 */
/**
 * Spec 08 review (001-architecture-revamp) F6, F13: the gateway reads e2b 2.28's real
 * not-found answers (`Sandbox.kill` resolves `false` on 404) and drops cached handles of
 * sandboxes E2B no longer knows.
 */
import { describe, expect, test } from 'bun:test';
import { E2bSandboxGateway } from 'code-generation-worker/src/features/preview/sandbox/e2b-sandbox-gateway.ts';
import { SandboxNotFoundError } from 'e2b';

type GatewayOptions = ConstructorParameters<typeof E2bSandboxGateway>[0];

/** Fake `Sandbox` statics shaped like e2b 2.28: kill answers false on 404, the rest throw not-found. */
function createGateway() {
  const state = { isKnown: true, writes: 0 };
  const notFound = () => {
    throw new SandboxNotFoundError('Sandbox sbx-1 not found');
  };
  const instance = {
    sandboxId: 'sbx-1',
    files: {
      write: async () => {
        state.writes += 1;
      },
      remove: async () => {},
    },
    commands: { run: async () => ({ exitCode: 0, stdout: '', stderr: '' }) },
    getHost: (port: number) => `${port}-sbx-1.e2b.app`,
  };
  const FakeSandbox = {
    create: async () => instance,
    connect: async () => {
      if (!state.isKnown) notFound();
      return instance;
    },
    getInfo: async () => {
      if (!state.isKnown) notFound();
      return { sandboxId: 'sbx-1', state: 'running' };
    },
    setTimeout: async () => {
      if (!state.isKnown) notFound();
    },
    pause: async () => {
      if (!state.isKnown) notFound();
      return true;
    },
    kill: async () => state.isKnown,
  };
  const gateway = new E2bSandboxGateway({
    sandboxSdk: FakeSandbox as unknown as GatewayOptions['sandboxSdk'],
    secure: true,
    requestTimeoutMs: 5_000,
  });
  return { gateway, state };
}

describe('E2bSandboxGateway review', () => {
  test('F6 kill reports missing when E2B answers false for an unknown sandbox', async () => {
    const { gateway, state } = createGateway();
    state.isKnown = false;

    expect(await gateway.killSandbox('sbx-1')).toBe('missing');
  });

  test('F6 kill reports killed when E2B answers true', async () => {
    const { gateway } = createGateway();

    expect(await gateway.killSandbox('sbx-1')).toBe('killed');
  });

  test('F13 after E2B reports the sandbox missing on extend, file writes no longer use the stale handle', async () => {
    const { gateway, state } = createGateway();
    await gateway.createSandbox({
      templateAlias: 'unlovable-vite-dev',
      metadata: {},
      timeoutMs: 1,
    });
    state.isKnown = false;

    expect(await gateway.extendSandboxTimeout('sbx-1', 60_000)).toBe('missing');
    await expect(
      gateway.writeFiles('sbx-1', [{ path: '/home/user/app/a.ts', content: 'a' }])
    ).rejects.toThrow('Sandbox sbx-1 is not available.');
    expect(state.writes).toBe(0);
  });
});
