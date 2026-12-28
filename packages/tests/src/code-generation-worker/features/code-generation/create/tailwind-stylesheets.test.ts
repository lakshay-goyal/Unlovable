import { describe, expect, test } from 'bun:test';
import { adaptStylesheetsToTailwindV4 } from 'code-generation-worker/src/features/code-generation/create/tailwind-stylesheets.ts';

function adapt(files: Record<string, string>): Record<string, string> {
  const contentByPath = new Map(Object.entries(files));
  adaptStylesheetsToTailwindV4(contentByPath);
  return Object.fromEntries(contentByPath);
}

describe('adaptStylesheetsToTailwindV4', () => {
  test('replaces the three v3 directives with one v4 import and links the generated config', () => {
    const result = adapt({
      'src/index.css':
        '@tailwind base;\n@tailwind components;\n@tailwind utilities;\nbody { margin: 0 }\n',
      'tailwind.config.js': 'export default {};',
    });

    expect(result['src/index.css']).toBe(
      '@import "tailwindcss";\n@config "../tailwind.config.js";\n\n\nbody { margin: 0 }\n'
    );
  });

  test('leaves a correct v4 stylesheet unchanged', () => {
    const css = "@import 'tailwindcss';\n@theme { --color-primary: #123456; }\n";

    expect(adapt({ 'src/index.css': css })['src/index.css']).toBe(css);
  });

  test('does not link a config twice', () => {
    const css = '@import "tailwindcss";\n@config "../tailwind.config.ts";\n';

    expect(adapt({ 'app/globals.css': css, 'tailwind.config.ts': '' })['app/globals.css']).toBe(
      css
    );
  });

  test('adds the import to the entry stylesheet when no file loads Tailwind', () => {
    const result = adapt({
      'src/index.css': 'body { margin: 0 }',
      'src/other.css': 'a { top: 0 }',
    });

    expect(result['src/index.css']).toBe('@import "tailwindcss";\nbody { margin: 0 }');
    expect(result['src/other.css']).toBe('a { top: 0 }');
  });

  test('makes unmapped colour variables usable as Tailwind colours, wrapping bare HSL values', () => {
    const css = adapt({
      'src/index.css':
        '@import "tailwindcss";\n:root {\n  --border: 214 32% 91%;\n  --primary: #5b2a86;\n}\n',
    })['src/index.css'];

    expect(css).toEndWith(
      '@theme inline {\n  --color-primary: var(--primary);\n  --color-border: hsl(var(--border));\n}\n'
    );
  });

  test('does not remap a colour the stylesheet or the config already maps', () => {
    const css =
      '@import "tailwindcss";\n@config "../tailwind.config.js";\n:root { --border: 0 0% 9%; --ring: 0 0% 9%; }\n@theme { --color-ring: red; }\n';

    expect(
      adapt({
        'src/index.css': css,
        'tailwind.config.js':
          "export default { theme: { colors: { border: 'hsl(var(--border))' } } }",
      })['src/index.css']
    ).toBe(css);
  });
});
