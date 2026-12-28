/**
 * Spec 08 (001-architecture-revamp) TP01–TP03: which files the preview must write or delete
 * when it moves from one revision to the next, and the package.json fingerprint that decides
 * whether dependencies are installed again.
 */
/**
 * Spec 08 (001-architecture-revamp) TP01–TP03: which files the preview must write or delete
 * when it moves from one revision to the next, and the package.json fingerprint that decides
 * whether dependencies are installed again.
 */
import { describe, expect, test } from 'bun:test';
import {
  calculatePackageJsonSha256,
  calculatePreviewFileChanges,
  hasBuildConfigChange,
} from 'code-generation-worker/src/features/preview/sandbox/preview-file-sync.ts';

const appDirectory = '/home/user/app';

describe('calculatePreviewFileChanges', () => {
  test('TP01 writes only changed and new files under the app directory and skips unsafe paths', () => {
    const changes = calculatePreviewFileChanges({
      appDirectory,
      previousFiles: [
        { path: 'src/a.ts', content: '1' },
        { path: 'src/b.ts', content: '2' },
      ],
      targetFiles: [
        { path: 'src/a.ts', content: '1' },
        { path: 'src/b.ts', content: '3' },
        { path: 'src/c.ts', content: '4' },
        { path: '../../etc/passwd', content: 'root' },
      ],
    });

    expect(changes.filesToWrite).toEqual([
      { path: '/home/user/app/src/b.ts', content: '3' },
      { path: '/home/user/app/src/c.ts', content: '4' },
    ]);
    expect(changes.pathsToDelete).toEqual([]);
    for (const file of changes.filesToWrite) {
      expect(file.path.startsWith(`${appDirectory}/`)).toBe(true);
      expect(file.path).not.toContain('..');
    }
  });

  test('TP02 lists a file removed from the target revision for deletion', () => {
    const changes = calculatePreviewFileChanges({
      appDirectory,
      previousFiles: [
        { path: 'src/a.ts', content: '1' },
        { path: 'src/old.ts', content: 'gone' },
      ],
      targetFiles: [{ path: 'src/a.ts', content: '1' }],
    });

    expect(changes.filesToWrite).toEqual([]);
    expect(changes.pathsToDelete).toEqual(['/home/user/app/src/old.ts']);
  });

  test('TP02 writes every file when the sandbox shows no previous revision', () => {
    const changes = calculatePreviewFileChanges({
      appDirectory,
      previousFiles: null,
      targetFiles: [
        { path: 'package.json', content: '{}' },
        { path: 'src/main.tsx', content: 'render()' },
      ],
    });

    expect(changes.filesToWrite).toEqual([
      { path: '/home/user/app/package.json', content: '{}' },
      { path: '/home/user/app/src/main.tsx', content: 'render()' },
    ]);
    expect(changes.pathsToDelete).toEqual([]);
  });
});

describe('calculatePreviewFileChanges with paths that sanitising rewrites', () => {
  test('TP34 an unchanged ./-prefixed path is neither written nor deleted', () => {
    const changes = calculatePreviewFileChanges({
      appDirectory,
      previousFiles: [{ path: './src/App.tsx', content: 'same' }],
      targetFiles: [{ path: './src/App.tsx', content: 'same' }],
    });

    expect(changes).toEqual({ filesToWrite: [], pathsToDelete: [] });
  });

  test('TP34 an unsafe previous path is never listed for deletion', () => {
    const changes = calculatePreviewFileChanges({
      appDirectory,
      previousFiles: [
        { path: '../outside.txt', content: 'x' },
        { path: 'src/a.ts', content: '1' },
      ],
      targetFiles: [{ path: 'src/a.ts', content: '1' }],
    });

    expect(changes.pathsToDelete).toEqual([]);
  });
});

describe('calculatePackageJsonSha256', () => {
  test('TP03 gives the same sha256 hex for the same package.json content', () => {
    const packageJson = '{"name":"app","dependencies":{"react":"19.0.0"}}';
    const first = calculatePackageJsonSha256([
      { path: 'src/a.ts', content: 'x' },
      { path: 'package.json', content: packageJson },
    ]);
    const second = calculatePackageJsonSha256([{ path: 'package.json', content: packageJson }]);

    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(second).toBe(first);
  });

  test('TP03 gives a different sha256 when package.json content changes', () => {
    const before = calculatePackageJsonSha256([{ path: 'package.json', content: '{"a":1}' }]);
    const after = calculatePackageJsonSha256([{ path: 'package.json', content: '{"a":2}' }]);

    expect(after).not.toBe(before);
  });

  test('TP03 returns null when the revision has no package.json', () => {
    expect(calculatePackageJsonSha256([{ path: 'src/a.ts', content: 'x' }])).toBeNull();
  });
});

describe('hasBuildConfigChange', () => {
  const isConfigChange = (path: string, change: 'write' | 'delete' = 'write') =>
    hasBuildConfigChange(
      {
        filesToWrite: change === 'write' ? [{ path: `${appDirectory}/${path}`, content: '' }] : [],
        pathsToDelete: change === 'delete' ? [`${appDirectory}/${path}`] : [],
      },
      appDirectory
    );

  test('is true for written or deleted root config files only', () => {
    expect(isConfigChange('vite.config.ts')).toBe(true);
    expect(isConfigChange('postcss.config.mjs', 'delete')).toBe(true);
    expect(isConfigChange('tsconfig.app.json')).toBe(true);
    expect(isConfigChange('.env.local')).toBe(true);
    expect(isConfigChange('src/App.tsx')).toBe(false);
    expect(isConfigChange('src/site.config.ts')).toBe(false);
  });
});
