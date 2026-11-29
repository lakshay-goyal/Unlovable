export type ParsedBoltFile = {
  path: string;
  content: string;
  language: string;
};

export type ParsedBoltArtifact = {
  artifactId: string | null;
  title: string | null;
  files: ParsedBoltFile[];
  shellCommands: string[];
  ignoredActionTypes: string[];
  isComplete: boolean;
  incompleteFilePath: string | null;
};

export type IncrementalBoltParserHandlers = {
  onArtifactMetadata?(metadata: { artifactId: string | null; title: string | null }): Promise<void>;
  onFileCompleted?(file: ParsedBoltFile): Promise<void>;
};

export type SearchReplaceBlock = { search: string; replace: string };

export type FileEdit =
  | { operation: 'patch'; path: string; blocks: SearchReplaceBlock[] }
  | { operation: 'create'; path: string; content: string }
  | { operation: 'rewrite'; path: string; content: string }
  | { operation: 'delete'; path: string };

export type ParsedEditsResponse = {
  baseRevisionId: string | null;
  summary: string | null;
  edits: FileEdit[];
  isComplete: boolean;
  problems: string[];
};

export type SnapshotXmlInput = {
  projectId: string;
  revisionId: string;
  parentRevisionId: string | null;
  techStack: string;
  title: string;
  createdAt: string;
  files: { path: string; content: string; sha256: string }[];
};

export type ParsedRevisionSnapshot = {
  projectId: string;
  revisionId: string;
  parentRevisionId: string | null;
  techStack: string;
  title: string;
  files: { path: string; content: string }[];
};

export type TurnTranscriptXmlInput = {
  turnId: string;
  threadId: string;
  kind: string;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  userMessage: string;
  contextFilePaths: string[];
  model: string | null;
  promptVersion: string | null;
  rawModelOutput: string;
  summary: string | null;
  editOutcomes: {
    path: string;
    status: 'applied' | 'failed';
    detail: string;
  }[];
};
