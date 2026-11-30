// Shared scanning helpers for every XML-like format in this package.
//
// Model output is not well-formed XML: code inside CDATA can contain `]]>`
// (for example `matrix[a[i]]>0`) and there is prose around the document. So we
// do not use an XML library or one big regex. Instead we walk the text with
// `indexOf` and decide with a readable `if` whether a `]]>` really ends the
// CDATA. Used by the Bolt parser, the snapshot parser, the edits parser and
// the tests of the serializers.

// Shared scanning helpers for every XML-like format in this package.
//
// Model output is not well-formed XML: code inside CDATA can contain `]]>`
// (for example `matrix[a[i]]>0`) and there is prose around the document. So we
// do not use an XML library or one big regex. Instead we walk the text with
// `indexOf` and decide with a readable `if` whether a `]]>` really ends the
// CDATA. Used by the Bolt parser, the snapshot parser, the edits parser and
// the tests of the serializers.
// Shared scanning helpers for every XML-like format in this package.
//
// Model output is not well-formed XML: code inside CDATA can contain `]]>`
// (for example `matrix[a[i]]>0`) and there is prose around the document. So we
// do not use an XML library or one big regex. Instead we walk the text with
// `indexOf` and decide with a readable `if` whether a `]]>` really ends the
// CDATA. Used by the Bolt parser, the snapshot parser, the edits parser and
// the tests of the serializers.
// Shared scanning helpers for every XML-like format in this package.
//
// Model output is not well-formed XML: code inside CDATA can contain `]]>`
// (for example `matrix[a[i]]>0`) and there is prose around the document. So we
// do not use an XML library or one big regex. Instead we walk the text with
// `indexOf` and decide with a readable `if` whether a `]]>` really ends the
// CDATA. Used by the Bolt parser, the snapshot parser, the edits parser and
// the tests of the serializers.
import type {
  CdataReadResult,
  CdataResumeState,
  ResumableCdataReadResult,
} from '@repo/shared-types/generated-artifact-xml/shared/xml-scanner';

const CDATA_START = '<![CDATA[';
const CDATA_END = ']]>'; // null: nothing decided yet, start again

// Returns the index of the first character at or after `startIndex` that is not whitespace.
function skipWhitespace(text: string, startIndex: number): number {
  let index = startIndex;
  while (index < text.length && /\s/.test(text[index]!)) {
    index += 1;
  }
  return index;
}

// True when the text from `index` to the end is shorter than `expectedText`
// but could still grow into it. Only looks at `expectedText.length` characters.
function couldStillBecome(text: string, index: number, expectedText: string): boolean {
  const remainingText = text.slice(index, index + expectedText.length);
  return remainingText.length < expectedText.length && expectedText.startsWith(remainingText);
}

// Reads an element body that has no CDATA: everything up to the closing tag, entity-decoded.
function readPlainTextUntilClosingTag(
  text: string,
  state: CdataResumeState,
  closingTag: string,
  isPlainTextDecided: boolean
): ResumableCdataReadResult {
  const closingTagIndex = text.indexOf(closingTag, state.searchFromIndex);
  if (closingTagIndex === -1) {
    // Only the last characters could still start the closing tag. While the
    // body might still turn into CDATA, nothing is decided yet.
    return {
      status: 'not_closed_yet',
      resumeState: isPlainTextDecided
        ? {
            ...state,
            searchFromIndex: Math.max(state.searchFromIndex, text.length - closingTag.length + 1),
          }
        : null,
    };
  }
  return {
    status: 'closed',
    content: decodeXmlEntities(state.content + text.slice(state.pieceStartIndex, closingTagIndex)),
    endIndex: closingTagIndex + closingTag.length,
  };
}

/**
 * Reads the content of one element, starting right after its opening tag.
 * A `]]>` ends the CDATA only when the next non-whitespace text is the closing
 * tag or a new `<![CDATA[` (the escaped form). Any other `]]>` is content.
 */
export function readCdataContentUntilClosingTag(input: {
  text: string;
  startIndex: number;
  closingTagName: string;
}): CdataReadResult {
  const result = readCdataContentWithResumeState(input);
  return result.status === 'closed' ? result : { status: 'not_closed_yet' };
}

/**
 * Streaming form of `readCdataContentUntilClosingTag`. When the element is not
 * closed yet it returns where it stopped; pass that back as `resumeFrom` with
 * the same text plus the newly streamed text, and the read continues there
 * instead of starting again at the element, so each character is read once
 * (spec 02 R8, Q6). `dropDecidedText` lets the caller then forget the text the
 * state no longer needs.
 */
