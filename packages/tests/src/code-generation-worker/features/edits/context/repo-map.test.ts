import { describe, expect, test } from 'bun:test';
import { buildRepositoryMapText } from 'code-generation-worker/src/features/edits/context/repo-map.ts';

describe('repository map', () => {
  // TP05 (R5)
  test('TP05 one line per file, sorted by path, listing exported names', () => {
    const text = buildRepositoryMapText([
      {
        path: 'lib/utils.ts',
        content:
          'export function cn(...values: string[]) { return values.join(" "); }\nexport type ClassValue = string;',
      },
      { path: 'public/robots.txt', content: 'User-agent: *' },
      {
        path: 'app/layout.tsx',
        content:
          "export const metadata = { title: 'Pets' };\nexport default function RootLayout() { return null; }",
      },
      { path: 'app/page.tsx', content: 'export default async function Page() { return null; }' },
    ]);

    expect(text).toBe(
      [
        'app/layout.tsx — exports: metadata, RootLayout',
        'app/page.tsx — exports: Page',
        'lib/utils.ts — exports: cn, ClassValue',
        'public/robots.txt',
      ].join('\n')
    );
  });
});
