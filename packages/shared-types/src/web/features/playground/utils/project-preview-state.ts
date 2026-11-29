import type { CodeGenerationSandboxStatus } from '../../../../index';

// A change to the preview pane state. `previewUrl` is only present when the
// source carries a url; otherwise the pane keeps the url it already has.
export interface ProjectPreviewPatch {
  status: CodeGenerationSandboxStatus;
  previewUrl?: string;
  errorMessage: string | null;
}
