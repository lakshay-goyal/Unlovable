import { buildModeLabels, techStackLabels } from '@repo/config';
import type { BuildMode, CodeGenerationSandboxStatus, PlanMode, TechStack } from '@repo/types';

export type PipelineStatus = 'queued' | 'assigned' | 'running' | 'completed' | 'failed';

export function formatPlanDate(value: Date | string, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function getTechStackLabel(value: string) {
  return value in techStackLabels ? techStackLabels[value as TechStack] : value;
}

export function getBuildModeLabel(value: string) {
  return value in buildModeLabels ? buildModeLabels[value as BuildMode] : value;
}

export function getPlanStatusLabel(status?: string | null) {
  switch (status) {
    case 'queued':
      return 'Plan queued';
    case 'assigned':
    case 'running':
      return 'Planning';
    case 'completed':
      return 'Plan ready';
    case 'failed':
      return 'Plan failed';
    default:
      return 'Preparing';
  }
}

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
    default:
      return 'Saved';
  }
}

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
    default:
      return 'Saved';
  }
}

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
    default:
      return fallback;
  }
}

export function isActiveStatus(status?: string | null) {
  return status === 'queued' || status === 'assigned' || status === 'running';
}

export function isTerminalStatus(status?: string | null) {
  return status === 'completed' || status === 'failed';
}

export function isPreviewTerminal(status?: CodeGenerationSandboxStatus | null) {
  return (
    status === 'ready' || status === 'failed' || status === 'unsupported' || status === 'stopped'
  );
}

export function isSandboxWorking(status?: CodeGenerationSandboxStatus | null) {
  return (
    status === 'creating' ||
    status === 'syncing' ||
    status === 'installing' ||
    status === 'building' ||
    status === 'starting'
  );
}

export function isPlanMode(value: string): value is PlanMode {
  return value === 'plan' || value === 'build';
}

export function stageToTitle(stage: string) {
  return stage
    .split('.')
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(' ');
}

export type CodegenFileProgress = {
  completedFilePaths: string[];
  activeFilePath: string | null;
};

function parseBoltActionAttributes(value: string) {
  const attrs: Record<string, string> = {};
  // eslint-disable-next-line prefer-named-capture-group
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

export function parseCodegenFileProgress(xml: string): CodegenFileProgress {
  const completedFilePaths: string[] = [];
  const seenPaths = new Set<string>();
  // eslint-disable-next-line prefer-named-capture-group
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
  // eslint-disable-next-line prefer-named-capture-group
  const activeMatch = /<boltAction\b([^>]*)>/.exec(tail);

  if (activeMatch) {
    const attrs = parseBoltActionAttributes(activeMatch[1] ?? '');

    if (attrs.type === 'file' && attrs.filePath) {
      activeFilePath = attrs.filePath;
    }
  }

  return { completedFilePaths, activeFilePath };
}

export function getStageDescription(stage: string, level: 'debug' | 'info' | 'warn' | 'error') {
  if (level === 'error') {
    return 'The backend reported a build-stage error.';
  }

  if (stage.includes('sandbox')) {
    return 'Preparing the generated app preview environment.';
  }

  if (stage.includes('xml') || stage.includes('artifact')) {
    return 'Processing generated project output without showing source code.';
  }

  return 'Advancing the backend execution pipeline.';
}
