import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';

import { DATA_DIR } from '@repo/utils/config/component-indexing';

import { log } from '../logging/component-indexing-logger';

import type { SourceDocument } from '@repo/shared-types/component-library-indexer/component-library-document-types';

/** Recursively collect every `.md` file path under `dir`. */
async function walkMarkdown(dir: string): Promise<string[]> {
  let entries;

  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    log.warn('loader.dir.unreadable', {
      dir,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return [];
  }

  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await walkMarkdown(fullPath)));
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
      files.push(fullPath);
    }
  }

  return files;
}

/** Derive a human title from the first markdown heading, else the file name. */
function deriveTitle(content: string, fileName: string): string {
  for (const line of content.split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.*\S)\s*$/);
    if (heading?.[1]) {
      return heading[1].trim();
    }
  }
  return fileName;
}

/**
 * Map a file's location under the data root into category/subcategory.
 * `Components/HeroSection/1.md` → category `Components`, subcategory `HeroSection`.
 * Files placed directly under the root fall back to category `root`.
 */
function deriveTaxonomy(relativePath: string): { category: string; subcategory: string } {
  const segments = relativePath.split('/').slice(0, -1); // drop the file name
  const [category, ...rest] = segments;
  return {
    category: category ?? 'root',
    subcategory: rest.join('/'),
  };
}

/**
 * Load every markdown document under {@link DATA_DIR}. Folder layout is read at
 * runtime, so adding folders/sub-folders or files requires no code changes.
 */
export async function loadComponentLibraryMarkdownDocuments(
  dataDir = DATA_DIR
): Promise<SourceDocument[]> {
  log.info('loader.start', { dataDir });

  const filePaths = await walkMarkdown(dataDir);
  const documents: SourceDocument[] = [];

  for (const absolutePath of filePaths) {
    const content = await readFile(absolutePath, 'utf8');
    const relativePath = relative(dataDir, absolutePath).split(sep).join('/');
    const fileName = basename(absolutePath, extname(absolutePath));
    const { category, subcategory } = deriveTaxonomy(relativePath);

    documents.push({
      absolutePath,
      relativePath,
      category,
      subcategory,
      fileName,
      title: deriveTitle(content, fileName),
      content,
    });
  }

  log.info('loader.done', { documents: documents.length });
  return documents;
}
