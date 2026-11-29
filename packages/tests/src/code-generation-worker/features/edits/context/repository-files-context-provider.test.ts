import { describe, expect, test } from 'bun:test';
import { buildRepositoryMapText } from 'code-generation-worker/src/features/edits/context/repo-map.ts';
import { RepositoryFilesContextProvider } from 'code-generation-worker/src/features/edits/context/repository-files-context-provider.ts';

import type { EditContextRequest } from '@repo/shared-types/code-generation-worker/features/edits/context/context-source-provider';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

function padTo(text: string, length: number): string {
  return `${text}\n${'/'.repeat(Math.max(0, length - text.length - 1))}`;
}

function buildRequest(
  files: RevisionFile[],
  userMessage: string,
  maxCharacters: number
): EditContextRequest {
  return {
    projectId: 'project-1',
    turnId: 'turn-edit-1',
    techStack: 'reactjs',
    userMessage,
    files,
    focusPaths: [],
    maxCharacters,
  };
}

describe('repository files context provider', () => {
  // TP07 (R5, E3, E4)
  test('TP07 skips a top file larger than the budget and lock files, includes the next files whole, never a partial file', async () => {
    const files: RevisionFile[] = [
      {
        path: 'src/components/hero.tsx',
        content: padTo(
          "import { Button } from './button';\nexport function Hero() { return <Button />; }",
          3_000
        ),
      },
      { path: 'bun.lock', content: padTo('hero darker gradient background hero darker', 300) },
      {
        path: 'src/App.tsx',
        content: padTo(
          "import { Hero } from './components/hero';\nexport default function App() { return <Hero />; }",
          200
        ),
      },
      {
        path: 'src/main.tsx',
        content: padTo("import App from './App';\nrender(<App />);", 700),
      },
      {
        path: 'src/components/button.tsx',
        content: padTo('export function Button() { return <button />; }', 150),
      },
      { path: 'src/lib/data.ts', content: 'export const items = [];' },
    ];
    const repositoryMapLength = buildRepositoryMapText(files).length;
    const provider = new RepositoryFilesContextProvider();

    const snippets = await provider.collectContext(
      buildRequest(
        files,
        'Make the hero darker with a gradient background',
        repositoryMapLength + 850
      )
    );

    expect(provider.providerName).toBe('repository-files');
    expect(snippets.map((snippet) => snippet.filePath)).toEqual([
      'src/App.tsx',
      'src/components/button.tsx',
    ]);
    for (const snippet of snippets) {
      const original = files.find((file) => file.path === snippet.filePath);
      expect(snippet).toEqual({
        sourceName: 'repository-files',
        title: original!.path,
        text: original!.content,
        filePath: original!.path,
      });
    }
  });

  // TP08 (R5, E2)
  test('TP08 a request with no useful words still gets the existing entry files', async () => {
    const files: RevisionFile[] = [
      { path: 'src/App.tsx', content: 'export default function App() { return null; }' },
      { path: 'src/main.tsx', content: "import App from './App';" },
      { path: 'src/lib/data.ts', content: 'export const items = [];' },
    ];

    const snippets = await new RepositoryFilesContextProvider().collectContext(
      buildRequest(files, 'Can you make it nicer please?', 60_000)
    );

    expect(snippets.map((snippet) => snippet.filePath).sort()).toEqual([
      'src/App.tsx',
      'src/main.tsx',
    ]);
  });

  test('TP08 a Next.js app with an empty request gets app/page.tsx and app/layout.tsx', async () => {
    const files: RevisionFile[] = [
      { path: 'app/page.tsx', content: 'export default function Page() { return null; }' },
      { path: 'app/layout.tsx', content: 'export default function RootLayout() { return null; }' },
      { path: 'lib/data.ts', content: 'export const items = [];' },
    ];

    const snippets = await new RepositoryFilesContextProvider().collectContext(
      buildRequest(files, '', 60_000)
    );

    expect(snippets.map((snippet) => snippet.filePath).sort()).toEqual([
      'app/layout.tsx',
      'app/page.tsx',
    ]);
  });
});
