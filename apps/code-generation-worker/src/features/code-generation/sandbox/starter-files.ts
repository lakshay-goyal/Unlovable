/**
 * Local starter-template file access + the merge rules applied before a build.
 *
 * Each preview template (React/Vite, Next.js) has a starter project checked into
 * `sandbox-templates/starters`. These helpers locate that starter on disk, read its files
 * (skipping binaries / build dirs), and reconcile them with the LLM output:
 * restoring shadcn infrastructure, merging starter deps into the generated
 * package.json, and sanitising generated paths so nothing escapes the app dir.
 *
 * Create jobs now apply these merge rules before the revision commit
 * (`starter-app-files.ts`, spec 06), so the stored revision is the full app the sandbox runs.
 */

/**
 * Local starter-template file access + the merge rules applied before a build.
 *
 * Each preview template (React/Vite, Next.js) has a starter project checked into
 * `sandbox-templates/starters`. These helpers locate that starter on disk, read its files
 * (skipping binaries / build dirs), and reconcile them with the LLM output:
 * restoring shadcn infrastructure, merging starter deps into the generated
 * package.json, and sanitising generated paths so nothing escapes the app dir.
 *
 * Create jobs now apply these merge rules before the revision commit
 * (`starter-app-files.ts`, spec 06), so the stored revision is the full app the sandbox runs.
 */
/**
 * Local starter-template file access + the merge rules applied before a build.
 *
 * Each preview template (React/Vite, Next.js) has a starter project checked into
 * `sandbox-templates/starters`. These helpers locate that starter on disk, read its files
 * (skipping binaries / build dirs), and reconcile them with the LLM output:
 * restoring shadcn infrastructure, merging starter deps into the generated
 * package.json, and sanitising generated paths so nothing escapes the app dir.
 *
 * Create jobs now apply these merge rules before the revision commit
 * (`starter-app-files.ts`, spec 06), so the stored revision is the full app the sandbox runs.
 */
/**
 * Local starter-template file access + the merge rules applied before a build.
 *
 * Each preview template (React/Vite, Next.js) has a starter project checked into
 * `sandbox-templates/starters`. These helpers locate that starter on disk, read its files
 * (skipping binaries / build dirs), and reconcile them with the LLM output:
 * restoring shadcn infrastructure, merging starter deps into the generated
 * package.json, and sanitising generated paths so nothing escapes the app dir.
 *
 * Create jobs now apply these merge rules before the revision commit
 * (`starter-app-files.ts`, spec 06), so the stored revision is the full app the sandbox runs.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { e2bNextTemplate, e2bViteTemplate } from '@repo/utils/config/code-generation';
import { getCodegenPreviewTemplateAlias } from '@repo/utils/constants/generation/codegen';
import { packageJsonDependenciesSchema } from '@repo/validation-schemas';

import { getLanguageFromPath } from '../artifacts/artifact-parser';

import type { GeneratedCodeFile } from '@repo/service-integrations/plans';
import type { CodegenPreviewTemplate } from '@repo/shared-types/service-integrations/constants/codegen';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const starterRootCandidates = [
  path.resolve(process.cwd(), '../../sandbox-templates/starters'),
  path.resolve(process.cwd(), 'sandbox-templates/starters'),
  path.resolve(moduleDir, '../../../sandbox-templates/starters'),
  path.resolve(moduleDir, '../../../../../../sandbox-templates/starters'),
];
const skippedStarterDirectories = new Set(['.git', '.next', 'dist', 'node_modules', 'out']);
const skippedStarterExtensions = new Set([
  '.avif',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.png',
  '.webp',
]);

export function getSandboxTemplateAlias(template: CodegenPreviewTemplate) {
  const envOverride = template.kind === 'vite' ? e2bViteTemplate : e2bNextTemplate;

  return envOverride ?? getCodegenPreviewTemplateAlias(template);
}

export function sanitizeGeneratedFilePath(filePath: string) {
  const normalized = path.posix.normalize(filePath.replaceAll('\\', '/'));

  if (
    !normalized ||
    normalized === '.' ||
    path.posix.isAbsolute(normalized) ||
    normalized.startsWith('../') ||
    normalized === '..' ||
    normalized.includes('/../')
  ) {
    return null;
  }

  const segments = normalized.split('/');
  const blockedSegments = new Set(['node_modules', '.git', 'dist', '.next']);

  if (segments.some((segment) => blockedSegments.has(segment))) {
    return null;
  }

  return normalized;
}

async function pathExists(inputPath: string) {
  try {
    await readdir(inputPath);
    return true;
  } catch {
    return false;
  }
}

async function getStarterRoot(template: CodegenPreviewTemplate) {
  for (const rootCandidate of starterRootCandidates) {
    const starterRoot = path.join(rootCandidate, template.starterName);

    if (await pathExists(starterRoot)) {
      return starterRoot;
    }
  }

  return null;
}

async function readStarterFiles(root: string, current = root): Promise<GeneratedCodeFile[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith('.') || entry.name === '.gitignore')
      .filter((entry) => !entry.isDirectory() || !skippedStarterDirectories.has(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(async (entry) => {
        const absolutePath = path.join(current, entry.name);

        if (entry.isDirectory()) {
          return readStarterFiles(root, absolutePath);
        }

        const extension = path.extname(entry.name).toLowerCase();

        if (skippedStarterExtensions.has(extension)) {
          return [];
        }

        const relativePath = path.relative(root, absolutePath).split(path.sep).join('/');

        return [
          {
            path: relativePath,
            content: await readFile(absolutePath, 'utf8'),
            language: getLanguageFromPath(relativePath),
          },
        ];
      })
  );

  return files.flat();
}

export async function getStarterFiles(template: CodegenPreviewTemplate) {
  const starterRoot = await getStarterRoot(template);

  if (!starterRoot) {
    return [];
  }

  return readStarterFiles(starterRoot);
}

export function isStarterInfrastructureFile(file: GeneratedCodeFile) {
  return (
    file.path.startsWith('components/ui/') ||
    file.path.startsWith('hooks/') ||
    file.path === 'components.json' ||
    file.path === 'lib/utils.ts' ||
    file.path === 'tsconfig.json'
  );
}

export function mergePackageJsonDependencies(
  generatedPackage: GeneratedCodeFile,
  starterPackage: GeneratedCodeFile
) {
  try {
    // An invalid shape throws here and keeps the generated file untouched below.
    const generated = packageJsonDependenciesSchema.parse(JSON.parse(generatedPackage.content));
    const starter = packageJsonDependenciesSchema.parse(JSON.parse(starterPackage.content));

    return {
      ...generatedPackage,
      content: `${JSON.stringify(
        {
          ...generated,
          dependencies: {
            ...(starter.dependencies ?? {}),
            ...(generated.dependencies ?? {}),
          },
          devDependencies: {
            ...(starter.devDependencies ?? {}),
            ...(generated.devDependencies ?? {}),
          },
        },
        null,
        2
      )}\n`,
    };
  } catch {
    return generatedPackage;
  }
}
