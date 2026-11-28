import { describe, expect, test } from 'bun:test';

import { clearComposerIfUnchanged } from 'web/features/playground/utils/composer.ts';

describe('composer after a project change is started', () => {
  test('clears the composer when it still holds the submitted message', () => {
    expect(clearComposerIfUnchanged('  make the header blue ', 'make the header blue')).toBe('');
  });

  test('keeps text the user typed while the request was in flight', () => {
    expect(clearComposerIfUnchanged('now add a footer', 'make the header blue')).toBe(
      'now add a footer'
    );
  });
});
