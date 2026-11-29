import { buildModeLabels, techStackLabels } from '@repo/service-integrations';

import type { BuildMode, CodeGenerationSandboxStatus, TechStack } from '@repo/shared-types';
import type { CodegenFileProgress } from '@repo/shared-types/generation-display-formatters/index';

/** Formats a saved plan timestamp using the caller’s locale and both date and time. */
export function formatPlanDate(value: Date | string, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

/** Returns the client-facing technology name, preserving unknown values for forward compatibility. */
export function getTechStackLabel(value: string) {
  return value in techStackLabels ? techStackLabels[value as TechStack] : value;
}

/** Returns the client-facing plan/build mode name, preserving unknown values. */
export function getBuildModeLabel(value: string) {
  return value in buildModeLabels ? buildModeLabels[value as BuildMode] : value;
}

/** Formats a compact plan status for badges and history rows. */
export function getPlanStatusShortLabel(status?: string | null) {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'assigned':
      return 'Assigned';
    case 'running':
      return 'Generating';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case undefined:
    case null:
    default:
      return 'Saved';
  }
}

/** Formats code-generation progress for client status badges. */
export function getCodeGenerationStatusLabel(status?: string | null) {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'assigned':
      return 'Assigned';
    case 'running':
      return 'Building';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case undefined:
    case null:
    default:
      return 'Saved';
  }
}

/** Describes preview startup progress and uses the supplied fallback for absent or unknown states. */
export function getSandboxStatusLabel(
  status?: CodeGenerationSandboxStatus | null,
  fallback = 'Project generation'
) {
  switch (status) {
    case 'unsupported':
      return 'Preview unavailable';
    case 'creating':
      return 'Creating sandbox';
    case 'syncing':
      return 'Syncing project';
    case 'installing':
      return 'Installing';
    case 'building':
      return 'Building preview';
    case 'starting':
      return 'Starting preview';
    case 'ready':
      return 'Preview ready';
    case 'stopped':
      return 'Preview stopped';
    case 'failed':
      return 'Preview failed';
    case undefined:
    case null:
    default:
      return fallback;
  }
}

/** True for queued, assigned, or running plan/code-generation jobs. */
export function isGenerationInProgress(status?: string | null) {
  return status === 'queued' || status === 'assigned' || status === 'running';
}

/** True when a generation completed or failed; saved drafts have not finished a job. */
export function isGenerationFinished(status?: string | null) {
  return status === 'completed' || status === 'failed';
}

/** True for ready, failed, unsupported, or stopped previews; this does not mean the preview succeeded. */
export function isPreviewPreparationFinished(status?: CodeGenerationSandboxStatus | null) {
  return (
    status === 'ready' || status === 'failed' || status === 'unsupported' || status === 'stopped'
  );
}

/** True while a preview is creating, syncing, installing, building, or starting. */
export function isSandboxPreparingPreview(status?: CodeGenerationSandboxStatus | null) {
  return (
    status === 'creating' ||
    status === 'syncing' ||
    status === 'installing' ||
    status === 'building' ||
    status === 'starting'
  );
}

function parseBoltActionAttributes(value: string) {
  const attrs: Record<string, string> = {};

  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ''] = (match[2] ?? '')
      .replaceAll('&quot;', '"')
      .replaceAll('&apos;', "'")
      .replaceAll('&gt;', '>')
      .replaceAll('&lt;', '<')
      .replaceAll('&amp;', '&');
  }

  return attrs;
}

/** Extracts completed file paths and the currently open file action from partial Bolt XML; does not validate or apply artifacts. */
export function parseGeneratedFileProgressFromXml(xml: string): CodegenFileProgress {
  const completedFilePaths: string[] = [];
  const seenPaths = new Set<string>();

  const actionRegex = /<boltAction\b([^>]*)>\s*<!\[CDATA\[[\s\S]*?\]\]>\s*<\/boltAction>/g;
  let lastCompleteActionEnd = 0;
  let match: RegExpExecArray | null;
  let activeFilePath: string | null = null;

  while ((match = actionRegex.exec(xml))) {
    const attrs = parseBoltActionAttributes(match[1] ?? '');
    lastCompleteActionEnd = actionRegex.lastIndex;

    if (attrs.type === 'file' && attrs.filePath && !seenPaths.has(attrs.filePath)) {
      seenPaths.add(attrs.filePath);
      completedFilePaths.push(attrs.filePath);
    }
  }

  const tail = xml.slice(lastCompleteActionEnd);

  const activeMatch = /<boltAction\b([^>]*)>/.exec(tail);

  if (activeMatch) {
    const attrs = parseBoltActionAttributes(activeMatch[1] ?? '');

    if (attrs.type === 'file' && attrs.filePath) {
      activeFilePath = attrs.filePath;
    }
  }

  return { completedFilePaths, activeFilePath };
}
