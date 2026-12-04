import { describe, expect, test } from 'bun:test';
import { countAddedWords, diffPromptWords } from 'web/features/plan/utils/prompt-diff.ts';

describe('diffPromptWords', () => {
  test('marks the words the refinement added around the original prompt', () => {
    const segments = diffPromptWords(
      'A budgeting app with savings goals',
      'Plan a React.js budgeting app with savings goals and a monthly recap.'
    );

    expect(segments).toEqual([
      { kind: 'added', text: 'Plan a React.js' },
      { kind: 'same', text: 'budgeting app with savings goals' },
      { kind: 'added', text: 'and a monthly recap.' },
    ]);
  });

  test('ignores case and surrounding punctuation when matching words', () => {
    expect(diffPromptWords('Monthly recap', 'monthly recap.')).toEqual([
      { kind: 'same', text: 'monthly recap.' },
    ]);
  });

  test('marks words from the original prompt that the refinement reworded', () => {
    expect(diffPromptWords('a todo app', 'a task tracker app')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'added', text: 'task tracker' },
      { kind: 'removed', text: 'todo' },
      { kind: 'same', text: 'app' },
    ]);
  });

  test('folds a single kept word between two additions into one highlighted run', () => {
    expect(diffPromptWords('a todo app', 'build a todo list app for a small team')).toEqual([
      { kind: 'added', text: 'build' },
      { kind: 'same', text: 'a todo' },
      { kind: 'added', text: 'list app for a small team' },
    ]);
  });

  test('returns nothing when there is no refined prompt', () => {
    expect(diffPromptWords('a todo app', '')).toEqual([]);
  });

  test('shows a very long refinement as wholly added instead of diffing it', () => {
    const original = Array.from({ length: 600 }, (_, index) => `w${index}`).join(' ');
    const refined = Array.from({ length: 600 }, (_, index) => `r${index}`).join(' ');

    expect(diffPromptWords(original, refined)).toEqual([{ kind: 'added', text: refined }]);
  });
});

describe('countAddedWords', () => {
  test('counts only added words', () => {
    const segments = diffPromptWords('a todo app', 'a simple task tracker app for teams');

    expect(countAddedWords(segments)).toBe(5);
  });

  test('is zero when nothing was added', () => {
    expect(countAddedWords(diffPromptWords('a todo app', 'a todo app'))).toBe(0);
  });
});
