import type {
  BuilderChatFileOperation,
  EditReplyProgress,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';

const CDATA_OPEN = '<![CDATA[';
const CDATA_CLOSE = ']]>';
const EDIT_CLOSE = '</edit>';
const SUMMARY_OPEN = '<summary>';
const SUMMARY_CLOSE = '</summary>';
const EDIT_OPEN_PATTERN = /^<edit\s([^>]*)>/;

const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

function decodeXmlEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] ?? entity);
}

function readAttribute(attributes: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attributes);
  return match?.[1] ? decodeXmlEntities(match[1]) : null;
}

function toFileOperation(op: string | null): BuilderChatFileOperation {
  if (op === 'create') return 'create';
  if (op === 'delete') return 'delete';
  return 'update';
}

/** The summary text, complete or still streaming; null before `<summary>` arrives. */
function readSummary(reply: string): string | null {
  const start = reply.indexOf(SUMMARY_OPEN);
  if (start === -1) return null;

  let body = reply.slice(start + SUMMARY_OPEN.length);
  const summaryEnd = body.indexOf(SUMMARY_CLOSE);
  if (summaryEnd !== -1) body = body.slice(0, summaryEnd);

  const trimmed = body.trimStart();
  if (trimmed.startsWith(CDATA_OPEN)) {
    const inside = trimmed.slice(CDATA_OPEN.length);
    const cdataEnd = inside.indexOf(CDATA_CLOSE);
    const text = (cdataEnd === -1 ? inside : inside.slice(0, cdataEnd)).trim();
    return text || null;
  }

  // A partial `<![CDATA[` prefix is not text yet.
  if (CDATA_OPEN.startsWith(trimmed)) return null;
  const text = decodeXmlEntities(trimmed).trim();
  return text || null;
}

/**
 * Reads a partial or complete `<edits>` reply (see `EDIT_RULES_TEXT` in the edit worker) and
 * returns the summary plus every `<edit>` opened so far, in order. CDATA bodies are skipped, so
 * code that happens to contain `<edit` or `</edit>` is never mistaken for a tag.
 */
export function readEditReplyProgress(reply: string): EditReplyProgress {
  const edits: EditReplyProgress['edits'] = [];
  let index = 0;

  while (index < reply.length) {
    const nextTag = reply.indexOf('<', index);
    if (nextTag === -1) break;
    const rest = reply.slice(nextTag);

    if (rest.startsWith(CDATA_OPEN)) {
      const cdataEnd = reply.indexOf(CDATA_CLOSE, nextTag + CDATA_OPEN.length);
      if (cdataEnd === -1) break;
      index = cdataEnd + CDATA_CLOSE.length;
      continue;
    }

    if (rest.startsWith(EDIT_CLOSE)) {
      const openEdit = edits.at(-1);
      if (openEdit) openEdit.closed = true;
      index = nextTag + EDIT_CLOSE.length;
      continue;
    }

    const editOpen = EDIT_OPEN_PATTERN.exec(rest);
    if (editOpen) {
      const attributes = editOpen[1] ?? '';
      const path = readAttribute(attributes, 'path');
      if (path) {
        edits.push({
          path,
          operation: toFileOperation(readAttribute(attributes, 'op')),
          closed: attributes.trimEnd().endsWith('/'),
        });
      }
      index = nextTag + editOpen[0].length;
      continue;
    }

    index = nextTag + 1;
  }

  return { summary: readSummary(reply), edits };
}
