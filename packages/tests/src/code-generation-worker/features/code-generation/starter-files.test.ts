import { describe, expect, test } from 'bun:test';
import { mergePackageJsonDependencies } from 'code-generation-worker/src/features/code-generation/starter-files.ts';

import type { GeneratedCodeFile } from '@repo/service-integrations/plans';

function packageFile(content: string): GeneratedCodeFile {
  return { path: 'package.json', content, language: 'json' };
}

const starter = packageFile(
  JSON.stringify({
    name: 'starter',
    dependencies: { react: '^19.0.0', clsx: '^2.0.0' },
    devDependencies: { vite: '^7.0.0' },
  })
);

describe('mergePackageJsonDependencies', () => {
  test('merges starter dependencies under the generated ones and keeps other keys', () => {
    const generated = packageFile(
      JSON.stringify({
        name: 'generated-app',
        scripts: { dev: 'vite' },
        dependencies: { react: '^19.1.0', zustand: '^5.0.0' },
      })
    );

    const merged = mergePackageJsonDependencies(generated, starter);

    expect(JSON.parse(merged.content)).toEqual({
      name: 'generated-app',
      scripts: { dev: 'vite' },
      dependencies: { react: '^19.1.0', clsx: '^2.0.0', zustand: '^5.0.0' },
      devDependencies: { vite: '^7.0.0' },
    });
    expect(merged.content.endsWith('\n')).toBe(true);
  });

  test('returns the generated file unchanged when it is not JSON', () => {
    const generated = packageFile('{ "name": "broken",');

    expect(mergePackageJsonDependencies(generated, starter)).toBe(generated);
  });

  test('returns the generated file unchanged when dependency versions are not strings', () => {
    const generated = packageFile(JSON.stringify({ dependencies: { react: 19 } }));

    expect(mergePackageJsonDependencies(generated, starter)).toBe(generated);
  });

  test('returns the generated file unchanged when the package is not an object', () => {
    const generated = packageFile(JSON.stringify(['react']));

    expect(mergePackageJsonDependencies(generated, starter)).toBe(generated);
  });

  test('returns the generated file unchanged when the starter package has an invalid shape', () => {
    const generated = packageFile(JSON.stringify({ dependencies: { react: '^19.0.0' } }));

    expect(
      mergePackageJsonDependencies(generated, packageFile(JSON.stringify({ devDependencies: 'x' })))
    ).toBe(generated);
  });
});
