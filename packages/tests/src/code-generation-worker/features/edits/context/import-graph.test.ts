import { describe, expect, test } from 'bun:test';
import { findRelativeImportsInFile } from 'code-generation-worker/src/features/edits/context/import-graph.ts';

describe('relative import resolution', () => {
  // TP04 (R5)
  test('TP04 ./, ../, index files, re-exports and dynamic imports resolve to known paths; packages and unknown files are ignored', () => {
    const content = [
      "import React from 'react';",
      "import { Button } from './button';",
      "import { cn } from '../lib/utils';",
      "import Section from './section';",
      "export { Badge } from './badge';",
      "const LazyPanel = lazy(() => import('./lazy-panel'));",
      "import { Missing } from './missing';",
      "import { motion } from 'framer-motion';",
    ].join('\n');

    const imports = findRelativeImportsInFile({
      filePath: 'src/components/hero.tsx',
      content,
      knownPaths: new Set([
        'src/components/hero.tsx',
        'src/components/button.tsx',
        'src/lib/utils.ts',
        'src/components/section/index.tsx',
        'src/components/badge.tsx',
        'src/components/lazy-panel.jsx',
      ]),
    });

    expect([...imports].sort()).toEqual([
      'src/components/badge.tsx',
      'src/components/button.tsx',
      'src/components/lazy-panel.jsx',
      'src/components/section/index.tsx',
      'src/lib/utils.ts',
    ]);
  });

  test('TP04 "@/x" resolves from the app root', () => {
    const imports = findRelativeImportsInFile({
      filePath: 'app/page.tsx',
      content: "import { Hero } from '@/components/hero';\nimport { cn } from '@/lib/utils';",
      knownPaths: new Set(['app/page.tsx', 'components/hero.tsx', 'lib/utils.ts']),
    });

    expect([...imports].sort()).toEqual(['components/hero.tsx', 'lib/utils.ts']);
  });
});
