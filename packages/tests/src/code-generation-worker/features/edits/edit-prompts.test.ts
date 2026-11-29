import { describe, expect, test } from 'bun:test';
import {
  EDIT_PROMPT_VERSION,
  EDIT_SYSTEM_PROMPT,
  REPAIR_ERROR_TEXT_MAX_CHARACTERS,
  REPAIR_PROMPT_VERSION,
  REPAIR_SYSTEM_PROMPT,
  buildEditUserMessage,
  buildRepairUserMessage,
  buildSelfCorrectUserMessage,
  buildThreadHistoryText,
} from 'code-generation-worker/src/features/edits/edit-prompts.ts';

import { buildTurnRecord } from './__test-helpers__/edit-test-setup';

import type { EditContext } from '@repo/shared-types/code-generation-worker/features/edits/context/edit-context-builder';

const createdAt = new Date('2026-11-28T09:00:00.000Z');

const heroContent =
  'export function Hero() {\n  return <section className="bg-white">Hello</section>;\n}\n';
const appContent = "import { Hero } from './components/hero';\nexport default function App() {}\n";

const context: EditContext = {
  repositoryMapText: 'src/App.tsx — exports: App\nsrc/components/hero.tsx — exports: Hero',
  editableFiles: [
    { path: 'src/components/hero.tsx', content: heroContent },
    { path: 'src/App.tsx', content: appContent },
  ],
  extraSnippets: [
    {
      sourceName: 'design-notes',
      title: 'Brand colours',
      text: 'Primary is slate-900.',
      filePath: null,
    },
  ],
  contextFilePaths: ['src/components/hero.tsx', 'src/App.tsx'],
  usedCharacters: heroContent.length + appContent.length,
};

function expectInOrder(text: string, parts: string[]): void {
  let previousIndex = -1;
  for (const part of parts) {
    const index = text.indexOf(part, previousIndex + 1);
    expect({ part, found: index > previousIndex }).toEqual({ part, found: true });
    previousIndex = index;
  }
}

describe('edit prompts', () => {
  test('prompt versions and the repair system prompt reuse the edit rules', () => {
    expect(EDIT_PROMPT_VERSION).toBe('edit@1');
    expect(REPAIR_PROMPT_VERSION).toBe('repair@1');
    expect(EDIT_SYSTEM_PROMPT.startsWith('You are the editing engine of an app builder.')).toBe(
      true
    );
    const repairFirstParagraph =
      'You are the repair engine of an app builder. The app below failed to start or threw an error in its preview. Fix only the reported error with the smallest possible change. Do not add features.';
    expect(REPAIR_SYSTEM_PROMPT).toBe(
      repairFirstParagraph + EDIT_SYSTEM_PROMPT.slice(EDIT_SYSTEM_PROMPT.indexOf('\n\n'))
    );
  });

  // TP10 (R6)
  test('TP10 thread history lists turns oldest first with kind, status, message and result, cutting long text to 300 characters', () => {
    const longMessage = 'a'.repeat(400);
    const text = buildThreadHistoryText([
      buildTurnRecord({
        id: 'turn-1',
        kind: 'create',
        status: 'completed',
        userMessage: 'Build a landing page',
        createdAt,
        overrides: { assistantSummary: 'Built the landing page.' },
      }),
      buildTurnRecord({
        id: 'turn-2',
        kind: 'edit',
        status: 'failed',
        userMessage: longMessage,
        createdAt,
        overrides: { errorMessage: 'The model did not propose any change.' },
      }),
      buildTurnRecord({
        id: 'turn-3',
        kind: 'repair',
        status: 'completed',
        userMessage: 'Automatic repair: the preview failed to start.',
        createdAt,
      }),
    ]);

    expect(text).toBe(
      [
        '#1 [create, completed] User: Build a landing page | Result: Built the landing page.',
        `#2 [edit, failed] User: ${'a'.repeat(300)}… | Result: The model did not propose any change.`,
        '#3 [repair, completed] User: Automatic repair: the preview failed to start. | Result: no summary',
      ].join('\n')
    );
  });

  // TP11 (R1)
  test('TP11 the edit user message has its sections in the documented order with full file contents', () => {
    const message = buildEditUserMessage({
      baseRevisionId: 'rev_1',
      context,
      historyText: '#1 [create, completed] User: Build a landing page | Result: Built it.',
      userMessage: 'Make the hero darker',
    });

    expectInOrder(message, [
      '## Base revision',
      'rev_1',
      '## Repository map (every file; only the files below are shown in full)',
      context.repositoryMapText,
      '## Files you can edit',
      '--- file: src/components/hero.tsx ---',
      heroContent,
      '--- end of file: src/components/hero.tsx ---',
      '--- file: src/App.tsx ---',
      appContent,
      '--- end of file: src/App.tsx ---',
      '## Extra context',
      '### Brand colours (from design-notes)',
      'Primary is slate-900.',
      '## Recent conversation',
      '#1 [create, completed] User: Build a landing page | Result: Built it.',
      '## Request',
      'Make the hero darker',
    ]);
  });

  test('TP11 without extra snippets or history the edit message omits Extra context and says "No earlier changes."', () => {
    const message = buildEditUserMessage({
      baseRevisionId: 'rev_1',
      context: { ...context, extraSnippets: [] },
      historyText: '',
      userMessage: 'Make the hero darker',
    });

    expect(message).not.toContain('## Extra context');
    expectInOrder(message, ['## Recent conversation', 'No earlier changes.', '## Request']);
  });

  // TP11 (R14)
  test('TP11 the repair user message ends with the causing change and the last 6 000 characters of the error', () => {
    const errorText = `EARLY-NOISE-MARKER\n${'x'.repeat(REPAIR_ERROR_TEXT_MAX_CHARACTERS)}\nsrc/components/hero.tsx:9:2: ERROR: Unexpected "}"`;
    const message = buildRepairUserMessage({
      baseRevisionId: 'rev_1',
      context,
      previousChangeMessage: 'Make the hero darker',
      errorText,
    });

    expectInOrder(message, [
      '## Base revision',
      '## Repository map (every file; only the files below are shown in full)',
      '## Files you can edit',
      heroContent,
      '## The change that caused the error',
      'Make the hero darker',
      '## Error output',
      errorText.slice(-REPAIR_ERROR_TEXT_MAX_CHARACTERS),
    ]);
    expect(message).not.toContain('EARLY-NOISE-MARKER');
    expect(message).not.toContain('## Request');
  });

  test('TP11 a repair with no known causing change says "Unknown."', () => {
    const message = buildRepairUserMessage({
      baseRevisionId: 'rev_1',
      context,
      previousChangeMessage: null,
      errorText: 'boom',
    });

    expectInOrder(message, ['## The change that caused the error', 'Unknown.', '## Error output']);
  });

  // TP12 (R9) — prompt side
  test('TP12 the self-correct message names the file and the reason and holds its full current content', () => {
    const message = buildSelfCorrectUserMessage({
      baseRevisionId: 'rev_1',
      filePath: 'src/components/hero.tsx',
      currentContent: heroContent,
      failedEdit: {
        operation: 'patch',
        path: 'src/components/hero.tsx',
        blocks: [{ search: 'bg-white', replace: 'bg-slate-900' }],
      },
      failureReason: 'search_ambiguous',
    });

    expect(message).toContain('src/components/hero.tsx');
    expect(message).toContain('search_ambiguous');
    expect(message).toContain(heroContent);
    expect(message).not.toContain('FILE_PATH');
  });
});
