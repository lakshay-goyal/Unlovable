import type { CodeGeneration } from './code-generation.js';
import type { CodeGenerationSandboxControl } from './sandbox.js';
import type { ApiResponse, StreamMetadata } from '../common/api.js';

export type CodeGenerationResponse = ApiResponse<{
  codeGeneration: CodeGeneration | null;
  sandboxControl?: CodeGenerationSandboxControl | null;
  jobId?: string;
  stream?: StreamMetadata;
}>;
