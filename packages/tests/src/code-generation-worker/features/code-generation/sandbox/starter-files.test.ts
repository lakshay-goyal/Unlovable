import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';
import {
  getStarterFiles,
  mergePackageJsonDependencies,
} from 'code-generation-worker/src/features/code-generation/sandbox/starter-files.ts';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';

import { repositoryRoot } from '../../../../support/paths';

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

test('starter files are found from an unrelated working directory after module relocation', () => {
  const starterModule = path.join(
    repositoryRoot,
    'apps/code-generation-worker/src/features/code-generation/sandbox/starter-files.ts'
  );
  const templateModule = path.join(
    repositoryRoot,
    'packages/utils/src/constants/generation/codegen.ts'
  );
  const script = `
    const { getStarterFiles } = await import(${JSON.stringify(starterModule)});
    const { CODEGEN_PREVIEW_TEMPLATES } = await import(${JSON.stringify(templateModule)});
    for (const template of Object.values(CODEGEN_PREVIEW_TEMPLATES)) {
      const files = await getStarterFiles(template);
      if (!files.some((file) => file.path === 'package.json')) {
        throw new Error('Starter files missing for ' + template.starterName);
      }
    }
  `;
  const result = Bun.spawnSync({
    cmd: [process.execPath, '-e', script],
    cwd: tmpdir(),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect(result.stderr.toString()).toBe('');
  expect(result.exitCode).toBe(0);
});

test('the Next.js starter maps font-sans to the font variable its layout defines, so apps do not render in a serif fallback', async () => {
  const files = await getStarterFiles(CODEGEN_PREVIEW_TEMPLATES.nextjs);
  const globalsCss = files.find((file) => file.path === 'app/globals.css')?.content ?? '';
  const layout = files.find((file) => file.path === 'app/layout.tsx')?.content ?? '';
  const fontSans = globalsCss.match(/--font-sans:\s*var\((--[\w-]+)\)/)?.[1];

  expect(fontSans).toBeDefined();
  expect(fontSans).not.toBe('--font-sans');
  expect(layout).toContain(`variable: '${fontSans}'`);
});
