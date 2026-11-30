/**
 * Review 07 F5: spec 07 § Log stages allows ids and counts only, so a failing provider, transcript
 * save or preview enqueue logs the error's name, never its message (which can carry URLs or bodies).
 */
/**
 * Review 07 F5: spec 07 § Log stages allows ids and counts only, so a failing provider, transcript
 * save or preview enqueue logs the error's name, never its message (which can carry URLs or bodies).
 */
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { LEAKY_SECRET_URL } from './__test-helpers__/run-edit-job-with-leaky-errors';

type LogLine = { stage?: string; errorName?: string };

function runLeakyEditJobAndReadWarnings(): { stderr: string; logLines: LogLine[] } {
  const child = Bun.spawnSync(
    [
      process.execPath,
      join(import.meta.dir, '__test-helpers__', 'run-edit-job-with-leaky-errors.ts'),
    ],
    {
      stdout: 'pipe',
      stderr: 'pipe',
      stdin: 'ignore',
      // A small env keeps the child fast; the script needs no configuration.
      env: {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        TMPDIR: process.env.TMPDIR ?? '',
      },
    }
  );
  const stderr = child.stderr.toString();
  expect(child.exitCode).toBe(0);
  const logLines = stderr
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as LogLine);
  return { stderr, logLines };
}

/** A child process start-up (fresh transpile) can take seconds on a busy machine. */
describe('edit worker warning logs (review F5)', () => {
  test('provider, transcript and preview-enqueue failures log the error name and never its message', () => {
    const { stderr, logLines } = runLeakyEditJobAndReadWarnings();

    expect(stderr).not.toContain('hunter2');
    expect(stderr).not.toContain(LEAKY_SECRET_URL);
    const errorNameByStage = Object.fromEntries(
      logLines.filter((line) => line.errorName).map((line) => [line.stage, line.errorName])
    );
    expect(errorNameByStage).toEqual({
      'codegen.edit.context.provider_failed': 'TypeError',
      'codegen.edit.transcript.save_failed': 'RangeError',
      'codegen.edit.preview_enqueue_failed': 'SyntaxError',
    });
  }, 20_000);
});
