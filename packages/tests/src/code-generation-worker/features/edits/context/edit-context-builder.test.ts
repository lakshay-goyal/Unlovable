import { describe, expect, test } from 'bun:test';
import { EditContextBuilder } from 'code-generation-worker/src/features/edits/context/edit-context-builder.ts';
import { buildRepositoryMapText } from 'code-generation-worker/src/features/edits/context/repo-map.ts';

import type {
  ContextSnippet,
  ContextSourceProvider,
  EditContextRequest,
} from '@repo/shared-types/code-generation-worker/features/edits/context/context-source-provider';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

class FixedSnippetsProvider implements ContextSourceProvider {
  constructor(
    readonly providerName: string,
    private readonly snippets: ContextSnippet[]
  ) {}

  async collectContext(): Promise<ContextSnippet[]> {
    return this.snippets;
  }
}

class BrokenProvider implements ContextSourceProvider {
  readonly providerName = 'broken-web-crawl';

  async collectContext(): Promise<ContextSnippet[]> {
    throw new Error('The crawler could not reach the site.');
  }
}

const files: RevisionFile[] = [
  { path: 'src/App.tsx', content: 'export default function App() { return null; }' },
  { path: 'src/components/hero.tsx', content: 'export function Hero() { return null; }' },
];

const request: EditContextRequest = {
  projectId: 'project-1',
  turnId: 'turn-edit-1',
  techStack: 'reactjs',
  userMessage: 'Make the hero darker',
  files,
  focusPaths: [],
  maxCharacters: 60_000,
};

describe('edit context builder', () => {
  // TP09 (R4, E15)
  test('TP09 file snippets become editable files, others become extra snippets, the map covers every file, and a throwing provider is skipped', async () => {
    const designNote: ContextSnippet = {
      sourceName: 'design-notes',
      title: 'Brand colours',
      text: 'Primary is slate-900.',
      filePath: null,
    };
    const builder = new EditContextBuilder([
      new FixedSnippetsProvider('repository-files', [
        {
          sourceName: 'repository-files',
          title: 'src/components/hero.tsx',
          text: files[1]!.content,
          filePath: 'src/components/hero.tsx',
        },
      ]),
      new BrokenProvider(),
      new FixedSnippetsProvider('design-notes', [designNote]),
      new FixedSnippetsProvider('more-files', [
        {
          sourceName: 'more-files',
          title: 'src/App.tsx',
          text: files[0]!.content,
          filePath: 'src/App.tsx',
        },
      ]),
    ]);

    const context = await builder.buildEditContext(request);

    expect(context.repositoryMapText).toBe(buildRepositoryMapText(files));
    expect(context.editableFiles).toEqual([
      { path: 'src/components/hero.tsx', content: files[1]!.content },
      { path: 'src/App.tsx', content: files[0]!.content },
    ]);
    expect(context.extraSnippets).toEqual([designNote]);
    expect(context.contextFilePaths).toEqual(['src/components/hero.tsx', 'src/App.tsx']);
    expect(context.usedCharacters).toBeGreaterThan(0);
  });
});
