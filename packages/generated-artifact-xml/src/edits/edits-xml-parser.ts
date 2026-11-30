// Reads the `<edits>` reply the model writes when it changes an existing
// project (spec 07 writes the prompt, spec 04 applies the edits).
//
// Parsing is forgiving because it reads model output: prose around the reply
// is ignored, and a broken edit is skipped with one sentence per problem
// instead of failing the whole reply.
//
// SEARCH/REPLACE blocks inside a patch are read with a tiny state machine:
//
//   'outside' --<<<<<<< SEARCH--> 'in_search' --=======--> 'in_replace'
//       ^                                                       |
//       +-------------------->>>>>>> REPLACE-------------------+

// Reads the `<edits>` reply the model writes when it changes an existing
// project (spec 07 writes the prompt, spec 04 applies the edits).
//
// Parsing is forgiving because it reads model output: prose around the reply
// is ignored, and a broken edit is skipped with one sentence per problem
// instead of failing the whole reply.
//
// SEARCH/REPLACE blocks inside a patch are read with a tiny state machine:
//
//   'outside' --<<<<<<< SEARCH--> 'in_search' --=======--> 'in_replace'
//       ^                                                       |
//       +-------------------->>>>>>> REPLACE-------------------+
// Reads the `<edits>` reply the model writes when it changes an existing
// project (spec 07 writes the prompt, spec 04 applies the edits).
//
// Parsing is forgiving because it reads model output: prose around the reply
// is ignored, and a broken edit is skipped with one sentence per problem
// instead of failing the whole reply.
//
// SEARCH/REPLACE blocks inside a patch are read with a tiny state machine:
//
//   'outside' --<<<<<<< SEARCH--> 'in_search' --=======--> 'in_replace'
//       ^                                                       |
//       +-------------------->>>>>>> REPLACE-------------------+
// Reads the `<edits>` reply the model writes when it changes an existing
// project (spec 07 writes the prompt, spec 04 applies the edits).
//
// Parsing is forgiving because it reads model output: prose around the reply
// is ignored, and a broken edit is skipped with one sentence per problem
// instead of failing the whole reply.
//
// SEARCH/REPLACE blocks inside a patch are read with a tiny state machine:
//
//   'outside' --<<<<<<< SEARCH--> 'in_search' --=======--> 'in_replace'
//       ^                                                       |
//       +-------------------->>>>>>> REPLACE-------------------+
import {
  normalizeGeneratedFileContent,
  normalizeGeneratedFilePath,
} from '../shared/generated-file-normalization';
import {
  findElementStartIndex,
  findLastOpeningTagBefore,
  findOpeningTagEndIndex,
  readCdataContentUntilClosingTag,
  readXmlAttributes,
} from '../shared/xml-scanner';

import type {
  FileEdit,
  ParsedEditsResponse,
  SearchReplaceBlock,
} from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type {
  BlockReaderState,
  RawEdit,
} from '@repo/shared-types/generated-artifact-xml/edits/edits-xml-parser';

const SEARCH_MARKER_LINE = '<<<<<<< SEARCH';
const DIVIDER_MARKER_LINE = '=======';
const REPLACE_MARKER_LINE = '>>>>>>> REPLACE';

const EDITS_END = '</edits>';

