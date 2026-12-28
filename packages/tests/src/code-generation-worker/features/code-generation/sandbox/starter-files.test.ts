import { mkdtempSync, rmSync } from 'node:fs';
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
    type: 'module',
    scripts: { dev: 'vite' },
    dependencies: { react: '^19.0.0', clsx: '^2.0.0' },
    devDependencies: { vite: '^7.0.0' },
  })
);

describe('mergePackageJsonDependencies', () => {
  test('keeps the starter versions and scripts and only adds the generated packages', () => {
    const generated = packageFile(
      JSON.stringify({
        name: 'generated-app',
        scripts: { dev: 'webpack serve' },
        dependencies: { react: '^18.2.0', zustand: '^5.0.0', vite: '^5.0.0' },
        devDependencies: { clsx: '^1.0.0', prettier: '^3.0.0' },
      })
    );

    const merged = mergePackageJsonDependencies(generated, starter);

    expect(JSON.parse(merged.content)).toEqual({
      name: 'generated-app',
      type: 'module',
      scripts: { dev: 'vite' },
      dependencies: { react: '^19.0.0', clsx: '^2.0.0', zustand: '^5.0.0' },
      devDependencies: { vite: '^7.0.0', prettier: '^3.0.0' },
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

test('the bundled worker uses the production sandbox templates when it runs with NODE_ENV=production', () => {
  const outputDirectory = mkdtempSync(path.join(tmpdir(), 'worker-bundle-'));
  try {
    const entry = path.join(
      repositoryRoot,
      'apps/code-generation-worker/src/features/code-generation/sandbox/starter-files.ts'
    );
    // Same command as the worker Dockerfile: the build itself runs without NODE_ENV.
    const build = Bun.spawnSync({
      cmd: [process.execPath, 'build', entry, '--outdir', outputDirectory, '--target', 'bun'],
      cwd: repositoryRoot,
      env: { PATH: process.env.PATH },
      stderr: 'pipe',
    });
    expect({ exitCode: build.exitCode, stderr: build.stderr.toString() }).toMatchObject({
      exitCode: 0,
    });

    const readAlias = (environment: Record<string, string>) =>
      Bun.spawnSync({
        cmd: [
          process.execPath,
          '-e',
          `const { getSandboxTemplateAlias } = await import(${JSON.stringify(path.join(outputDirectory, 'starter-files.js'))});
           process.stdout.write(getSandboxTemplateAlias(${JSON.stringify(CODEGEN_PREVIEW_TEMPLATES.reactjs)}));`,
        ],
        cwd: outputDirectory,
        env: { PATH: process.env.PATH, ...environment },
      }).stdout.toString();

    expect(readAlias({ NODE_ENV: 'production' })).toBe('unlovable-vite');
    expect(readAlias({ NODE_ENV: 'development' })).toBe('unlovable-vite-dev');
    expect(readAlias({ NODE_ENV: 'production', E2B_VITE_TEMPLATE: 'custom' })).toBe('custom');
  } finally {
    rmSync(outputDirectory, { recursive: true, force: true });
  }
});

test('the Next.js starter accepts the sandbox host, so the preview becomes interactive', async () => {
  const files = await getStarterFiles(CODEGEN_PREVIEW_TEMPLATES.nextjs);

  expect(files.find((file) => file.path === 'next.config.ts')?.content).toContain(
    "allowedDevOrigins: ['*.e2b.app']"
  );
});
