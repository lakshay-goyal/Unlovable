/**
 * Builds the full app a create turn commits: the starter project files with the model's files on
 * top (spec 06 of feature 001-architecture-revamp, decisions D5).
 *
 * These are the same merge rules the legacy sandbox runner applied inside the sandbox, moved before
 * the revision commit so the stored code equals the code the preview runs. Called by
 * `create-job-processor.ts`.
 */
/**
 * Builds the full app a create turn commits: the starter project files with the model's files on
 * top (spec 06 of feature 001-architecture-revamp, decisions D5).
 *
 * These are the same merge rules the legacy sandbox runner applied inside the sandbox, moved before
 * the revision commit so the stored code equals the code the preview runs. Called by
 * `create-job-processor.ts`.
 */
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';
import { packageJsonDependenciesSchema } from '@repo/validation-schemas';

import {
  getStarterFiles,
  isStarterInfrastructureFile,
  isStarterOwnedBuildFile,
  mergePackageJsonDependencies,
  sanitizeGeneratedFilePath,
} from '../sandbox/starter-files';

import { adaptStylesheetsToTailwindV4 } from './tailwind-stylesheets';
import { findUndeclaredPackages } from './undeclared-packages';

import type { GeneratedCodeFile } from '@repo/service-integrations/plans';
import type { TechStack } from '@repo/shared-types';
import type {
  GeneratedFile,
  StarterAppBuildResult,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/starter-app-files';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

async function readStarterFilesForTechStack(techStack: TechStack): Promise<GeneratedCodeFile[]> {
  const template = getCodegenPreviewTemplate(techStack);
  if (!template) return [];
  return getStarterFiles(template);
}

/** A generated package.json keeps the starter's dependencies it forgot; invalid JSON stays as generated. */
function mergeGeneratedPackageJsonWithStarter(
  generatedContent: string,
  starterPackage: GeneratedCodeFile
): string {
  const merged = mergePackageJsonDependencies(
    { path: 'package.json', content: generatedContent, language: starterPackage.language },
    starterPackage
  );
  return merged.content;
}

/** Declares packages the code imports but package.json lacks; invalid JSON stays as generated. */
function declareImportedPackages(contentByPath: Map<string, string>): void {
  const packageJson = contentByPath.get('package.json');
  if (packageJson === undefined) return;
  let manifest: ReturnType<typeof packageJsonDependenciesSchema.parse>;
  try {
    manifest = packageJsonDependenciesSchema.parse(JSON.parse(packageJson));
  } catch {
    return;
  }
  const declared = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ]);
  const missing = findUndeclaredPackages(contentByPath, declared);
  if (missing.length === 0) return;

  logGenerationPipelineEvent('info', 'codegen.create.undeclared_packages_added', {
    packages: missing.join(', '),
  });
  const dependencies = { ...manifest.dependencies };
  for (const name of missing) dependencies[name] = 'latest';
  contentByPath.set('package.json', `${JSON.stringify({ ...manifest, dependencies }, null, 2)}\n`);
}

export async function buildFullAppFilesFromStarterAndGeneratedFiles(input: {
  techStack: TechStack;
  generatedFiles: GeneratedFile[];
}): Promise<StarterAppBuildResult> {
  // Step 1: start from the starter project of the stack (none for stacks without a preview).
  const starterFiles = await readStarterFilesForTechStack(input.techStack);
  const starterPackage = starterFiles.find((file) => file.path === 'package.json');
  const contentByPath = new Map<string, string>();
  for (const starterFile of starterFiles) {
    contentByPath.set(starterFile.path, starterFile.content);
  }

  // Step 2: every generated file with a safe path overrides the starter file with the same path.
  // The starter's build setup is kept, so tool versions and config always match.
  const droppedUnsafePaths: string[] = [];
  const ignoredBuildFilePaths: string[] = [];
  for (const generatedFile of input.generatedFiles) {
    const safePath = sanitizeGeneratedFilePath(generatedFile.path);
    if (safePath === null) {
      droppedUnsafePaths.push(generatedFile.path);
      continue;
    }
    if (starterFiles.length > 0 && isStarterOwnedBuildFile(safePath)) {
      ignoredBuildFilePaths.push(safePath);
      continue;
    }
    let content = generatedFile.content;
    if (safePath === 'package.json' && starterPackage) {
      content = mergeGeneratedPackageJsonWithStarter(content, starterPackage);
    }
    contentByPath.set(safePath, content);
  }

  // Step 3: starter infrastructure (shadcn ui, hooks, tsconfig) always wins over generated copies.
  for (const starterFile of starterFiles) {
    if (isStarterInfrastructureFile(starterFile)) {
      contentByPath.set(starterFile.path, starterFile.content);
    }
  }

  // Step 4: fix what models get wrong most: Tailwind v3 stylesheets and undeclared packages.
  if (starterFiles.length > 0) {
    if (ignoredBuildFilePaths.length > 0) {
      logGenerationPipelineEvent('info', 'codegen.create.generated_build_files_ignored', {
        paths: ignoredBuildFilePaths.join(', '),
      });
    }
    adaptStylesheetsToTailwindV4(contentByPath);
    declareImportedPackages(contentByPath);
  }

  // Step 5: return the files sorted by path so the same input always gives the same revision.
  const files: RevisionFile[] = [];
  for (const [path, content] of contentByPath) {
    files.push({ path, content });
  }
  files.sort((left, right) => left.path.localeCompare(right.path));

  return { files, droppedUnsafePaths, starterFileCount: starterFiles.length };
}
