import type { GeneratedCodeAction } from '@repo/shared-types';

function decodeEntities(value: string) {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}

export function parseAttributes(value: string) {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ''] = decodeEntities(match[2] ?? '');
  }

  return attrs;
}

export function normalizeActionType(value?: string): GeneratedCodeAction['type'] {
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
