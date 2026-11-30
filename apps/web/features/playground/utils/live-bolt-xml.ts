import { getLanguageFromPath } from '../components/folder-explorer';

import { createDebugEventId } from './debug-events';

import type { GeneratedCodeAction, GeneratedCodeFile } from '@repo/shared-types';
import type {
  CodegenDebugEvent,
  ParsedXmlState,
} from '@repo/shared-types/web/features/playground/components/code-playground';
function parseAttributes(value: string) {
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

function normalizeActionType(value?: string): GeneratedCodeAction['type'] {
  if (
    value === 'chatbot-header' ||
    value === 'chatbot-footer' ||
    value === 'shell' ||
    value === 'file'
  ) {
    return value;
  }

  return 'shell';
}

export function parseLiveBoltXml(xml: string): ParsedXmlState {
  const actions: GeneratedCodeAction[] = [];
  const files = new Map<string, GeneratedCodeFile>();
  const errors: CodegenDebugEvent[] = [];

  const actionRegex = /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
  let actionIndex = 0;
  let lastCompleteActionEnd = 0;
  let match: RegExpExecArray | null;
  let activeFilePath: string | null = null;

  try {
    while ((match = actionRegex.exec(xml))) {
      const attrs = parseAttributes(match[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const content = match[2] ?? '';
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);
      actionIndex += 1;
      lastCompleteActionEnd = actionRegex.lastIndex;

      if (type === 'file' && attrs.filePath) {
        files.set(attrs.filePath, {
          path: attrs.filePath,
          content,
          language: getLanguageFromPath(attrs.filePath),
        });
      }
    }

    const tail = xml.slice(lastCompleteActionEnd);

    const activeMatch = /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*)$/.exec(tail);

    if (activeMatch) {
      const attrs = parseAttributes(activeMatch[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const content = activeMatch[2] ?? '';
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);

      if (type === 'file' && attrs.filePath) {
        activeFilePath = attrs.filePath;
        files.set(attrs.filePath, {
          path: attrs.filePath,
          content,
          language: getLanguageFromPath(attrs.filePath),
        });
      }
    }
  } catch (error) {
    errors.push({
      id: createDebugEventId('parse-error'),
      level: 'error',
      stage: 'frontend.xml.parse',
      message: error instanceof Error ? error.message : 'Unable to parse XML chunk.',
      createdAt: new Date().toISOString(),
    });
  }

  return {
    actions,
    files: Array.from(files.values()),
    activeFilePath,
    errors,
  };
}
