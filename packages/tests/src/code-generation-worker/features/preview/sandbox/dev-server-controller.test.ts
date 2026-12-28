/**
 * Spec 08 (001-architecture-revamp) TP07, TP08, TP33, TP40: restarting the preview dev server
 * inside the sandbox, capping what its stderr publishes, and turning probe output into a verdict.
 */
/**
 * Spec 08 (001-architecture-revamp) TP07, TP08, TP33, TP40: restarting the preview dev server
 * inside the sandbox, capping what its stderr publishes, and turning probe output into a verdict.
 */
import { describe, expect, test } from 'bun:test';
import { DevServerController } from 'code-generation-worker/src/features/preview/sandbox/dev-server-controller.ts';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';
import {
  PREVIEW_DEV_SERVER_KILL_COMMAND,
  PREVIEW_STDERR_STAGE_LOG_LIMIT,
  PREVIEW_STDERR_TAIL_MAX_CHARACTERS,
} from '@repo/utils/constants/generation/preview';

import { RecordingSandboxGateway } from '../__fixtures__/recording-sandbox-gateway';

import type { PublishPreviewStageLog } from '@repo/shared-types/code-generation-worker/features/preview/sandbox/dev-server-controller';

const viteTemplate = CODEGEN_PREVIEW_TEMPLATES.reactjs;
const nextTemplate = CODEGEN_PREVIEW_TEMPLATES.nextjs;
const previewHost = '3000-sbx-1.e2b.app';

type PublishedStageLog = Parameters<PublishPreviewStageLog>[0];

function createController(publishStageLog?: PublishPreviewStageLog) {
  const sandboxGateway = new RecordingSandboxGateway();
  sandboxGateway.seedSandbox('sbx-1', 'running');
  const publishedLogs: PublishedStageLog[] = [];
  const controller = new DevServerController({
    sandboxGateway,
    publishStageLog:
      publishStageLog ??
      (async (input) => {
        publishedLogs.push(input);
      }),
  });
  return { controller, sandboxGateway, publishedLogs };
}

