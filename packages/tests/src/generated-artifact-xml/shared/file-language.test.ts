import { describe, expect, test } from 'bun:test';

import { getLanguageFromFilePath } from '@repo/generated-artifact-xml/src/shared/file-language.ts';

describe('getLanguageFromFilePath', () => {
  // TP03 (R16)
  test.each([
    ['src/App.ts', 'typescript'],
    ['src/App.tsx', 'typescript'],
    ['src/main.js', 'javascript'],
    ['src/Button.jsx', 'javascript'],
    ['vite.config.mjs', 'javascript'],
    ['postcss.config.cjs', 'javascript'],
    ['src/index.css', 'css'],
    ['src/theme.scss', 'scss'],
    ['index.html', 'html'],
    ['package.json', 'json'],
    ['README.md', 'markdown'],
    ['.github/workflows/ci.yml', 'yaml'],
    ['docker-compose.yaml', 'yaml'],
    ['public/logo.svg', 'xml'],
    ['scripts/setup.sh', 'shell'],
    ['tools/seed.py', 'python'],
    ['src/COMPONENT.TSX', 'typescript'],
  ])('TP03 a file named %s is %s', (filePath, expectedLanguage) => {
    expect(getLanguageFromFilePath(filePath)).toBe(expectedLanguage);
  });

  // TP03 (R16)
  test.each([['Dockerfile'], ['public/favicon.ico'], ['notes.txt'], ['.env']])(
    'TP03 an unknown file %s is plaintext',
    (filePath) => {
      expect(getLanguageFromFilePath(filePath)).toBe('plaintext');
    }
  );
});
