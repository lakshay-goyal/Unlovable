// Reads Bolt XML (`<boltArtifact>` with `<boltAction>` children) while the
// model is still streaming it.
//
// The code generation worker pushes each streamed chunk into
// `IncrementalBoltArtifactParser`; the parser announces the artifact metadata
// once and every file as soon as its action closes. It keeps a `scanPosition`
// so text that was already handled is never scanned again, and for the action
// that is still open it keeps where the CDATA search stopped, so a large file
// streamed in tiny chunks is still read once (R8). The one-shot
// `parseBoltArtifactXml` uses this same class, so both always agree.

// Reads Bolt XML (`<boltArtifact>` with `<boltAction>` children) while the
// model is still streaming it.
//
// The code generation worker pushes each streamed chunk into
// `IncrementalBoltArtifactParser`; the parser announces the artifact metadata
// once and every file as soon as its action closes. It keeps a `scanPosition`
// so text that was already handled is never scanned again, and for the action
// that is still open it keeps where the CDATA search stopped, so a large file
// streamed in tiny chunks is still read once (R8). The one-shot
// `parseBoltArtifactXml` uses this same class, so both always agree.
// Reads Bolt XML (`<boltArtifact>` with `<boltAction>` children) while the
// model is still streaming it.
//
// The code generation worker pushes each streamed chunk into
// `IncrementalBoltArtifactParser`; the parser announces the artifact metadata
// once and every file as soon as its action closes. It keeps a `scanPosition`
// so text that was already handled is never scanned again, and for the action
// that is still open it keeps where the CDATA search stopped, so a large file
// streamed in tiny chunks is still read once (R8). The one-shot
// `parseBoltArtifactXml` uses this same class, so both always agree.
// Reads Bolt XML (`<boltArtifact>` with `<boltAction>` children) while the
// model is still streaming it.
//
// The code generation worker pushes each streamed chunk into
// `IncrementalBoltArtifactParser`; the parser announces the artifact metadata
// once and every file as soon as its action closes. It keeps a `scanPosition`
// so text that was already handled is never scanned again, and for the action
// that is still open it keeps where the CDATA search stopped, so a large file
// streamed in tiny chunks is still read once (R8). The one-shot
// `parseBoltArtifactXml` uses this same class, so both always agree.
import { getLanguageFromFilePath } from '../shared/file-language';
import {
  normalizeGeneratedFileContent,
  normalizeGeneratedFilePath,
} from '../shared/generated-file-normalization';
import {
  dropDecidedText,
  findLastOpeningTagBefore,
  findOpeningTagEndIndex,
  readCdataContentWithResumeState,
  readXmlAttributes,
} from '../shared/xml-scanner';

import type {
  IncrementalBoltParserHandlers,
  ParsedBoltArtifact,
  ParsedBoltFile,
} from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type {
  OpenAction,
  ScanStepResult,
} from '@repo/shared-types/generated-artifact-xml/bolt/incremental-bolt-parser';

const ARTIFACT_START = '<boltArtifact';
const ARTIFACT_END = '</boltArtifact>';
const ACTION_START = '<boltAction';

export class IncrementalBoltArtifactParser {
  private bufferedText = '';
  private scanPosition = 0;
  private hasPublishedMetadata = false;
  private artifactId: string | null = null;
  private title: string | null = null;
  private readonly filesByPath = new Map<string, ParsedBoltFile>();
  private fileOrder: string[] = [];
  private readonly shellCommands: string[] = [];
  private readonly ignoredActionTypes: string[] = [];
  private sawArtifactEnd = false;
  private openFilePath: string | null = null;
  private openAction: OpenAction | null = null;

  constructor(private readonly handlers: IncrementalBoltParserHandlers) {}

  /** Adds streamed text and announces every artifact header and file that is now complete. */
  async pushChunk(text: string): Promise<void> {
    if (!this.appendTextAndCheckIfScanCanProgress(text)) {
      return;
    }
    while (true) {
      const step = this.scanNextStep();
      if (step.kind === 'stopped') {
        this.dropFinishedText();
        return;
      }
      if (step.kind === 'metadata') {
        await this.handlers.onArtifactMetadata?.({
          artifactId: step.artifactId,
          title: step.title,
        });
      }
      if (step.kind === 'file') {
        await this.handlers.onFileCompleted?.(step.file);
      }
    }
  }

