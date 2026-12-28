import {
  REPAIR_ERROR_TEXT_MAX_CHARACTERS,
  HISTORY_MESSAGE_MAX_CHARACTERS,
} from '@repo/utils/constants/services/code-generation-worker';

/**
 * Every prompt the edit and repair workers send to the model (spec 07). Stable content comes first
 * (system prompt, repository map, files) and the variable request last, so provider prompt caching
 * can reuse the prefix across a long edit session. Used by both processors and the apply pipeline.
 */

/**
 * Every prompt the edit and repair workers send to the model (spec 07). Stable content comes first
 * (system prompt, repository map, files) and the variable request last, so provider prompt caching
 * can reuse the prefix across a long edit session. Used by both processors and the apply pipeline.
 */
/**
 * Every prompt the edit and repair workers send to the model (spec 07). Stable content comes first
 * (system prompt, repository map, files) and the variable request last, so provider prompt caching
 * can reuse the prefix across a long edit session. Used by both processors and the apply pipeline.
 */
/**
 * Every prompt the edit and repair workers send to the model (spec 07). Stable content comes first
 * (system prompt, repository map, files) and the variable request last, so provider prompt caching
 * can reuse the prefix across a long edit session. Used by both processors and the apply pipeline.
 */
import type { TurnRecord } from '../turns/turn-repository';
import type { EditContext } from '@repo/shared-types/code-generation-worker/features/edits/context/edit-context-builder';
import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

export const EDIT_PROMPT_VERSION = 'edit@2';
export const REPAIR_PROMPT_VERSION = 'repair@2';
export const SELF_CORRECT_PROMPT_VERSION = 'edit-self-correct@1';
export const FILE_REWRITE_PROMPT_VERSION = 'edit-file-rewrite@1';
export const EDIT_CONTINUATION_BOUNDARY_TAG = '</edit>';
export { REPAIR_ERROR_TEXT_MAX_CHARACTERS } from '@repo/utils/constants/services/code-generation-worker';

const NO_EARLIER_CHANGES_TEXT = 'No earlier changes.';
const UNKNOWN_CAUSING_CHANGE_TEXT = 'Unknown.';

const EDIT_RULES_TEXT = `Return ONLY one XML document, with no prose and no markdown fences, in this shape:
<edits base="BASE_REVISION_ID">
  <summary><![CDATA[One or two sentences describing what you changed, for the user.]]></summary>
  <edit path="relative/path.tsx" op="patch"><![CDATA[
<<<<<<< SEARCH
exact lines copied from the current file
=======
the lines that replace them
>>>>>>> REPLACE
]]></edit>
</edits>

Rules for edits:
- op="patch" changes an existing file. Each SEARCH section must be copied exactly from the file shown to you, including indentation and spacing. Keep each SEARCH short (usually 1 to 8 lines) but unique in the file. One <edit> may hold several SEARCH/REPLACE blocks; they are applied from top to bottom.
- op="create" adds a new file. Put the complete file content in the CDATA, with no SEARCH/REPLACE markers.
- op="rewrite" replaces a whole existing file. Use it only when most of the file changes.
- op="delete" removes a file. Leave the CDATA empty.
- Only patch files whose full content is shown under "Files you can edit". Other files are listed in the repository map; if you must change one of them, use op="rewrite" with its complete new content.
- If any file content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.
- Change only what the request needs. Do not rename things, reformat code or remove features the user did not ask about.
- Style with Tailwind CSS classes and the theme's design tokens (for example bg-primary, text-foreground) instead of raw hex colours.
- Keep the project's build setup (framework, Tailwind CSS version, config files) as it is unless the reported error comes from it. Never mix Tailwind CSS 3 and 4 syntax.
- Declare every package you start importing in package.json, and import types with "import type".
- Keep the app frontend-only: no databases, no ORMs, no external persistence. Use in-memory state or static data.`;

export const EDIT_SYSTEM_PROMPT = `You are the editing engine of an app builder. You change an existing React or Next.js app by returning small, exact edits.

${EDIT_RULES_TEXT}`;

export const REPAIR_SYSTEM_PROMPT = `You are the repair engine of an app builder. The app below failed to start or threw an error in its preview. Fix only the reported error with the smallest possible change. Do not add features.

${EDIT_RULES_TEXT}`;

const SELF_CORRECT_INSTRUCTIONS =
  'Your previous edit for FILE_PATH could not be applied because REASON. Below is the exact current content of that file and your previous edit. Return an <edits> document with exactly one <edit> for FILE_PATH. Copy every SEARCH section character for character from the current content.';

const FILE_REWRITE_INSTRUCTIONS =
  'Your edits for FILE_PATH could not be applied. Return an <edits> document with exactly one <edit path="FILE_PATH" op="rewrite"> whose CDATA holds the complete new content of the file, with the intended change applied.';

