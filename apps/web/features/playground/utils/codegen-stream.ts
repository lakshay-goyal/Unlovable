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

const CODEGEN_STATUS_RANK: Record<string, number> = {
  queued: 1,
  running: 2,
  completed: 3,
  failed: 3,
};

/**
 * Status changes from the live stream only move forward. A reconnect replays the
 * stream from its first event, and a replayed `queued` must not send a running or
 * finished generation back to the queue.
 */
export function advanceCodegenStatus(current: string, next: string): string {
  const currentRank = CODEGEN_STATUS_RANK[current] ?? 0;
  const nextRank = CODEGEN_STATUS_RANK[next] ?? 0;
  if (currentRank === CODEGEN_STATUS_RANK.completed) return current;
  return nextRank >= currentRank ? next : current;
}
