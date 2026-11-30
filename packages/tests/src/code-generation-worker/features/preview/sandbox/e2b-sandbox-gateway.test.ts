/**
 * Spec 08 (001-architecture-revamp) TP04–TP06: the E2B gateway maps the SDK onto the
 * SandboxGateway contract. A fake SDK class with the same static methods stands in for `e2b`.
 */
/**
 * Spec 08 (001-architecture-revamp) TP04–TP06: the E2B gateway maps the SDK onto the
 * SandboxGateway contract. A fake SDK class with the same static methods stands in for `e2b`.
 */
import { describe, expect, test } from 'bun:test';
import { E2bSandboxGateway } from 'code-generation-worker/src/features/preview/sandbox/e2b-sandbox-gateway.ts';
import { CommandExitError, SandboxNotFoundError } from 'e2b';

type SdkCall = { method: string; args: unknown[] };
type GatewayOptions = ConstructorParameters<typeof E2bSandboxGateway>[0];

type FakeSdkBehaviour = {
  notFound?: boolean;
  commandRun?: (command: string, options: Record<string, unknown>) => Promise<unknown>;
};

/** Builds a fake `Sandbox` class: static methods record their arguments and answer as scripted. */
function createFakeSandboxSdk(behaviour: FakeSdkBehaviour = {}) {
  const calls: SdkCall[] = [];
  const notFound = () => {
    throw new SandboxNotFoundError('Sandbox sbx-1 not found');
  };
  const fakeInstance = {
    sandboxId: 'sbx-1',
    files: {
      write: async (...args: unknown[]) => {
        calls.push({ method: 'files.write', args });
      },
      remove: async (...args: unknown[]) => {
        calls.push({ method: 'files.remove', args });
      },
    },
    commands: {
      run: async (command: string, options: Record<string, unknown>) => {
        calls.push({ method: 'commands.run', args: [command, options] });
        if (behaviour.commandRun) return behaviour.commandRun(command, options);
        return { exitCode: 0, stdout: 'ok', stderr: '' };
      },
    },
    getHost: (port: number) => `${port}-sbx-1.e2b.app`,
  };

  const FakeSandbox = {
    create: async (...args: unknown[]) => {
      calls.push({ method: 'create', args });
      return fakeInstance;
    },
    getInfo: async (...args: unknown[]) => {
      calls.push({ method: 'getInfo', args });
      if (behaviour.notFound) notFound();
      return { sandboxId: 'sbx-1', state: 'paused' };
    },
    connect: async (...args: unknown[]) => {
      calls.push({ method: 'connect', args });
      if (behaviour.notFound) notFound();
      return fakeInstance;
    },
    setTimeout: async (...args: unknown[]) => {
      calls.push({ method: 'setTimeout', args });
      if (behaviour.notFound) notFound();
    },
    pause: async (...args: unknown[]) => {
      calls.push({ method: 'pause', args });
      if (behaviour.notFound) notFound();
      return true;
    },
    kill: async (...args: unknown[]) => {
      calls.push({ method: 'kill', args });
      if (behaviour.notFound) notFound();
      return true;
    },
  };

  return { calls, sandboxSdk: FakeSandbox as unknown as GatewayOptions['sandboxSdk'] };
}

function createGateway(behaviour: FakeSdkBehaviour = {}, secure = true) {
  const fake = createFakeSandboxSdk(behaviour);
  const gateway = new E2bSandboxGateway({
    sandboxSdk: fake.sandboxSdk,
    secure,
    requestTimeoutMs: 5_000,
  });
  return { gateway, calls: fake.calls };
}