/** Splits patch content into SEARCH/REPLACE blocks, listing every problem found. */
function readSearchReplaceBlocks(
  content: string,
  path: string
): { blocks: SearchReplaceBlock[]; problems: string[] } {
  const blocks: SearchReplaceBlock[] = [];
  const problems: string[] = [];
  let state: BlockReaderState = 'outside';
  let searchLines: string[] = [];
  let replaceLines: string[] = [];

  for (const line of content.split('\n')) {
    const marker = line.trimEnd();
    switch (state) {
      case 'outside':
        // Text between blocks (blank lines, model chatter) is ignored.
        if (marker === SEARCH_MARKER_LINE) {
          state = 'in_search';
          searchLines = [];
        }
        break;
      case 'in_search':
        if (marker === DIVIDER_MARKER_LINE) {
          state = 'in_replace';
          replaceLines = [];
        } else if (marker === REPLACE_MARKER_LINE || marker === SEARCH_MARKER_LINE) {
          problems.push(`A SEARCH/REPLACE block for ${path} is missing its ======= line.`);
          state = 'outside';
        } else {
          searchLines.push(line);
        }
        break;
      case 'in_replace':
        if (marker === REPLACE_MARKER_LINE) {
          blocks.push({ search: searchLines.join('\n'), replace: replaceLines.join('\n') });
          state = 'outside';
        } else {
          replaceLines.push(line);
        }
        break;
    }
  }

  if (state !== 'outside') {
    problems.push(`A SEARCH/REPLACE block for ${path} is not closed.`);
  }
  for (const block of blocks) {
    if (block.search.trim() === '') {
      problems.push(`A SEARCH block for ${path} is empty; use op="create" for new files.`);
    }
  }
  if (problems.length === 0 && blocks.length === 0) {
    problems.push(`The patch for ${path} has no SEARCH/REPLACE blocks.`);
  }
  return { blocks, problems };
}

// Turns one raw edit into a FileEdit, or returns the problems that make it unusable.
function convertRawEdit(rawEdit: RawEdit): { edit: FileEdit | null; problems: string[] } {
  if (rawEdit.path === null) {
    return {
      edit: null,
      problems: [`An edit with op="${rawEdit.operation}" has no path, so it was skipped.`],
    };
  }
  const path = rawEdit.path;
  switch (rawEdit.operation) {
    case 'create':
    case 'rewrite':
      // Only delete may be empty; an empty create/rewrite would blank the file.
      if (rawEdit.content.trim() === '') {
        return {
          edit: null,
          problems: [
            `Edit for ${path} has op="${rawEdit.operation}" but no content, so it was skipped.`,
          ],
        };
      }
      return {
        edit: {
          operation: rawEdit.operation,
          path,
          content: normalizeGeneratedFileContent(rawEdit.content),
        },
        problems: [],
      };
    case 'delete':
      return { edit: { operation: 'delete', path }, problems: [] };
    case 'patch': {
      const { blocks, problems } = readSearchReplaceBlocks(rawEdit.content, path);
      if (problems.length > 0) {
        return { edit: null, problems };
      }
      return { edit: { operation: 'patch', path, blocks }, problems: [] };
    }
    default:
      return {
        edit: null,
        problems: [`Edit for ${path} has an unknown op "${rawEdit.operation}".`],
      };
  }
}

// Reads the `<edit …>` element at `editStartIndex`; null when its content never closed.
function readRawEdit(
  xml: string,
  editStartIndex: number
): { rawEdit: RawEdit; endIndex: number } | { rawEdit: null; path: string } {
  const tagEndIndex = findOpeningTagEndIndex(xml, editStartIndex);
  const attributeText = xml.slice(editStartIndex + '<edit'.length, Math.max(tagEndIndex, 0));
  const attributes = readXmlAttributes(attributeText);
  const path = attributes.path ? normalizeGeneratedFilePath(attributes.path) : null;
  const operation = attributes.op ?? '';
  if (tagEndIndex === -1) {
    return { rawEdit: null, path: path ?? '(no path)' };
  }

  // A self-closing `<edit … />` has no content (allowed for delete only; see convertRawEdit).
  if (attributeText.trimEnd().endsWith('/')) {
    return { rawEdit: { path, operation, content: '' }, endIndex: tagEndIndex + 1 };
  }
  const result = readCdataContentUntilClosingTag({
    text: xml,
    startIndex: tagEndIndex + 1,
    closingTagName: 'edit',
  });
  if (result.status === 'not_closed_yet') {
    return { rawEdit: null, path: path ?? '(no path)' };
  }
  return { rawEdit: { path, operation, content: result.content }, endIndex: result.endIndex };
}

