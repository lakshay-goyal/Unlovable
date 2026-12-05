import { describe, expect, test } from 'bun:test';

import { PREVIEW_DEV_SERVER_KILL_COMMAND } from '@repo/utils/constants/generation/preview';

/** The `-f` patterns of every pkill in the command, without their quotes. */
function pkillPatterns(command: string): string[] {
  return [...command.matchAll(/pkill -f ("([^"]+)"|(\S+))/g)].map((match) => match[2] ?? match[3]!);
}

describe('PREVIEW_DEV_SERVER_KILL_COMMAND', () => {
  test('still targets the vite and next dev servers', () => {
    const patterns = pkillPatterns(PREVIEW_DEV_SERVER_KILL_COMMAND).map(
      (pattern) => new RegExp(pattern)
    );

    for (const processCommandLine of [
      'node /app/node_modules/.bin/vite --host 0.0.0.0',
      'node /app/node_modules/.bin/next dev -p 3000',
      'next-server (v15.0.0)',
    ]) {
      expect(patterns.some((pattern) => pattern.test(processCommandLine))).toBe(true);
    }
  });

  test('no pattern matches the shell running the command, so one pkill cannot kill the rest', () => {
    // E2B runs the command as `bash -l -c "<command>"`; pkill -f matches full command lines.
    const shellCommandLine = `/bin/bash -l -c ${PREVIEW_DEV_SERVER_KILL_COMMAND}`;
    const patterns = pkillPatterns(PREVIEW_DEV_SERVER_KILL_COMMAND);

    expect(patterns).toHaveLength(3);
    for (const pattern of patterns) {
      expect(new RegExp(pattern).test(shellCommandLine)).toBe(false);
    }
  });
});
