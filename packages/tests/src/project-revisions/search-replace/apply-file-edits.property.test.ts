// Property tests for the edit engine and the unified diff (spec 04 TP15, TP16).
// Instead of a few hand-written examples, these build hundreds of random cases
// from a seeded random generator and check that one rule always holds.
// Property tests for the edit engine and the unified diff (spec 04 TP15, TP16).
// Instead of a few hand-written examples, these build hundreds of random cases
// from a seeded random generator and check that one rule always holds.
// Property tests for the edit engine and the unified diff (spec 04 TP15, TP16).
// Instead of a few hand-written examples, these build hundreds of random cases
// from a seeded random generator and check that one rule always holds.
// Property tests for the edit engine and the unified diff (spec 04 TP15, TP16).
// Instead of a few hand-written examples, these build hundreds of random cases
// from a seeded random generator and check that one rule always holds.
import { describe, expect, test } from 'bun:test';
import { applyPatch } from 'diff';

import { createUnifiedPatchBetweenFileSets } from '@repo/project-revisions/src/files/unified-diff.ts';
import { applyFileEditsToFiles } from '@repo/project-revisions/src/search-replace/apply-file-edits.ts';

import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

// mulberry32: a tiny random number generator. Same seed, same numbers, so a
// failure is repeatable: rerun the test and you get the exact same case.
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return function nextRandomNumber(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['render', 'fetchUser', 'compute', 'useState', 'map', 'filter', 'format', 'save'];
const CASE_COUNT = 200;

function pickInteger(random: () => number, minimum: number, maximum: number): number {
  return minimum + Math.floor(random() * (maximum - minimum + 1));
}

function pickWord(random: () => number): string {
  return WORDS[pickInteger(random, 0, WORDS.length - 1)]!;
}

/** Every line holds its own index, so a line never repeats inside one file. */
function createRandomCodeLine(random: () => number, lineIndex: number): string {
  const indentation = ' '.repeat(pickInteger(random, 0, 3) * 2);
  return `${indentation}const value${lineIndex} = ${pickWord(random)}(${pickInteger(random, 0, 999)});`;
}

describe('applyFileEditsToFiles property', () => {
  // TP15 (R1, R9)
  test('TP15 a block built from a known one-line change always reproduces the expected file', () => {
    const random = createSeededRandom(20261128);

    for (let caseNumber = 0; caseNumber < CASE_COUNT; caseNumber++) {
      const lineCount = pickInteger(random, 1, 40);
      const baseLines: string[] = [];
      for (let lineIndex = 0; lineIndex < lineCount; lineIndex++) {
        baseLines.push(createRandomCodeLine(random, lineIndex));
      }

      const changedLineIndex = pickInteger(random, 0, lineCount - 1);
      const nextLines = [...baseLines];
      nextLines[changedLineIndex] = `${createRandomCodeLine(random, changedLineIndex)} // changed`;

      // The SEARCH holds the changed line plus one line of context on each side.
      const firstContextLine = Math.max(0, changedLineIndex - 1);
      const lastContextLine = Math.min(lineCount - 1, changedLineIndex + 1);
      const search = baseLines.slice(firstContextLine, lastContextLine + 1).join('\n');
      const replace = nextLines.slice(firstContextLine, lastContextLine + 1).join('\n');

      // Half of the files are saved with Windows line endings (R9).
      const lineEnding = random() < 0.5 ? '\r\n' : '\n';
      const path = `src/file-${caseNumber}.ts`;

      const result = applyFileEditsToFiles({
        baseFiles: [{ path, content: baseLines.join(lineEnding) + lineEnding }],
        edits: [{ operation: 'patch', path, blocks: [{ search, replace }] }],
        fuzzyMinimumSimilarity: 0.9,
      });

      expect({ caseNumber, outcomes: result.outcomes }).toEqual({
        caseNumber,
        outcomes: [{ path, status: 'applied', strategy: 'exact' }],
      });
      expect({ caseNumber, files: result.files }).toEqual({
        caseNumber,
        files: [{ path, content: `${nextLines.join('\n')}\n` }],
      });
      expect(result.changedPaths).toEqual([path]);
    }
  });
});

const PATH_POOL = [
  'README.md',
  'package.json',
  'src/a.ts',
  'src/b.ts',
  'src/components/c.tsx',
  'src/e.css',
];

function createRandomFileContent(random: () => number): string {
  const lineCount = pickInteger(random, 0, 15);
  const lines: string[] = [];
  for (let lineIndex = 0; lineIndex < lineCount; lineIndex++) {
    lines.push(`${pickWord(random)} ${pickInteger(random, 0, 20)}`);
  }
  const hasTrailingNewline = lineCount > 0 && random() < 0.7;
  return lines.join('\n') + (hasTrailingNewline ? '\n' : '');
}

function modifyFileContent(random: () => number, content: string): string {
  const lines = content.split('\n');
  const editCount = pickInteger(random, 1, 3);
  for (let editNumber = 0; editNumber < editCount; editNumber++) {
    const position = pickInteger(random, 0, lines.length);
    const choice = random();
    if (choice < 0.4) lines.splice(position, 0, `inserted ${pickWord(random)}`);
    else if (choice < 0.7 && lines.length > 0)
      lines.splice(Math.min(position, lines.length - 1), 1);
    else lines[Math.min(position, Math.max(lines.length - 1, 0))] = `replaced ${pickWord(random)}`;
  }
  return lines.join('\n');
}

function splitPatchIntoSectionsByPath(patchText: string): Map<string, string> {
  const sectionsByPath = new Map<string, string>();
  for (const section of patchText.split(/(?=^diff --git )/m)) {
    if (section.length === 0) continue;
    const header = section.slice(0, section.indexOf('\n'));
    const path = header.slice('diff --git a/'.length, header.indexOf(' b/'));
    sectionsByPath.set(path, section);
  }
  return sectionsByPath;
}

describe('createUnifiedPatchBetweenFileSets property', () => {
  // TP16 (R10, R11)
  test('TP16 the patch round-trips through applyPatch for every changed file', () => {
    const random = createSeededRandom(4041);

    for (let caseNumber = 0; caseNumber < CASE_COUNT; caseNumber++) {
      const baseFiles: RevisionFile[] = [];
      const nextFiles: RevisionFile[] = [];
      for (const path of PATH_POOL) {
        const isInBase = random() < 0.6;
        if (!isInBase) {
          if (random() < 0.3) nextFiles.push({ path, content: createRandomFileContent(random) });
          continue;
        }
        const baseContent = createRandomFileContent(random);
        baseFiles.push({ path, content: baseContent });
        const fate = random();
        if (fate < 0.2) continue; // removed
        const nextContent = fate < 0.6 ? modifyFileContent(random, baseContent) : baseContent;
        nextFiles.push({ path, content: nextContent });
      }

      const baseContentByPath = new Map(baseFiles.map((file) => [file.path, file.content]));
      const nextContentByPath = new Map(nextFiles.map((file) => [file.path, file.content]));
      const expectedChangedPaths = PATH_POOL.filter(
        (path) => baseContentByPath.get(path) !== nextContentByPath.get(path)
      ).sort();

      const result = createUnifiedPatchBetweenFileSets({ baseFiles, nextFiles });

      expect({ caseNumber, changedPaths: result.changedPaths }).toEqual({
        caseNumber,
        changedPaths: expectedChangedPaths,
      });
      const sectionsByPath = splitPatchIntoSectionsByPath(result.patchText);
      expect([...sectionsByPath.keys()]).toEqual(expectedChangedPaths);
      for (const path of expectedChangedPaths) {
        const rebuilt = applyPatch(baseContentByPath.get(path) ?? '', sectionsByPath.get(path)!);
        expect({ caseNumber, path, rebuilt }).toEqual({
          caseNumber,
          path,
          rebuilt: nextContentByPath.get(path) ?? '',
        });
      }
    }
  });
});
