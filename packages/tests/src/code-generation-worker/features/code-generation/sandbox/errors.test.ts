import { describe, expect, test } from 'bun:test';
import { isUnfixableBuildError } from 'code-generation-worker/src/features/code-generation/sandbox/errors.ts';

describe('isUnfixableBuildError', () => {
  test('the shell reporting an OOM-killed build is unfixable', () => {
    expect(isUnfixableBuildError('Killed')).toBe(true);
    expect(isUnfixableBuildError('building...\nKilled\n')).toBe(true);
    expect(isUnfixableBuildError('/bin/sh: line 1:   123 Killed     vite build')).toBe(true);
    expect(
      isUnfixableBuildError('FATAL ERROR: Reached heap limit - JavaScript heap out of memory')
    ).toBe(true);
    expect(isUnfixableBuildError('Command failed with signal: killed')).toBe(true);
  });

  test('a code error that merely mentions "killed" is still fixable', () => {
    expect(
      isUnfixableBuildError("src/App.tsx(4,7): error TS2304: Cannot find name 'killed'.")
    ).toBe(false);
    expect(isUnfixableBuildError('ReferenceError: Killed is not defined')).toBe(false);
    expect(isUnfixableBuildError('const enemiesKilled = count;')).toBe(false);
  });
});
