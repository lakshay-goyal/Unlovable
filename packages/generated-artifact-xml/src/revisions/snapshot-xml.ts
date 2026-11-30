import { SnapshotXmlFormatError } from '@repo/shared-types/generated-artifact-xml/revisions/snapshot-xml';

import { escapeTextForCdata } from '../shared/cdata';
import { getLanguageFromFilePath } from '../shared/file-language';
import {
  escapeXmlAttributeValue,
  findElementStartIndex,
  findOpeningTagEndIndex,
  readCdataContentUntilClosingTag,
  readXmlAttributes,
} from '../shared/xml-scanner';

import type {
  ParsedRevisionSnapshot,
  SnapshotXmlInput,
} from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

export { SnapshotXmlFormatError } from '@repo/shared-types/generated-artifact-xml/revisions/snapshot-xml';
// The `unlovable/snapshot@2` document: every file of one project revision in
// one XML file. Spec 03 gzips and stores it; the preview and edit workers read
// it back. Parsing is strict because we only ever read our own output.

export const SNAPSHOT_SCHEMA_NAME = 'unlovable/snapshot@2';

// Plain code-unit order, so the result never depends on the machine's locale.
function compareFilesByPath(first: { path: string }, second: { path: string }): number {
  if (first.path === second.path) {
    return 0;
  }
  return first.path < second.path ? -1 : 1;
}

/** Writes the snapshot document with files sorted by path. */
export function serializeRevisionSnapshotXml(input: SnapshotXmlInput): string {
  const sortedFiles = [...input.files].sort(compareFilesByPath);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<project id="${escapeXmlAttributeValue(input.projectId)}" revision="${escapeXmlAttributeValue(input.revisionId)}" parent="${escapeXmlAttributeValue(input.parentRevisionId ?? '')}" stack="${escapeXmlAttributeValue(input.techStack)}" schema="${SNAPSHOT_SCHEMA_NAME}" createdAt="${escapeXmlAttributeValue(input.createdAt)}">`,
    '  <meta>',
    `    <title><![CDATA[${escapeTextForCdata(input.title)}]]></title>`,
    '  </meta>',
    `  <files count="${sortedFiles.length}">`,
  ];
  for (const file of sortedFiles) {
    const language = getLanguageFromFilePath(file.path);
    const byteLength = Buffer.byteLength(file.content, 'utf8');
    lines.push(
      `    <file path="${escapeXmlAttributeValue(file.path)}" lang="${language}" sha256="${escapeXmlAttributeValue(file.sha256)}" bytes="${byteLength}"><![CDATA[${escapeTextForCdata(file.content)}]]></file>`
    );
  }
  lines.push('  </files>', '</project>');
  return `${lines.join('\n')}\n`;
}

// Reads the attributes of the element at `elementStartIndex` and where its opening tag ends.
function readOpeningTag(
  xml: string,
  tagName: string,
  elementStartIndex: number
): { attributes: Record<string, string>; contentStartIndex: number } {
  const tagEndIndex = findOpeningTagEndIndex(xml, elementStartIndex);
  if (tagEndIndex === -1) {
    throw new SnapshotXmlFormatError(`The <${tagName}> tag in the snapshot is not closed.`);
  }
  return {
    attributes: readXmlAttributes(xml.slice(elementStartIndex + tagName.length + 1, tagEndIndex)),
    contentStartIndex: tagEndIndex + 1,
  };
}

// Reads one element's text, throwing when it never closes.
function readElementContent(
  xml: string,
  tagName: string,
  contentStartIndex: number,
  description: string
): { content: string; endIndex: number } {
  const result = readCdataContentUntilClosingTag({
    text: xml,
    startIndex: contentStartIndex,
    closingTagName: tagName,
  });
  if (result.status === 'not_closed_yet') {
    throw new SnapshotXmlFormatError(`${description} in the snapshot is not closed.`);
  }
  return { content: result.content, endIndex: result.endIndex };
}

// Reads every `<file>` inside `<files>` starting at `searchFromIndex`.
function readSnapshotFiles(
  xml: string,
  searchFromIndex: number
): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = [];
  let scanPosition = searchFromIndex;
  while (true) {
    const fileStartIndex = findElementStartIndex(xml, 'file', scanPosition);
    const filesEndIndex = xml.indexOf('</files>', scanPosition);
    if (filesEndIndex === -1 && fileStartIndex === -1) {
      throw new SnapshotXmlFormatError('The <files> element in the snapshot is not closed.');
    }
    if (fileStartIndex === -1 || (filesEndIndex !== -1 && filesEndIndex < fileStartIndex)) {
      return files;
    }
    const { attributes, contentStartIndex } = readOpeningTag(xml, 'file', fileStartIndex);
    const path = attributes.path ?? '';
    const { content, endIndex } = readElementContent(
      xml,
      'file',
      contentStartIndex,
      `The file ${path}`
    );
    files.push({ path, content });
    scanPosition = endIndex;
  }
}

/** Reads a snapshot document back; throws SnapshotXmlFormatError when it is not valid. */
export function parseRevisionSnapshotXml(xml: string): ParsedRevisionSnapshot {
  // Step 1: the <project> element and its schema.
  const projectStartIndex = findElementStartIndex(xml, 'project', 0);
  if (projectStartIndex === -1) {
    throw new SnapshotXmlFormatError('The snapshot has no <project> element.');
  }
  const project = readOpeningTag(xml, 'project', projectStartIndex);
  const schemaName = project.attributes.schema ?? '';
  if (schemaName !== SNAPSHOT_SCHEMA_NAME) {
    throw new SnapshotXmlFormatError(
      `The snapshot uses schema "${schemaName}" but only "${SNAPSHOT_SCHEMA_NAME}" can be read.`
    );
  }

  // Step 2: the title.
  const titleStartIndex = findElementStartIndex(xml, 'title', project.contentStartIndex);
  if (titleStartIndex === -1) {
    throw new SnapshotXmlFormatError('The snapshot has no <title> element.');
  }
  const titleTag = readOpeningTag(xml, 'title', titleStartIndex);
  const title = readElementContent(xml, 'title', titleTag.contentStartIndex, 'The <title>');

  // Step 3: the <files count> element.
  const filesStartIndex = findElementStartIndex(xml, 'files', title.endIndex);
  if (filesStartIndex === -1) {
    throw new SnapshotXmlFormatError('The snapshot has no <files> element.');
  }
  const filesTag = readOpeningTag(xml, 'files', filesStartIndex);
  const declaredFileCount = Number(filesTag.attributes.count);

  // Step 4: every file.
  const files = readSnapshotFiles(xml, filesTag.contentStartIndex);

  // Step 5: the count must match.
  if (declaredFileCount !== files.length) {
    throw new SnapshotXmlFormatError(
      `The snapshot says it has ${filesTag.attributes.count ?? 'no count of'} files but contains ${files.length}.`
    );
  }

  return {
    projectId: project.attributes.id ?? '',
    revisionId: project.attributes.revision ?? '',
    parentRevisionId: project.attributes.parent ? project.attributes.parent : null,
    techStack: project.attributes.stack ?? '',
    title: title.content,
    files,
  };
}
