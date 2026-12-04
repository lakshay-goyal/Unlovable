import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import {
  extractPlanOutline,
  getHeadingText,
  slugifyHeading,
} from 'web/features/plan/utils/plan-outline.ts';

describe('slugifyHeading', () => {
  test('lower-cases words and joins them with hyphens', () => {
    expect(slugifyHeading('Page Composition')).toBe('page-composition');
  });

  test('drops punctuation, accents and repeated separators', () => {
    expect(slugifyHeading('  Interaction & Motion — Café!  ')).toBe('interaction-motion-cafe');
  });

  test('returns an empty string when nothing is left', () => {
    expect(slugifyHeading('—!?')).toBe('');
  });
});

describe('getHeadingText', () => {
  test('joins strings, numbers and nested elements', () => {
    const children = ['Step ', 2, createElement('strong', null, ' Theming')];

    expect(getHeadingText(children)).toBe('Step 2 Theming');
  });

  test('ignores empty values', () => {
    expect(getHeadingText([null, undefined, false, 'Theming'])).toBe('Theming');
  });
});

describe('extractPlanOutline', () => {
  test('lists level-two headings in document order', () => {
    const markdown = [
      '# Budget app',
      'Intro',
      '## Art Direction',
      '### Palette',
      '## Page Composition',
    ].join('\n');

    expect(extractPlanOutline(markdown)).toEqual([
      { id: 'art-direction', title: 'Art Direction' },
      { id: 'page-composition', title: 'Page Composition' },
    ]);
  });

  test('strips inline markdown so ids match the rendered heading text', () => {
    const outline = extractPlanOutline('## **Theming** with `tokens` and [links](https://x.y) ##');

    expect(outline).toEqual([
      { id: 'theming-with-tokens-and-links', title: 'Theming with tokens and links' },
    ]);
    expect(outline[0]?.id).toBe(
      slugifyHeading(getHeadingText(['Theming', ' with tokens and links']))
    );
  });

  test('ignores headings inside fenced code blocks', () => {
    const markdown = ['## Theming', '```md', '## Not a section', '```', '## Motion'].join('\n');

    expect(extractPlanOutline(markdown).map((item) => item.title)).toEqual(['Theming', 'Motion']);
  });

  test('returns nothing for an empty or heading-less document', () => {
    expect(extractPlanOutline('')).toEqual([]);
    expect(extractPlanOutline('Just a paragraph.\n##\n## !!')).toEqual([]);
  });
});
