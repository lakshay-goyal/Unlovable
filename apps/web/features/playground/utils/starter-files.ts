import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { GeneratedCodeFile } from '@repo/types';

const STARTERS_ROOT = path.resolve(process.cwd(), '../../unlovable/starters');
const SKIPPED_DIRECTORIES = new Set([
  '.git',
  '.next',
  'dist',
  'node_modules',
  'out',
]);
const BINARY_EXTENSIONS = new Set([
  '.avif',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.png',
  '.webp',
]);

function getStarterName(techStack?: string | null) {
  return techStack === 'nextjs' ? 'next' : 'vite';
}

function getLanguageFromPath(filePath: string) {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const langMap: Record<string, string> = {
    css: 'css',
    html: 'html',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    py: 'python',
    sh: 'shell',
    ts: 'typescript',
    tsx: 'typescript',
  };

  return langMap[ext] || 'plaintext';
}

async function readStarterDirectory(
  root: string,
  current: string
): Promise<GeneratedCodeFile[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter(
        (entry) => !entry.name.startsWith('.') || entry.name === '.gitignore'
      )
      .filter(
        (entry) => !entry.isDirectory() || !SKIPPED_DIRECTORIES.has(entry.name)
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(async (entry) => {
        const absolutePath = path.join(current, entry.name);

        if (entry.isDirectory()) {
          return readStarterDirectory(root, absolutePath);
        }

        const relativePath = path
          .relative(root, absolutePath)
          .split(path.sep)
          .join('/');
        const ext = path.extname(entry.name).toLowerCase();
        const content = BINARY_EXTENSIONS.has(ext)
          ? `[binary asset: ${relativePath}]`
          : await readFile(absolutePath, 'utf8');

        return [
          {
            path: relativePath,
            content,
            language: getLanguageFromPath(relativePath),
          },
        ];
      })
  );

  return files.flat();
}

export async function readStarterFilesForTechStack(
  techStack?: string | null
): Promise<GeneratedCodeFile[]> {
  const starterName = getStarterName(techStack);
  const starterRoot = path.join(STARTERS_ROOT, starterName);

  try {
    return await readStarterDirectory(starterRoot, starterRoot);
  } catch {
    return [];
  }
}