describe('DevServerController.restartDevServer', () => {
  test('TP07 kills the old dev server, then starts the template start command with the Vite allowed-host env', async () => {
    const { controller, sandboxGateway } = createController();

    await controller.restartDevServer({ sandboxId: 'sbx-1', template: viteTemplate, previewHost });

    expect(sandboxGateway.ranCommands[0]).toMatchObject({
      command: PREVIEW_DEV_SERVER_KILL_COMMAND,
      cwd: viteTemplate.appDir,
    });
    expect(sandboxGateway.startedProcesses).toHaveLength(1);
    expect(sandboxGateway.startedProcesses[0]).toMatchObject({
      command: viteTemplate.startCommand,
      cwd: viteTemplate.appDir,
      envs: { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: previewHost },
    });
    expect(sandboxGateway.timeline).toEqual([
      `run:${PREVIEW_DEV_SERVER_KILL_COMMAND}`,
      `start:${viteTemplate.startCommand}`,
    ]);
  });

  test('TP07 a Next.js template starts without the Vite env', async () => {
    const { controller, sandboxGateway } = createController();

    await controller.restartDevServer({ sandboxId: 'sbx-1', template: nextTemplate, previewHost });

    expect(sandboxGateway.startedProcesses[0]?.command).toBe(nextTemplate.startCommand);
    expect(sandboxGateway.startedProcesses[0]?.envs).toBeUndefined();
  });

  test('TP07 keeps only the last 6 000 stderr characters and publishes at most 50 stderr stage logs', async () => {
    const { controller, sandboxGateway, publishedLogs } = createController();
    await controller.restartDevServer({ sandboxId: 'sbx-1', template: viteTemplate, previewHost });
    const startedProcess = sandboxGateway.startedProcesses[0];
    expect(typeof startedProcess?.onStderr).toBe('function');

    for (let chunkNumber = 0; chunkNumber < 60; chunkNumber += 1) {
      startedProcess?.onStderr?.(
        `chunk-${String(chunkNumber).padStart(2, '0')}:${'x'.repeat(191)}`
      );
    }
    await Bun.sleep(0);

    const tail = controller.readStderrTail();
    expect(tail).toHaveLength(PREVIEW_STDERR_TAIL_MAX_CHARACTERS);
    expect(tail.endsWith(`chunk-59:${'x'.repeat(191)}`)).toBe(true);
    expect(publishedLogs).toHaveLength(PREVIEW_STDERR_STAGE_LOG_LIMIT);
    for (const log of publishedLogs) {
      expect(log).toMatchObject({ stage: 'preview.dev_server.stderr', level: 'warn' });
    }
  });

  test('TP07 a restart starts a fresh stderr tail and a fresh stage-log budget', async () => {
    const { controller, sandboxGateway, publishedLogs } = createController();
    await controller.restartDevServer({ sandboxId: 'sbx-1', template: viteTemplate, previewHost });
    for (let chunkNumber = 0; chunkNumber < 60; chunkNumber += 1) {
      sandboxGateway.startedProcesses[0]?.onStderr?.('old error\n');
    }

    await controller.restartDevServer({ sandboxId: 'sbx-1', template: viteTemplate, previewHost });
    sandboxGateway.startedProcesses[1]?.onStderr?.('new error\n');
    await Bun.sleep(0);

    expect(controller.readStderrTail()).toBe('new error\n');
    expect(publishedLogs).toHaveLength(PREVIEW_STDERR_STAGE_LOG_LIMIT + 1);
  });

  test('TP40 a stderr publisher that rejects causes no unhandled rejection and the caps still hold', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      let publishAttempts = 0;
      const { controller, sandboxGateway } = createController(async () => {
        publishAttempts += 1;
        throw new Error('Redis is down');
      });
      await controller.restartDevServer({
        sandboxId: 'sbx-1',
        template: viteTemplate,
        previewHost,
      });

      for (let chunkNumber = 0; chunkNumber < 60; chunkNumber += 1) {
        sandboxGateway.startedProcesses[0]?.onStderr?.('y'.repeat(200));
      }
      await Bun.sleep(20);

      expect(unhandled).toEqual([]);
      expect(publishAttempts).toBe(PREVIEW_STDERR_STAGE_LOG_LIMIT);
      expect(controller.readStderrTail()).toHaveLength(PREVIEW_STDERR_TAIL_MAX_CHARACTERS);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('DevServerController.probeDevServer', () => {
  const cases = [
    { stdout: 'HEALTHY\n', verdict: 'healthy' },
    { stdout: 'UP\n', verdict: 'up' },
    { stdout: 'DOWN\n', verdict: 'down' },
  ] as const;

  for (const probeCase of cases) {
    test(`TP08 probe output ${probeCase.stdout.trim()} means ${probeCase.verdict}`, async () => {
      const { controller, sandboxGateway } = createController();
      sandboxGateway.scriptCommandResult('curl', {
        exitCode: 0,
        stdout: probeCase.stdout,
        stderr: '',
      });

      const verdict = await controller.probeDevServer({
        sandboxId: 'sbx-1',
        template: viteTemplate,
        timeoutMs: 90_000,
      });

      expect(verdict).toBe(probeCase.verdict);
      const probeCommand = sandboxGateway.commandsContaining('curl')[0];
      expect(probeCommand?.command).toContain(`http://127.0.0.1:${viteTemplate.port}`);
      expect(probeCommand?.timeoutMs).toBe(90_000);
    });
  }

  const probeWithCheckResult = async (
    checkResult: { exitCode: number; stdout: string },
    template: typeof viteTemplate | typeof nextTemplate = viteTemplate
  ) => {
    const { controller, sandboxGateway } = createController();
    sandboxGateway.scriptCommandResult('curl', { exitCode: 0, stdout: 'HEALTHY\n', stderr: '' });
    sandboxGateway.scriptCommandResult('vite build', { ...checkResult, stderr: '' });
    const verdict = await controller.probeDevServer({
      sandboxId: 'sbx-1',
      template,
      timeoutMs: 90_000,
    });
    return { verdict, stderrTail: controller.readStderrTail() };
  };

  test('a Vite app that does not build is up, not healthy, and keeps the build error for the repair', async () => {
    const error = 'Rollup failed to resolve import "clsx" from "src/lib/utils.ts"';

    const outcome = await probeWithCheckResult({ exitCode: 1, stdout: error });

    expect(outcome.verdict).toBe('up');
    expect(outcome.stderrTail).toContain(error);
  });

  for (const exitCode of [124, 137]) {
    test(`a check stopped with exit code ${exitCode} says nothing about the app, so it stays healthy`, async () => {
      const outcome = await probeWithCheckResult({ exitCode, stdout: 'Killed' });

      expect(outcome).toEqual({ verdict: 'healthy', stderrTail: '' });
    });
  }

  test('a Next.js app is judged by its own response, without a separate build', async () => {
    const outcome = await probeWithCheckResult({ exitCode: 1, stdout: 'unused' }, nextTemplate);

    expect(outcome.verdict).toBe('healthy');
  });

  test('TP33 a probe command that throws (E2B timeout) means down', async () => {
    const { controller, sandboxGateway } = createController();
    sandboxGateway.beforeCommand('curl', async () => {
      throw new Error('[deadline_exceeded] the operation timed out');
    });

    const verdict = await controller.probeDevServer({
      sandboxId: 'sbx-1',
      template: viteTemplate,
      timeoutMs: 1_000,
    });

    expect(verdict).toBe('down');
  });
});