describe('E2bSandboxGateway.createSandbox', () => {
  test('TP04 creates a pausing sandbox with the secure flag, metadata and timeout and returns its id', async () => {
    const { gateway, calls } = createGateway({}, true);

    const created = await gateway.createSandbox({
      templateAlias: 'unlovable-vite-dev',
      metadata: { app: 'unlovable', projectId: 'project-1', sessionId: 'session-1' },
      timeoutMs: 600_000,
    });

    expect(created).toEqual({ sandboxId: 'sbx-1' });
    const createCall = calls.find((call) => call.method === 'create');
    expect(createCall?.args[0]).toBe('unlovable-vite-dev');
    expect(createCall?.args[1]).toMatchObject({
      metadata: { app: 'unlovable', projectId: 'project-1', sessionId: 'session-1' },
      timeoutMs: 600_000,
      secure: true,
      lifecycle: { onTimeout: 'pause' },
    });
  });

  test('TP04 passes secure: false through when configured off', async () => {
    const { gateway, calls } = createGateway({}, false);

    await gateway.createSandbox({
      templateAlias: 'unlovable-next-dev',
      metadata: {},
      timeoutMs: 1,
    });

    expect(calls.find((call) => call.method === 'create')?.args[1]).toMatchObject({
      secure: false,
      lifecycle: { onTimeout: 'pause' },
    });
  });
});

describe('E2bSandboxGateway when E2B no longer knows the sandbox', () => {
  test('TP05 state, connect, extend, pause and kill all answer missing instead of throwing', async () => {
    const { gateway } = createGateway({ notFound: true });

    expect(await gateway.getSandboxState('sbx-1')).toBe('missing');
    expect(await gateway.connectToSandbox('sbx-1')).toBe('missing');
    expect(await gateway.extendSandboxTimeout('sbx-1', 60_000)).toBe('missing');
    expect(await gateway.pauseSandbox('sbx-1')).toBe('missing');
    expect(await gateway.killSandbox('sbx-1')).toBe('missing');
  });

  test('TP05 a known sandbox reports its SDK state', async () => {
    const { gateway } = createGateway();

    expect(await gateway.getSandboxState('sbx-1')).toBe('paused');
    expect(await gateway.connectToSandbox('sbx-1')).toBe('connected');
    expect(await gateway.killSandbox('sbx-1')).toBe('killed');
  });
});

describe('E2bSandboxGateway commands', () => {
  test('TP06 a command that exits non-zero returns its exit code and output instead of throwing', async () => {
    const { gateway } = createGateway({
      commandRun: async () => {
        throw new CommandExitError({
          exitCode: 2,
          stdout: 'partial output',
          stderr: 'error: package "nope" not found',
          error: 'exit status 2',
        });
      },
    });
    await gateway.connectToSandbox('sbx-1');

    const result = await gateway.runCommand('sbx-1', {
      command: 'bun install',
      cwd: '/home/user/app',
      timeoutMs: 120_000,
    });

    expect(result).toEqual({
      exitCode: 2,
      stdout: 'partial output',
      stderr: 'error: package "nope" not found',
    });
  });

  test('TP32 a command the SDK aborts with a timeout error resolves with a non-zero exit code', async () => {
    const { gateway } = createGateway({
      commandRun: async () => {
        throw new Error('[deadline_exceeded] the operation timed out');
      },
    });
    await gateway.connectToSandbox('sbx-1');

    const result = await gateway.runCommand('sbx-1', {
      command: 'bun install',
      cwd: '/home/user/app',
      timeoutMs: 1_000,
    });

    expect(result.exitCode).not.toBe(0);
  });

  test('TP06 a successful command returns exit code 0 and its output', async () => {
    const { gateway } = createGateway();
    await gateway.connectToSandbox('sbx-1');

    const result = await gateway.runCommand('sbx-1', {
      command: 'echo ok',
      cwd: '/home/user/app',
      timeoutMs: 1_000,
    });

    expect(result).toEqual({ exitCode: 0, stdout: 'ok', stderr: '' });
  });

  test('TP06 a background command that rejects later never rejects the caller or goes unhandled', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const { gateway } = createGateway({
        commandRun: async () => {
          await Bun.sleep(1);
          throw new Error('dev server process exited');
        },
      });
      await gateway.connectToSandbox('sbx-1');

      await gateway.startBackgroundCommand('sbx-1', {
        command: 'bun run dev',
        cwd: '/home/user/app',
      });
      await Bun.sleep(20);

      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
