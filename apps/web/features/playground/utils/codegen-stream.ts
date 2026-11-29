import type { CodeGenerationSandboxStatus } from '@repo/shared-types';

export function shouldConnectCodegenStream(input: {
  codeGenerationId: string | null | undefined;
  status: string;
  replayMode: boolean;
  sandboxStatus: CodeGenerationSandboxStatus | null;
  projectId: string | null;
}): boolean {
  if (!input.codeGenerationId || input.status === 'failed') {
    return false;
  }

  if (!input.replayMode) {
    return input.status !== 'completed';
  }

  // A reopened project generation replays its files locally and gets its
  // preview from the project stream, so the legacy stream has nothing to add.
  if (input.projectId) {
    return false;
  }

  return input.sandboxStatus !== 'ready';
}

// Files parsed from the first generation's XML are older than any committed
// revision, so once a revision is shown they must not overwrite it.
export function shouldApplyGenerationXmlFiles(input: {
  appliedRevisionNumber: number | null;
}): boolean {
  return input.appliedRevisionNumber === null;
}
