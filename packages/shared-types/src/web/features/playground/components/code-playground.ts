import type { GeneratedCodeAction, GeneratedCodeFile } from '../../../../index';

export interface CodegenDebugEvent {
  id: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  stage: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface ParsedXmlState {
  actions: GeneratedCodeAction[];
  files: GeneratedCodeFile[];
  activeFilePath: string | null;
  errors: CodegenDebugEvent[];
}