export function readCdataContentWithResumeState(input: {
  text: string;
  startIndex: number;
  closingTagName: string;
  resumeFrom?: CdataResumeState | null;
}): ResumableCdataReadResult {
  const { text, startIndex, resumeFrom } = input;
  const closingTag = `</${input.closingTagName}>`;

  if (resumeFrom?.mode === 'plain') {
    return readPlainTextUntilClosingTag(text, resumeFrom, closingTag, true);
  }

  let content = '';
  let pieceStartIndex: number;
  let searchFromIndex: number;
  if (resumeFrom?.mode === 'cdata') {
    ({ content, pieceStartIndex, searchFromIndex } = resumeFrom);
  } else {
    // Step 1: no CDATA here means a plain text body.
    const cdataStartIndex = skipWhitespace(text, startIndex);
    if (!text.startsWith(CDATA_START, cdataStartIndex)) {
      const isPlainTextDecided =
        cdataStartIndex < text.length && !couldStillBecome(text, cdataStartIndex, CDATA_START);
      return readPlainTextUntilClosingTag(
        text,
        { mode: 'plain', content: '', pieceStartIndex: startIndex, searchFromIndex: startIndex },
        closingTag,
        isPlainTextDecided
      );
    }
    pieceStartIndex = cdataStartIndex + CDATA_START.length;
    searchFromIndex = pieceStartIndex;
  }

  while (true) {
    // Step 2: find the next candidate end of the CDATA.
    const cdataEndIndex = text.indexOf(CDATA_END, searchFromIndex);
    if (cdataEndIndex === -1) {
      // Only the last two characters could still start a `]]>`.
      return {
        status: 'not_closed_yet',
        resumeState: {
          mode: 'cdata',
          content,
          pieceStartIndex,
          searchFromIndex: Math.max(searchFromIndex, text.length - CDATA_END.length + 1),
        },
      };
    }

    // Step 3: look at what follows it to decide what this `]]>` means.
    const nextTextIndex = skipWhitespace(text, cdataEndIndex + CDATA_END.length);
    if (text.startsWith(CDATA_START, nextTextIndex)) {
      // Escaped `]]>`: the next CDATA section continues the same content.
      content += text.slice(pieceStartIndex, cdataEndIndex);
      pieceStartIndex = nextTextIndex + CDATA_START.length;
      searchFromIndex = pieceStartIndex;
      continue;
    }
    if (text.startsWith(closingTag, nextTextIndex)) {
      content += text.slice(pieceStartIndex, cdataEndIndex);
      return { status: 'closed', content, endIndex: nextTextIndex + closingTag.length };
    }
    if (
      couldStillBecome(text, nextTextIndex, closingTag) ||
      couldStillBecome(text, nextTextIndex, CDATA_START)
    ) {
      // The stream is not finished; more text decides what this `]]>` means,
      // so the next read starts again at this `]]>`.
      return {
        status: 'not_closed_yet',
        resumeState: { mode: 'cdata', content, pieceStartIndex, searchFromIndex: cdataEndIndex },
      };
    }
    // Anything else: the `]]>` is part of the code. Keep it and look further.
    searchFromIndex = cdataEndIndex + CDATA_END.length;
  }
}

/**
 * Moves the content the state has already decided into the state and returns
 * only the text from `searchFromIndex` on, with the state rebased onto it. A
 * streaming caller keeps `keptText` (plus new chunks) instead of the whole
 * element, so its buffer never grows with the size of one large file.
 */
export function dropDecidedText(
  text: string,
  state: CdataResumeState
): { keptText: string; resumeState: CdataResumeState } {
  return {
    keptText: text.slice(state.searchFromIndex),
    resumeState: {
      mode: state.mode,
      content: state.content + text.slice(state.pieceStartIndex, state.searchFromIndex),
      pieceStartIndex: 0,
      searchFromIndex: 0,
    },
  };
}

/**
 * Finds the `>` that ends an opening tag, ignoring any `>` inside a quoted
 * attribute value (`title="React > 18"`). Returns -1 when the tag is not
 * finished yet.
 */
export function findOpeningTagEndIndex(text: string, tagStartIndex: number): number {
  let isInsideQuotes = false;
  for (let index = tagStartIndex; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      isInsideQuotes = !isInsideQuotes;
    } else if (character === '>' && !isInsideQuotes) {
      return index;
    }
  }
  return -1;
}

/** Finds `<tagName` followed by whitespace, `>` or `/`, so `<file` never matches `<files`. */
export function findElementStartIndex(
  xml: string,
  tagName: string,
  searchFromIndex: number
): number {
  let candidateIndex = xml.indexOf(`<${tagName}`, searchFromIndex);
  while (candidateIndex !== -1) {
    const characterAfterName = xml[candidateIndex + tagName.length + 1] ?? '';
    if (/[\s>/]/.test(characterAfterName)) {
      return candidateIndex;
    }
    candidateIndex = xml.indexOf(`<${tagName}`, candidateIndex + 1);
  }
  return -1;
}

/**
 * Model replies often mention a tag in prose before the real element
 * ("I will return an <edits> element."). Returns the last `<tagName …>` opening
 * tag at or after `searchFromIndex` whose `>` comes before `beforeIndex` (where
 * the element's content starts), or null when there is none.
 */
export function findLastOpeningTagBefore(
  xml: string,
  tagName: string,
  searchFromIndex: number,
  beforeIndex: number
): { startIndex: number; tagEndIndex: number } | null {
  let lastOpeningTag: { startIndex: number; tagEndIndex: number } | null = null;
  let candidateIndex = findElementStartIndex(xml, tagName, searchFromIndex);
  while (candidateIndex !== -1 && candidateIndex < beforeIndex) {
    const tagEndIndex = findOpeningTagEndIndex(xml, candidateIndex);
    if (tagEndIndex === -1 || tagEndIndex >= beforeIndex) {
      break;
    }
    lastOpeningTag = { startIndex: candidateIndex, tagEndIndex };
    candidateIndex = findElementStartIndex(xml, tagName, tagEndIndex + 1);
  }
  return lastOpeningTag;
}

/** Reads `name="value"` pairs (double quotes only) and decodes their entities. */
export function readXmlAttributes(attributeText: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const attributePattern = /([A-Za-z_][\w:.-]*)="([^"]*)"/g;
  for (const match of attributeText.matchAll(attributePattern)) {
    attributes[match[1]!] = decodeXmlEntities(match[2]!);
  }
  return attributes;
}

/** Decodes the five XML entities. `&amp;` goes last so `&amp;lt;` becomes `&lt;`. */
export function decodeXmlEntities(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/** Escapes text for a double-quoted attribute value. `&` goes first. */
export function escapeXmlAttributeValue(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
