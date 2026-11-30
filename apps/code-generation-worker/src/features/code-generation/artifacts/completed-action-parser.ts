import { getLanguageFromPath } from './file-language';
import { parseAttributes, normalizeActionType } from './xml-attributes';

import type { GeneratedCodeAction, GeneratedCodeFile } from '@repo/shared-types';

class CompletedActionParser {
  parse(xml: string) {
    const actions: GeneratedCodeAction[] = [];
    const actionRegex = /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
    let actionIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = actionRegex.exec(xml))) {
      const attrs = parseAttributes(match[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content: match[2] ?? '',
      };
      actions.push(action);
      actionIndex += 1;
    }

    const files = actions
      .filter((action) => action.type === 'file' && action.filePath)
      .map(
        (action): GeneratedCodeFile => ({
          path: action.filePath ?? '',
          content: action.content.trim(),
          language: getLanguageFromPath(action.filePath ?? ''),
        })
      );

    return { actions, files };
  }
}

const completedActionParser = new CompletedActionParser();

export function parseCompletedActions(xml: string) {
  return completedActionParser.parse(xml);
}