function shortenForHistory(text: string): string {
  if (text.length <= HISTORY_MESSAGE_MAX_CHARACTERS) return text;
  return `${text.slice(0, HISTORY_MESSAGE_MAX_CHARACTERS)}…`;
}

function renderFileForPrompt(path: string, content: string): string {
  return `--- file: ${path} ---\n${content}\n--- end of file: ${path} ---`;
}

/** Shows a failed edit the way the model wrote it, so it can see what went wrong. */
function renderFailedEdit(edit: FileEdit): string {
  if (edit.operation === 'delete') return `op="delete" for ${edit.path}`;
  if (edit.operation !== 'patch')
    return `op="${edit.operation}" for ${edit.path}:\n${edit.content}`;
  const blocks = edit.blocks.map(
    (block) => `<<<<<<< SEARCH\n${block.search}\n=======\n${block.replace}\n>>>>>>> REPLACE`
  );
  return `op="patch" for ${edit.path}:\n${blocks.join('\n')}`;
}

/** The stable sections shared by edit and repair messages: base revision, map, files, extras. */
function buildContextSections(baseRevisionId: string, context: EditContext): string[] {
  const sections = [
    `## Base revision\n${baseRevisionId}`,
    `## Repository map (every file; only the files below are shown in full)\n${context.repositoryMapText}`,
    `## Files you can edit\n${context.editableFiles
      .map((file) => renderFileForPrompt(file.path, file.content))
      .join('\n\n')}`,
  ];
  if (context.extraSnippets.length > 0) {
    const snippets = context.extraSnippets.map(
      (snippet) => `### ${snippet.title} (from ${snippet.sourceName})\n${snippet.text}`
    );
    sections.push(`## Extra context\n${snippets.join('\n\n')}`);
  }
  return sections;
}

/** One line per turn (already oldest first); long messages are shortened, as history is a summary. */
export function buildThreadHistoryText(turns: TurnRecord[]): string {
  const lines: string[] = [];
  turns.forEach((turn, index) => {
    const result = turn.assistantSummary ?? turn.errorMessage ?? 'no summary';
    lines.push(
      `#${index + 1} [${turn.kind}, ${turn.status}] User: ${shortenForHistory(turn.userMessage)} | Result: ${shortenForHistory(result)}`
    );
  });
  return lines.join('\n');
}

export function buildEditUserMessage(input: {
  baseRevisionId: string;
  context: EditContext;
  historyText: string;
  userMessage: string;
}): string {
  const historyText = input.historyText.trim() === '' ? NO_EARLIER_CHANGES_TEXT : input.historyText;
  return [
    ...buildContextSections(input.baseRevisionId, input.context),
    `## Recent conversation\n${historyText}`,
    `## Request\n${input.userMessage}`,
  ].join('\n\n');
}

export function buildRepairUserMessage(input: {
  baseRevisionId: string;
  context: EditContext;
  previousChangeMessage: string | null;
  errorText: string;
}): string {
  return [
    ...buildContextSections(input.baseRevisionId, input.context),
    `## The change that caused the error\n${input.previousChangeMessage ?? UNKNOWN_CAUSING_CHANGE_TEXT}`,
    `## Error output\n${input.errorText.slice(-REPAIR_ERROR_TEXT_MAX_CHARACTERS)}`,
  ].join('\n\n');
}

export function buildSelfCorrectUserMessage(input: {
  baseRevisionId: string;
  filePath: string;
  currentContent: string;
  failedEdit: FileEdit;
  failureReason: string;
}): string {
  const instructions = SELF_CORRECT_INSTRUCTIONS.replaceAll('FILE_PATH', input.filePath).replace(
    'REASON',
    input.failureReason
  );
  return [
    `## Base revision\n${input.baseRevisionId}`,
    `## Current content\n${renderFileForPrompt(input.filePath, input.currentContent)}`,
    `## Your previous edit\n${renderFailedEdit(input.failedEdit)}`,
    `## Instructions\n${instructions}`,
  ].join('\n\n');
}

export function buildFileRewriteUserMessage(input: {
  baseRevisionId: string;
  filePath: string;
  currentContent: string | null;
  failedEdit: FileEdit;
  userMessage: string;
}): string {
  const currentContentText =
    input.currentContent === null
      ? `The file ${input.filePath} does not exist yet; create it.`
      : renderFileForPrompt(input.filePath, input.currentContent);
  return [
    `## Base revision\n${input.baseRevisionId}`,
    `## Current content\n${currentContentText}`,
    `## Your previous edit\n${renderFailedEdit(input.failedEdit)}`,
    `## Request\n${input.userMessage}`,
    `## Instructions\n${FILE_REWRITE_INSTRUCTIONS.replaceAll('FILE_PATH', input.filePath)}`,
  ].join('\n\n');
}
