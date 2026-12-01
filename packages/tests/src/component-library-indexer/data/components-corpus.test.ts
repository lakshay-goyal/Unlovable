import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { workspaceDirectory } from '../../support/paths';

// The component corpus sets the quality bar of generated apps: codegen receives each retrieved
// document's code. These checks keep every curated document retrievable and buildable in the
// Next.js starter. The original imported hero documents (HeroSection 1–5) predate the format.

const COMPONENTS_DIR = workspaceDirectory('packages/component-library-indexer/data/Components');
const LEGACY_DOCUMENTS = new Set([
  'HeroSection/1.md',
  'HeroSection/2.md',
  'HeroSection/3.md',
  'HeroSection/4.md',
  'HeroSection/5.md',
]);
const ALLOWED_IMPORT =
  /^(react|next\/link|recharts|lucide-react|@\/lib\/utils|@\/components\/ui\/[a-z-]+)$/;

const documents = readdirSync(COMPONENTS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((folder) =>
    readdirSync(path.join(COMPONENTS_DIR, folder.name))
      .filter((file) => file.endsWith('.md'))
      .map((file) => `${folder.name}/${file}`)
  )
  .filter((relative) => !LEGACY_DOCUMENTS.has(relative))
  .sort();

function read(relative: string): string {
  return readFileSync(path.join(COMPONENTS_DIR, relative), 'utf8');
}

describe('component corpus', () => {
  test('covers the sections and app surfaces generated apps are built from', () => {
    const types = new Set(documents.map((relative) => relative.split('/')[0]));
    for (const type of [
      'Navbar',
      'HeroSection',
      'Features',
      'Pricing',
      'Testimonials',
      'FAQ',
      'CTA',
      'Footer',
      'Dashboard',
      'DataTable',
      'AuthForm',
      'Settings',
    ]) {
      expect(types.has(type)).toBe(true);
    }
  });

  test.each(documents)(
    '%s has a typed title, retrieval keywords and the documented sections',
    (relative) => {
      const content = read(relative);
      const subcategory = relative.split('/')[0] ?? '';

      expect(content.split('\n')[0]).toMatch(new RegExp(`^# .+ — ${subcategory} component$`));
      expect(content).toContain('**Best for:**');
      expect(content).toContain('**Keywords:**');
      expect(content).toContain('## Design notes');
      expect(content).toContain('## Customization');
    }
  );

  test.each(documents)(
    '%s holds exactly one tsx block that imports only what the starter ships',
    (relative) => {
      const blocks = [...read(relative).matchAll(/^```tsx\n([\s\S]*?)^```/gm)].map(
        (match) => match[1] ?? ''
      );
      expect(blocks).toHaveLength(1);

      const imports = [...(blocks[0] ?? '').matchAll(/^(?:import\b.*|\}) from '([^']+)';?$/gm)].map(
        (match) => match[1] ?? ''
      );
      expect(imports.filter((specifier) => !ALLOWED_IMPORT.test(specifier))).toEqual([]);
    }
  );

  test.each(documents)(
    '%s colors only through theme tokens and renders deterministically',
    (relative) => {
      const code = read(relative).match(/^```tsx\n([\s\S]*?)^```/m)?.[1] ?? '';

      expect(code).not.toMatch(
        /\b(?:bg|text|border|from|to|via|ring)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/
      );
      expect(code).not.toMatch(/Math\.random\(|Date\.now\(/);
    }
  );
});
