import { isSandboxPreparingPreview } from '@repo/generation-display-formatters';

import type { CodeGenerationSandboxStatus, GeneratedCodeAction } from '@repo/shared-types';
import type { StatusTone } from '@repo/shared-types/web/shared/components/layout/app-topbar';

export function getSandboxTone(status: CodeGenerationSandboxStatus | null): StatusTone {
  if (status === 'ready') {
    return 'sage';
  }

  if (status === 'failed') {
    return 'blush';
  }

  if (status === 'unsupported' || status === 'stopped') {
    return 'sun';
  }

  return isSandboxPreparingPreview(status) ? 'sky' : 'neutral';
}

export function getChatSubtitle(status: string) {
  switch (status) {
    case 'queued':
      return 'Waiting for a free builder...';
    case 'assigned':
    case 'running':
      return 'Writing your code...';
    case 'completed':
      return 'All done, ask for a change';
    case 'failed':
      return 'Hit a snag';
    default:
      return 'Ready when you are';
  }
}

export function formatActionLabel(action: GeneratedCodeAction) {
  if (action.type === 'file') {
    return action.filePath ?? 'File';
  }

  if (action.type === 'shell') {
    return 'Shell command';
  }

  return 'Assistant';
}

export function getActionStatement(action: GeneratedCodeAction, starterPaths: Set<string>) {
  if (action.type === 'file' && action.filePath) {
    const verb = starterPaths.has(action.filePath) ? 'Updating' : 'Creating';
    const status = action.content ? `${action.content.length} chars streamed` : 'opening file';

    return `${verb} ${action.filePath} · ${status}`;
  }

  if (action.type === 'shell') {
    return 'Preparing project command';
  }

  if (action.type === 'chatbot-header') {
    return 'Starting the build';
  }

  if (action.type === 'chatbot-footer') {
    return 'Finishing the build';
  }

  return 'Processing build step';
}