  /**
   * Synchronous version of `pushChunk` that never calls the handlers. Used by
   * `parseBoltArtifactXml` so one-shot parsing stays synchronous while still
   * going through the same scanning steps.
   */
  pushTextWithoutCallingHandlers(text: string): void {
    if (!this.appendTextAndCheckIfScanCanProgress(text)) {
      return;
    }
    while (this.scanNextStep().kind !== 'stopped') {
      // Each step already updated the parser state; nothing else to do.
    }
    this.dropFinishedText();
  }

  /** Returns everything read so far. Files whose action never closed are left out. */
  finish(): ParsedBoltArtifact {
    const files: ParsedBoltFile[] = [];
    for (const path of this.fileOrder) {
      files.push(this.filesByPath.get(path)!);
    }
    return {
      artifactId: this.artifactId,
      title: this.title,
      files,
      shellCommands: [...this.shellCommands],
      ignoredActionTypes: [...this.ignoredActionTypes],
      isComplete: this.sawArtifactEnd,
      incompleteFilePath: this.openFilePath,
    };
  }

  // Text before `scanPosition` is finished and never read again, so it is
  // dropped. Otherwise every `+=` followed by a search would copy the whole
  // reply again, which is O(n²) for a long reply streamed in tiny chunks.
  private dropFinishedText(): void {
    if (this.sawArtifactEnd) {
      this.bufferedText = '';
      this.scanPosition = 0;
      return;
    }
    if (this.hasPublishedMetadata && this.openAction === null && this.scanPosition > 0) {
      this.bufferedText = this.bufferedText.slice(this.scanPosition);
      this.scanPosition = 0;
    }
  }

  // Text after `</boltArtifact>` is never scanned. Every other chunk
  // is scanned; that stays linear because each step resumes where the last
  // one stopped (`scanPosition`, and the open action's resume state).
  private appendTextAndCheckIfScanCanProgress(text: string): boolean {
    if (this.sawArtifactEnd) {
      return false;
    }
    this.bufferedText += text;
    return true;
  }

  // Handles the next piece of the document: the artifact header, one action or the artifact end.
  private scanNextStep(): ScanStepResult {
    if (this.sawArtifactEnd) {
      return { kind: 'stopped' };
    }
    if (!this.hasPublishedMetadata) {
      return this.readArtifactMetadata();
    }
    if (this.openAction !== null) {
      return this.continueOpenAction(this.openAction);
    }

    // Step 1: find whichever comes first, the next action or the artifact end.
    const actionStartIndex = this.bufferedText.indexOf(ACTION_START, this.scanPosition);
    const artifactEndIndex = this.bufferedText.indexOf(ARTIFACT_END, this.scanPosition);
    if (
      artifactEndIndex !== -1 &&
      (actionStartIndex === -1 || artifactEndIndex < actionStartIndex)
    ) {
      this.sawArtifactEnd = true;
      this.openFilePath = null;
      this.scanPosition = artifactEndIndex + ARTIFACT_END.length;
      return { kind: 'stopped' };
    }
    if (actionStartIndex === -1) {
      return { kind: 'stopped' };
    }
    return this.readAction(actionStartIndex);
  }

  // Reads `<boltArtifact id="…" title="…">` once, ignoring any prose before it.
  // Prose may name the tag too ("I will write a <boltArtifact> for you."), so
  // we wait for the first `<boltAction` (or `</boltArtifact>`) and take the
  // last `<boltArtifact` opening tag before it.
  private readArtifactMetadata(): ScanStepResult {
    const artifactStartIndex = this.bufferedText.indexOf(ARTIFACT_START, this.scanPosition);
    if (artifactStartIndex === -1) {
      return { kind: 'stopped' };
    }
    const firstTagEndIndex = findOpeningTagEndIndex(this.bufferedText, artifactStartIndex);
    if (firstTagEndIndex === -1) {
      return { kind: 'stopped' };
    }
    const contentStartIndex = this.findArtifactContentStartIndex(firstTagEndIndex + 1);
    if (contentStartIndex === -1) {
      return { kind: 'stopped' };
    }
    const artifactTag = findLastOpeningTagBefore(
      this.bufferedText,
      ARTIFACT_START.slice(1),
      artifactStartIndex,
      contentStartIndex
    ) ?? { startIndex: artifactStartIndex, tagEndIndex: firstTagEndIndex };
    const attributes = readXmlAttributes(
      this.bufferedText.slice(
        artifactTag.startIndex + ARTIFACT_START.length,
        artifactTag.tagEndIndex
      )
    );
    this.artifactId = attributes.id ?? null;
    this.title = attributes.title ?? null;
    this.hasPublishedMetadata = true;
    this.scanPosition = artifactTag.tagEndIndex + 1;
    return { kind: 'metadata', artifactId: this.artifactId, title: this.title };
  }

