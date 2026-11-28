import type { CodeGenerationResponse } from '../../../../index';

export interface FetchCodeGenerationResult {
  response: Response;
  codeGeneration: CodeGenerationResponse['data']['codeGeneration'] | null;
  sandboxControl: CodeGenerationResponse['data']['sandboxControl'] | null;
}
