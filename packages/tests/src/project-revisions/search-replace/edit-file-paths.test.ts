import { describe, expect, test } from 'bun:test';

import { normalizeEditFilePath } from '@repo/project-revisions/src/search-replace/edit-file-paths.ts';

describe('normalizeEditFilePath', () => {
  // TP02 (R8, E9)
  test('TP02 a leading ./ is stripped and backslashes become forward slashes', () => {
    expect(normalizeEditFilePath('./src/a.ts')).toBe('src/a.ts');
    expect(normalizeEditFilePath('././src/a.ts')).toBe('src/a.ts');
    expect(normalizeEditFilePath('src\\b.ts')).toBe('src/b.ts');
  });

  test('TP02 empty, current-folder, absolute and parent paths are rejected', () => {
    expect(normalizeEditFilePath('')).toBeNull();
    expect(normalizeEditFilePath('.')).toBeNull();
    expect(normalizeEditFilePath('/abs.ts')).toBeNull();
    expect(normalizeEditFilePath('..')).toBeNull();
    expect(normalizeEditFilePath('../../etc/hosts')).toBeNull();
    expect(normalizeEditFilePath('src/../../etc/hosts')).toBeNull();
    expect(normalizeEditFilePath('..\\secret.ts')).toBeNull();
  });

  // TP24 (R8)
  test('TP24 two dots are rejected only as a whole path segment', () => {
    expect(normalizeEditFilePath('src/a..b.ts')).toBe('src/a..b.ts');
    expect(normalizeEditFilePath('..config/x.ts')).toBe('..config/x.ts');
    expect(normalizeEditFilePath('src/../src/a.ts')).toBe('src/a.ts');
    expect(normalizeEditFilePath('src/..')).toBeNull();
  });
});
