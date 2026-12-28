/**
 * Spec 08 review (001-architecture-revamp) F2: the probe script must print its verdict before
 * E2B aborts it at `timeoutMs`. The fake sandbox runs the real script with `bash`, but `curl`,
 * `sleep` and `date` are shell-function stubs that move a simulated clock instead of waiting, so the test is
 * deterministic and opens no network connection. A script that is still running when the
 * simulated clock passes `timeoutMs` is reported the way the E2B gateway reports an abort.
 */
/**
 * Spec 08 review (001-architecture-revamp) F2: the probe script must print its verdict before
 * E2B aborts it at `timeoutMs`. The fake sandbox runs the real script with `bash`, but `curl`,
 * `sleep` and `date` are shell-function stubs that move a simulated clock instead of waiting, so the test is
 * deterministic and opens no network connection. A script that is still running when the
 * simulated clock passes `timeoutMs` is reported the way the E2B gateway reports an abort.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'bun:test';
import { DevServerController } from 'code-generation-worker/src/features/preview/sandbox/dev-server-controller.ts';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';

import { InMemorySandboxGateway } from '../../../testing/in-memory-sandbox-gateway';

import type { SandboxCommandResult } from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';

const viteTemplate = CODEGEN_PREVIEW_TEMPLATES.reactjs;
const START_EPOCH_SECONDS = 1_000_000;
/** Under heavy host load every bash subshell can take ~0.3 s; the verdicts themselves use simulated time. */
const SIMULATION_TEST_TIMEOUT_MS = 120_000;

type CurlOutput = { stdout: string; exitCode: number; isInstant?: boolean };

const temporaryDirectories: string[] = [];
afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

/**
 * Bash functions that shadow `curl`, `sleep` and `date` (functions win over PATH, and use only
 * builtins, so no process is spawned): `curl` costs its `-m/--max-time` seconds (30 when
 * unbounded, as a hung request would; 0 for an instant answer such as a refused connection) and prints `curlOutput`; `sleep N` costs N seconds; `date`
 * reads the simulated clock, which lives in a file because `$(curl …)` runs in a subshell.
 */
function createSimulatedShell(curlOutput: CurlOutput) {
  const directory = mkdtempSync(join(tmpdir(), 'probe-sim-'));
  temporaryDirectories.push(directory);
  const clockFile = join(directory, 'clock');
  writeFileSync(clockFile, '0');
  const addToClock = (seconds: string) =>
    `read -r now < "${clockFile}"; echo $(( now + ${seconds} )) > "${clockFile}"`;
  const prelude = [
    'curl() {',
    '  local cost=30',
    '  while [ $# -gt 0 ]; do case "$1" in -m|--max-time) cost="$2"; shift;; esac; shift; done',
    ...(curlOutput.isInstant ? ['  cost=0'] : []),
    `  ${addToClock('${cost%.*}')}`,
    `  printf '%s' '${curlOutput.stdout}'`,
    `  return ${curlOutput.exitCode}`,
    '}',
    // The app check that follows a healthy answer: the build succeeds.
    'bunx() { return 0; }',
    `sleep() { ${addToClock('${1%.*}')}; }`,
    `date() { read -r now < "${clockFile}"; echo $(( ${START_EPOCH_SECONDS} + now )); }`,
    `seq() { local i=$1; while [ $i -le $2 ]; do echo $i; i=$(( i + 1 )); done; }`,
  ].join('\n');
  return {
    prelude,
    elapsedSeconds: () => Number(readFileSync(clockFile, 'utf8').trim()),
  };
}

/** Runs probe commands in bash against the simulated shell; a script that overruns timeoutMs is aborted. */
class SimulatedProbeSandboxGateway extends InMemorySandboxGateway {
  constructor(private readonly shell: ReturnType<typeof createSimulatedShell>) {
    super();
  }

  override async runCommand(
    sandboxId: string,
    input: { command: string; cwd: string; timeoutMs: number }
  ): Promise<SandboxCommandResult> {
    await super.runCommand(sandboxId, input);
    const run = Bun.spawnSync(['bash', '-c', `${this.shell.prelude}\n${input.command}`]);
    if (this.shell.elapsedSeconds() * 1_000 >= input.timeoutMs) {
      // What `E2bSandboxGateway.runCommand` returns when E2B aborts a command at its timeout.
      return { exitCode: 124, stdout: '', stderr: 'command timed out' };
    }
    return {
      exitCode: run.exitCode ?? 1,
      stdout: run.stdout.toString(),
      stderr: run.stderr.toString(),
    };
  }
}

async function probeWith(curlOutput: CurlOutput, timeoutMs: number) {
  const shell = createSimulatedShell(curlOutput);
  const sandboxGateway = new SimulatedProbeSandboxGateway(shell);
  const { sandboxId } = await sandboxGateway.createSandbox({
    templateAlias: 'unlovable-vite-dev',
    metadata: {},
    timeoutMs: 1,
  });
  const controller = new DevServerController({ sandboxGateway, publishStageLog: async () => {} });
  const verdict = await controller.probeDevServer({
    sandboxId,
    template: viteTemplate,
    timeoutMs,
  });
  return { verdict, elapsedSeconds: shell.elapsedSeconds() };
}

describe('DevServerController.probeDevServer review (F2)', () => {
  for (const timeoutMs of [120_000, 90_000]) {
    test(
      `a server that answers 500 on every request is up within a ${timeoutMs} ms probe timeout`,
      async () => {
        const outcome = await probeWith({ stdout: '500', exitCode: 0 }, timeoutMs);

        expect(outcome.verdict).toBe('up');
        expect(outcome.elapsedSeconds * 1_000).toBeLessThan(timeoutMs);
      },
      SIMULATION_TEST_TIMEOUT_MS
    );
  }

  test(
    'a refused connection (curl prints 000 and fails) is down, not up',
    async () => {
      // 130 s leaves room for a script that polls a fixed two minutes to finish, so only its verdict counts.
      const outcome = await probeWith({ stdout: '000', exitCode: 7, isInstant: true }, 130_000);

      expect(outcome.verdict).toBe('down');
    },
    SIMULATION_TEST_TIMEOUT_MS
  );

  test(
    'a server that answers 200 is healthy at once',
    async () => {
      const outcome = await probeWith({ stdout: '200', exitCode: 0 }, 120_000);

      expect(outcome.verdict).toBe('healthy');
    },
    SIMULATION_TEST_TIMEOUT_MS
  );
});
