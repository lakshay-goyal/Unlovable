import { describe, expect, test } from 'bun:test';

import { packageJsonDependenciesSchema } from '@repo/validation-schemas/src/codegen/package-json.ts';

describe('packageJsonDependenciesSchema', () => {
  test('accepts dependency maps and passes other keys through', () => {
    const parsed = packageJsonDependenciesSchema.parse({
      name: 'app',
      scripts: { dev: 'vite' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { vite: '^7.0.0' },
    });

    expect(parsed).toEqual({
      name: 'app',
      scripts: { dev: 'vite' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { vite: '^7.0.0' },
    });
  });

  test('accepts a package without dependency maps', () => {
    expect(packageJsonDependenciesSchema.parse({ name: 'app' })).toEqual({ name: 'app' });
  });

  test('rejects non-string versions, array maps and non-object packages', () => {
    expect(packageJsonDependenciesSchema.safeParse({ dependencies: { react: 19 } }).success).toBe(
      false
    );
    expect(packageJsonDependenciesSchema.safeParse({ devDependencies: ['vite'] }).success).toBe(
      false
    );
    expect(packageJsonDependenciesSchema.safeParse([]).success).toBe(false);
    expect(packageJsonDependenciesSchema.safeParse('{}').success).toBe(false);
  });
});
