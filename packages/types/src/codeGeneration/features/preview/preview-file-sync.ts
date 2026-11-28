export type PreviewFileChanges = {
  filesToWrite: { path: string; content: string }[];
  pathsToDelete: string[];
};
