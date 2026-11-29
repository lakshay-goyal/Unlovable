import { describe, expect, test } from 'bun:test';
import {
  ENTRY_FILE_SCORE,
  FOCUS_PATH_SCORE,
  IMPORT_NEIGHBOUR_SCORE,
  SHARED_WORD_SCORE_CAP,
  extractMeaningfulWordsFromMessage,
  scoreFilesByRelevanceToMessage,
} from 'code-generation-worker/src/features/edits/context/relevance-scoring.ts';

import { loadBaseAppFiles } from '../__test-helpers__/edit-test-setup';

import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

function scoreOf(scored: { path: string; score: number }[], path: string): number | undefined {
  return scored.find((entry) => entry.path === path)?.score;
}

describe('relevance scoring for the edit context', () => {
  // TP01 (R5, E1)
  test('TP01 a request naming "hero" ranks src/components/hero.tsx first because it is mentioned', () => {
    const scored = scoreFilesByRelevanceToMessage({
      files: loadBaseAppFiles(),
      userMessage: 'Make the hero darker',
      focusPaths: [],
    });

    expect(scored[0]?.path).toBe('src/components/hero.tsx');
    expect(scored[0]?.reasons.some((reason) => /mention/i.test(reason))).toBe(true);
    // Every file is scored, sorted by score then path.
    expect(scored).toHaveLength(loadBaseAppFiles().length);
    for (let index = 1; index < scored.length; index += 1) {
      const previous = scored[index - 1]!;
      const current = scored[index]!;
      expect(
        previous.score > current.score ||
          (previous.score === current.score && previous.path < current.path)
      ).toBe(true);
    }
  });

  // TP02 (R5)
  test('TP02 meaningful words are lowercase, unique, at least three letters and never stopwords', () => {
    expect(
      extractMeaningfulWordsFromMessage('Please make the PRICING table, the pricing Table! ok')
    ).toEqual(['pricing', 'table']);
    expect(extractMeaningfulWordsFromMessage('Can you please make this change?')).toEqual([]);
  });

  test('TP02 shared words add 5 each up to 40, stopwords add nothing, and the top file’s imports get the neighbour bonus', () => {
    const files: RevisionFile[] = [
      {
        path: 'src/features/pricing-table.tsx',
        content: [
          "import { formatAmount } from '../lib/format-price';",
          '// pricing table monthly yearly discount badge toggle currency annual highlight',
          'export function PricingTable() { return null; }',
        ].join('\n'),
      },
      {
        path: 'src/lib/format-price.ts',
        content: 'export function formatAmount(value: number) { return value.toFixed(2); }',
      },
      { path: 'src/notes.ts', content: '// please make this change for you' },
    ];

    const scored = scoreFilesByRelevanceToMessage({
      files,
      userMessage:
        'Pricing table: monthly yearly discount badge toggle currency annual highlight. Please make this change.',
      focusPaths: [],
    });

    expect(scored.map((entry) => [entry.path, entry.score])).toEqual([
      ['src/features/pricing-table.tsx', SHARED_WORD_SCORE_CAP],
      ['src/lib/format-price.ts', IMPORT_NEIGHBOUR_SCORE],
      ['src/notes.ts', 0],
    ]);
    expect(scored[0]?.reasons.length).toBeGreaterThan(0);
    expect(scored[1]?.reasons.length).toBeGreaterThan(0);
    expect(scored[2]?.reasons).toEqual([]);
  });

  test('TP02 the entry-file bonus applies to known entry paths', () => {
    const scored = scoreFilesByRelevanceToMessage({
      files: [
        { path: 'app/page.tsx', content: 'export default function Page() { return null; }' },
        { path: 'lib/data.ts', content: 'export const items = [];' },
      ],
      userMessage: '',
      focusPaths: [],
    });

    expect(scoreOf(scored, 'app/page.tsx')).toBe(ENTRY_FILE_SCORE);
    expect(scoreOf(scored, 'lib/data.ts')).toBe(0);
  });

  // TP03 (R14)
  test('TP03 a focus path gets the focus bonus and the files importing it get the neighbour bonus', () => {
    const scored = scoreFilesByRelevanceToMessage({
      files: [
        { path: 'components/hero.tsx', content: 'export function Hero() { return null; }' },
        {
          path: 'components/landing.tsx',
          content: "import { Hero } from '@/components/hero';\nexport function Landing() {}",
        },
        { path: 'components/unrelated.tsx', content: 'export function Unrelated() {}' },
      ],
      userMessage: '',
      focusPaths: ['components/hero.tsx'],
    });

    expect(scored.map((entry) => [entry.path, entry.score])).toEqual([
      ['components/hero.tsx', FOCUS_PATH_SCORE],
      ['components/landing.tsx', IMPORT_NEIGHBOUR_SCORE],
      ['components/unrelated.tsx', 0],
    ]);
  });
});
