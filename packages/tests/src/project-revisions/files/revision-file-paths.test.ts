import { describe, expect, test } from 'bun:test';

import { normalizeAndValidateRevisionFiles } from '@repo/project-revisions/src/files/revision-file-paths.ts';
import { InvalidRevisionFilePathError } from '@repo/project-revisions/src/revision-types.ts';

function filesAt(...paths: string[]) {
  return paths.map((path) => ({ path, content: 'x' }));
}

describe('normalizeAndValidateRevisionFiles', () => {
  test('ordinary paths are normalized, deduplicated and sorted', () => {
    expect(
      normalizeAndValidateRevisionFiles(filesAt('./src/b.ts', 'src//a.ts', 'src/a.ts'))
    ).toEqual(filesAt('src/a.ts', 'src/b.ts'));
  });

  test('a path with a NUL or another control character is rejected', () => {
    for (const path of ['src/a\u0000.ts', 'src/a\n.ts', 'src/\u007fa.ts']) {
      expect(() => normalizeAndValidateRevisionFiles(filesAt(path))).toThrow(
        InvalidRevisionFilePathError
      );
    }
  });

  test('a path segment longer than 255 bytes is rejected, one of exactly 255 bytes is kept', () => {
    const tooLong = `src/${'a'.repeat(253)}.ts`; // 256 bytes
    const atLimit = `src/${'a'.repeat(252)}.ts`; // 255 bytes
    const multiByte = `src/${'é'.repeat(128)}`; // 256 bytes in UTF-8, 128 characters

    expect(() => normalizeAndValidateRevisionFiles(filesAt(tooLong))).toThrow(
      InvalidRevisionFilePathError
    );
    expect(() => normalizeAndValidateRevisionFiles(filesAt(multiByte))).toThrow(
      InvalidRevisionFilePathError
    );
    expect(normalizeAndValidateRevisionFiles(filesAt(atLimit))).toEqual(filesAt(atLimit));
  });

  test('a path that is a file and also the folder of another file is rejected', () => {
    expect(() =>
      normalizeAndValidateRevisionFiles(filesAt('src/components', 'src/components/hero.tsx'))
    ).toThrow(InvalidRevisionFilePathError);
  });

  test('files that only share a name prefix are not a collision', () => {
    expect(
      normalizeAndValidateRevisionFiles(filesAt('src/app', 'src/app.tsx', 'src/apps/a.ts'))
    ).toEqual(filesAt('src/app', 'src/app.tsx', 'src/apps/a.ts'));
  });
});