  // Index of the first `<boltAction` or `</boltArtifact>` at or after `searchFromIndex`, or -1.
  private findArtifactContentStartIndex(searchFromIndex: number): number {
    const actionStartIndex = this.bufferedText.indexOf(ACTION_START, searchFromIndex);
    const artifactEndIndex = this.bufferedText.indexOf(ARTIFACT_END, searchFromIndex);
    if (actionStartIndex === -1 || artifactEndIndex === -1) {
      return Math.max(actionStartIndex, artifactEndIndex);
    }
    return Math.min(actionStartIndex, artifactEndIndex);
  }

  // Reads the opening tag of the `<boltAction …>` at `actionStartIndex`, then its content.
  private readAction(actionStartIndex: number): ScanStepResult {
    // Step 1: wait until the whole opening tag has arrived.
    const tagEndIndex = findOpeningTagEndIndex(this.bufferedText, actionStartIndex);
    if (tagEndIndex === -1) {
      return { kind: 'stopped' };
    }
    const attributeText = this.bufferedText.slice(
      actionStartIndex + ACTION_START.length,
      tagEndIndex
    );
    const attributes = readXmlAttributes(attributeText);
    const actionType = attributes.type;
    const filePath = attributes.filePath ? normalizeGeneratedFilePath(attributes.filePath) : null;

    // Step 2: a self-closing `<boltAction … />` has no content.
    if (attributeText.trimEnd().endsWith('/')) {
      this.scanPosition = tagEndIndex + 1;
      this.openFilePath = null;
      return this.recordClosedAction({ actionType, filePath, content: '' });
    }

    // Step 3: otherwise the action is open until its content closes.
    this.openFilePath = actionType === 'file' ? filePath : null;
    return this.continueOpenAction({
      actionType,
      filePath,
      contentStartIndex: tagEndIndex + 1,
      resumeState: null,
    });
  }

  // Reads more of the open action's content, resuming where the last chunk's
  // search stopped, and keeps only the text that is not decided yet in the
  // buffer. Moves `scanPosition` past the action once it closes.
  private continueOpenAction(openAction: OpenAction): ScanStepResult {
    const result = readCdataContentWithResumeState({
      text: this.bufferedText,
      startIndex: openAction.contentStartIndex,
      closingTagName: 'boltAction',
      resumeFrom: openAction.resumeState,
    });
    if (result.status === 'not_closed_yet') {
      if (result.resumeState === null) {
        // Nothing decided yet (only whitespace so far): read it again next time.
        this.openAction = openAction;
        return { kind: 'stopped' };
      }
      const { keptText, resumeState } = dropDecidedText(this.bufferedText, result.resumeState);
      this.bufferedText = keptText;
      this.scanPosition = 0;
      this.openAction = { ...openAction, contentStartIndex: 0, resumeState };
      return { kind: 'stopped' };
    }
    this.openAction = null;
    this.openFilePath = null;
    this.scanPosition = result.endIndex;
    return this.recordClosedAction({
      actionType: openAction.actionType,
      filePath: openAction.filePath,
      content: result.content,
    });
  }

  private recordClosedAction(action: {
    actionType: string | undefined;
    filePath: string | null;
    content: string;
  }): ScanStepResult {
    if (action.actionType === 'file' && action.filePath) {
      const file: ParsedBoltFile = {
        path: action.filePath,
        content: normalizeGeneratedFileContent(action.content),
        language: getLanguageFromFilePath(action.filePath),
      };
      // The last write of a path wins and takes the position of that last write.
      this.filesByPath.set(file.path, file);
      this.fileOrder = this.fileOrder.filter((path) => path !== file.path);
      this.fileOrder.push(file.path);
      return { kind: 'file', file };
    }
    if (action.actionType === 'file') {
      this.ignoredActionTypes.push('file (missing filePath)');
    } else if (action.actionType === 'shell') {
      this.shellCommands.push(action.content.trim());
    } else {
      this.ignoredActionTypes.push(action.actionType ?? '(missing type)');
    }
    return { kind: 'other_action' };
  }
}
