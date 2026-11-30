import { describe, expect, test } from 'bun:test';
import { applyPatch } from 'diff';

import { createUnifiedPatchBetweenFileSets } from '@repo/project-revisions/src/files/unified-diff.ts';

import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

function splitIntoSections(patchText: string): string[] {
  return patchText.split(/(?=^diff --git )/m).filter((section) => section.length > 0);
}

describe('createUnifiedPatchBetweenFileSets', () => {
  const baseFiles: RevisionFile[] = [
    { path: 'keep.ts', content: 'same\n' },
    { path: 'modify.ts', content: 'line 1\nline 2\nline 3\n' },
    { path: 'remove.ts', content: 'gone\n' },
  ];
  const nextFiles: RevisionFile[] = [
    { path: 'modify.ts', content: 'line 1\nline two\nline 3\n' },
    { path: 'keep.ts', content: 'same\n' },
    { path: 'add.ts', content: 'hello\n' },
  ];

  // TP13 (R10, E13)
  test('TP13 added, modified and removed files give three sorted git sections and unchanged files are skipped', () => {
    const result = createUnifiedPatchBetweenFileSets({ baseFiles, nextFiles });
    const sections = splitIntoSections(result.patchText);

    expect(result.changedPaths).toEqual(['add.ts', 'modify.ts', 'remove.ts']);
    expect(sections).toHaveLength(3);

    expect(
      sections[0]!.startsWith('diff --git a/add.ts b/add.ts\n--- /dev/null\n+++ b/add.ts\n@@')
    ).toBe(true);
    expect(sections[0]).toContain('\n+hello\n');

    expect(
      sections[1]!.startsWith(
        'diff --git a/modify.ts b/modify.ts\n--- a/modify.ts\n+++ b/modify.ts\n@@'
      )
    ).toBe(true);
    expect(sections[1]).toContain('\n line 1\n');
    expect(sections[1]).toContain('\n-line 2\n');
    expect(sections[1]).toContain('\n+line two\n');

    expect(
      sections[2]!.startsWith(
        'diff --git a/remove.ts b/remove.ts\n--- a/remove.ts\n+++ /dev/null\n@@'
      )
    ).toBe(true);
    expect(sections[2]).toContain('\n-gone\n');

    expect(result.patchText).not.toContain('keep.ts');
    expect(result.patchText).not.toContain('Index:');
    expect(result.patchText).not.toContain('====');
  });

  test('TP13 identical file sets give an empty patch and no changed paths', () => {
    const result = createUnifiedPatchBetweenFileSets({ baseFiles, nextFiles: baseFiles });

    expect(result).toEqual({ patchText: '', changedPaths: [] });
  });

  // TP14 (R11)
  test('TP14 each section applied to its base content reproduces the next content', () => {
    const result = createUnifiedPatchBetweenFileSets({ baseFiles, nextFiles });
    const sections = splitIntoSections(result.patchText);

    expect(applyPatch('', sections[0]!)).toBe('hello\n');
    expect(applyPatch('line 1\nline 2\nline 3\n', sections[1]!)).toBe('line 1\nline two\nline 3\n');
    expect(applyPatch('gone\n', sections[2]!)).toBe('');
  });

  // TP14 (R11, E14)
  test('TP14 files without a trailing newline still round-trip', () => {
    const result = createUnifiedPatchBetweenFileSets({
      baseFiles: [{ path: 'src/a.ts', content: 'a\nb' }],
      nextFiles: [{ path: 'src/a.ts', content: 'a\nc' }],
    });

    expect(result.changedPaths).toEqual(['src/a.ts']);
    expect(result.patchText).toContain('\\ No newline at end of file');
    expect(applyPatch('a\nb', result.patchText)).toBe('a\nc');
  });

  // TP25 (R10, R11)
  test('TP25 an added empty file gives one section with /dev/null on the old side', () => {
    const result = createUnifiedPatchBetweenFileSets({
      baseFiles: [],
      nextFiles: [{ path: 'empty.ts', content: '' }],
    });
    const sections = splitIntoSections(result.patchText);

    expect(result.changedPaths).toEqual(['empty.ts']);
    expect(sections).toHaveLength(1);
    expect(
      sections[0]!.startsWith('diff --git a/empty.ts b/empty.ts\n--- /dev/null\n+++ b/empty.ts\n')
    ).toBe(true);
    expect(applyPatch('', sections[0]!)).toBe('');
  });

  test('TP25 a removed empty file gives one section with /dev/null on the new side', () => {
    const result = createUnifiedPatchBetweenFileSets({
      baseFiles: [{ path: 'empty.ts', content: '' }],
      nextFiles: [],
    });
    const sections = splitIntoSections(result.patchText);

    expect(result.changedPaths).toEqual(['empty.ts']);
    expect(sections).toHaveLength(1);
    expect(
      sections[0]!.startsWith('diff --git a/empty.ts b/empty.ts\n--- a/empty.ts\n+++ /dev/null\n')
    ).toBe(true);
    expect(applyPatch('', sections[0]!)).toBe('');
  });
});
