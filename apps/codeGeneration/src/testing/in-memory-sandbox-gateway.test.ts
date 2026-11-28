import { describe, expect, test } from 'bun:test';

import { InMemorySandboxGateway } from './in-memory-sandbox-gateway';

async function createRunningSandbox(gateway: InMemorySandboxGateway) {
  return gateway.createSandbox({
    templateAlias: 'unlovable-vite',
    metadata: { projectId: 'project-1' },
    timeoutMs: 300_000,
  });
}

describe('InMemorySandboxGateway', () => {
  // TP27 (R9)
  test('TP27 a new sandbox is running and a paused one resumes on connect', async () => {
    const gateway = new InMemorySandboxGateway();
    const { sandboxId } = await createRunningSandbox(gateway);

    expect(await gateway.getSandboxState(sandboxId)).toBe('running');
    expect(await gateway.pauseSandbox(sandboxId)).toBe('paused');
    expect(await gateway.getSandboxState(sandboxId)).toBe('paused');
    expect(gateway.pausedSandboxIds).toContain(sandboxId);

    expect(await gateway.connectToSandbox(sandboxId)).toBe('connected');
    expect(await gateway.getSandboxState(sandboxId)).toBe('running');
  });

  test('TP27 a sandbox marked missing reports missing on every call', async () => {
    const gateway = new InMemorySandboxGateway();
    const { sandboxId } = await createRunningSandbox(gateway);
    gateway.markSandboxMissing(sandboxId);

    expect(await gateway.getSandboxState(sandboxId)).toBe('missing');
    expect(await gateway.connectToSandbox(sandboxId)).toBe('missing');
    expect(await gateway.extendSandboxTimeout(sandboxId, 1_000)).toBe('missing');
    expect(await gateway.pauseSandbox(sandboxId)).toBe('missing');
    expect(await gateway.killSandbox(sandboxId)).toBe('missing');
    expect(await gateway.getSandboxState('never-created')).toBe('missing');
  });

  test('TP27 killing a sandbox makes it missing', async () => {
    const gateway = new InMemorySandboxGateway();
    const { sandboxId } = await createRunningSandbox(gateway);

    expect(await gateway.killSandbox(sandboxId)).toBe('killed');
    expect(await gateway.getSandboxState(sandboxId)).toBe('missing');
  });

  test('TP27 a command matching a scripted substring returns the scripted result', async () => {
    const gateway = new InMemorySandboxGateway();
    const { sandboxId } = await createRunningSandbox(gateway);
    const scripted = { exitCode: 1, stdout: '', stderr: 'npm ERR! missing script' };
    gateway.scriptCommandResult('npm install', scripted);

    expect(
      await gateway.runCommand(sandboxId, {
        command: 'cd /app && npm install --no-audit',
        cwd: '/app',
        timeoutMs: 1_000,
      })
    ).toEqual(scripted);
  });

  test('TP27 background commands are recorded', async () => {
    const gateway = new InMemorySandboxGateway();
    const { sandboxId } = await createRunningSandbox(gateway);

    await gateway.startBackgroundCommand(sandboxId, { command: 'npm run dev', cwd: '/app' });

    expect(gateway.startedBackgroundCommands).toEqual([
      expect.objectContaining({ sandboxId, command: 'npm run dev' }),
    ]);
  });
});
