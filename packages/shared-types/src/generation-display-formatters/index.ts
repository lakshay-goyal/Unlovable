export type PipelineStatus = 'queued' | 'assigned' | 'running' | 'completed' | 'failed';

export type CodegenFileProgress = {
  completedFilePaths: string[];
  activeFilePath: string | null;
};
