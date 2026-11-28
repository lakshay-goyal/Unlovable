import type {
  CodeGenerationSandboxStatus,
  PreviewProgressStatus,
  PreviewSessionSummary,
  ProjectStreamEvent,
} from '@repo/types';

export const PREVIEW_FAILED_FALLBACK_MESSAGE = 'The preview could not be started.';

// A change to the preview pane state. `previewUrl` is only present when the
// source carries a url; otherwise the pane keeps the url it already has.
export interface ProjectPreviewPatch {
  status: CodeGenerationSandboxStatus;
  previewUrl?: string;
  errorMessage: string | null;
}

const PREVIEW_STATUS_TO_SANDBOX_STATUS: Record<PreviewProgressStatus, CodeGenerationSandboxStatus> =
  {
    creating: 'creating',
    applying: 'syncing',
    installing: 'installing',
    starting: 'starting',
    ready: 'ready',
    paused: 'stopped',
    stopped: 'stopped',
    failed: 'failed',
  };

function buildPatch(
  status: PreviewProgressStatus,
  previewUrl: string | null,
  failureMessage: string | null
): ProjectPreviewPatch {
  const sandboxStatus = PREVIEW_STATUS_TO_SANDBOX_STATUS[status];
  const errorMessage =
    sandboxStatus === 'failed' ? failureMessage?.trim() || PREVIEW_FAILED_FALLBACK_MESSAGE : null;
  const patch: ProjectPreviewPatch = { status: sandboxStatus, errorMessage };

  if (previewUrl) {
    patch.previewUrl = previewUrl;
  }

  return patch;
}

export function previewPatchFromProjectEvent(
  event: ProjectStreamEvent
): ProjectPreviewPatch | null {
  if (event.type === 'preview_status') {
    return buildPatch(event.status, null, event.message);
  }

  if (event.type === 'preview_ready') {
    return buildPatch('ready', event.previewUrl, null);
  }

  if (event.type === 'preview_failed') {
    return buildPatch('failed', null, event.message);
  }

  return null;
}

export function previewPatchFromSummary(
  summary: PreviewSessionSummary | null
): ProjectPreviewPatch | null {
  if (!summary) {
    return null;
  }

  return buildPatch(summary.status, summary.previewUrl, summary.errorMessage);
}
