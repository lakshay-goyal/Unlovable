import type { GeneratedCodeFile } from '@repo/shared-types';

export function mergeTemplateAndGeneratedFiles(
  starterFiles: GeneratedCodeFile[],
  generatedFiles: GeneratedCodeFile[]
) {
  const filesByPath = new Map<string, GeneratedCodeFile>();

  starterFiles.forEach((file) => filesByPath.set(file.path, file));
  generatedFiles.forEach((file) => filesByPath.set(file.path, file));

  return Array.from(filesByPath.values());
}