// Reads `<summary>` only when it comes before the first `<edit`. `endIndex` is
// where the edits start: after the summary, so `<edit` text inside it is not an edit.
function readSummary(
  xml: string,
  searchFromIndex: number
): { summary: string | null; endIndex: number } {
  const noSummary = { summary: null, endIndex: searchFromIndex };
  const summaryStartIndex = findElementStartIndex(xml, 'summary', searchFromIndex);
  const firstEditStartIndex = findElementStartIndex(xml, 'edit', searchFromIndex);
  if (summaryStartIndex === -1) {
    return noSummary;
  }
  if (firstEditStartIndex !== -1 && firstEditStartIndex < summaryStartIndex) {
    return noSummary;
  }
  const tagEndIndex = findOpeningTagEndIndex(xml, summaryStartIndex);
  if (tagEndIndex === -1) {
    return noSummary;
  }
  const result = readCdataContentUntilClosingTag({
    text: xml,
    startIndex: tagEndIndex + 1,
    closingTagName: 'summary',
  });
  return result.status === 'closed'
    ? { summary: result.content, endIndex: result.endIndex }
    : noSummary;
}

// Finds the real `<edits …>` opening tag. Prose may name the tag first ("I will
// return an <edits> element."), so take the last `<edits` opening tag before
// the element's content (the first `<summary`, `<edit` or `</edits>`).
function findEditsOpeningTag(reply: string): { startIndex: number; tagEndIndex: number } | null {
  const firstStartIndex = findElementStartIndex(reply, 'edits', 0);
  if (firstStartIndex === -1) {
    return null;
  }
  const firstTagEndIndex = findOpeningTagEndIndex(reply, firstStartIndex);
  if (firstTagEndIndex === -1) {
    return null;
  }
  const contentStartCandidates = [
    findElementStartIndex(reply, 'summary', firstTagEndIndex + 1),
    findElementStartIndex(reply, 'edit', firstTagEndIndex + 1),
    reply.indexOf(EDITS_END, firstTagEndIndex + 1),
  ].filter((index) => index !== -1);
  const contentStartIndex =
    contentStartCandidates.length > 0 ? Math.min(...contentStartCandidates) : reply.length;
  return (
    findLastOpeningTagBefore(reply, 'edits', firstStartIndex, contentStartIndex) ?? {
      startIndex: firstStartIndex,
      tagEndIndex: firstTagEndIndex,
    }
  );
}

/** Parses a model's `<edits>` reply into file edits plus a list of problems. */
export function parseEditsXml(xml: string): ParsedEditsResponse {
  // Step 1: normalize line endings and find the <edits> element.
  const reply = xml.replaceAll('\r\n', '\n');
  const editsOpeningTag = findEditsOpeningTag(reply);
  if (editsOpeningTag === null) {
    return {
      baseRevisionId: null,
      summary: null,
      edits: [],
      isComplete: false,
      problems: ['The reply did not contain an <edits> element.'],
    };
  }

  // Step 2: the base revision and the optional summary.
  const editsAttributes = readXmlAttributes(
    reply.slice(editsOpeningTag.startIndex + '<edits'.length, editsOpeningTag.tagEndIndex)
  );
  const { summary, endIndex: summaryEndIndex } = readSummary(
    reply,
    editsOpeningTag.tagEndIndex + 1
  );

  // Step 3: every <edit> after the summary, until </edits> or the end of the reply.
  const edits: FileEdit[] = [];
  const problems: string[] = [];
  let scanPosition = summaryEndIndex;
  let isComplete = false;
  while (true) {
    const editStartIndex = findElementStartIndex(reply, 'edit', scanPosition);
    const editsEndIndex = reply.indexOf(EDITS_END, scanPosition);
    if (editsEndIndex !== -1 && (editStartIndex === -1 || editsEndIndex < editStartIndex)) {
      isComplete = true;
      break;
    }
    if (editStartIndex === -1) {
      break;
    }
    const readResult = readRawEdit(reply, editStartIndex);
    if (readResult.rawEdit === null) {
      problems.push(`The reply stopped in the middle of the edit for ${readResult.path}.`);
      break;
    }

    // Step 4: turn it into a FileEdit, or record why it was skipped.
    const converted = convertRawEdit(readResult.rawEdit);
    problems.push(...converted.problems);
    if (converted.edit !== null) {
      edits.push(converted.edit);
    }
    scanPosition = readResult.endIndex;
  }

  return {
    baseRevisionId: editsAttributes.base ?? null,
    summary,
    edits,
    isComplete,
    problems,
  };
}
