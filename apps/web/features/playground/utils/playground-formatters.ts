import { isSandboxPreparingPreview } from '@repo/generation-display-formatters';

import type { CodeGenerationSandboxStatus } from '@repo/shared-types';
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
