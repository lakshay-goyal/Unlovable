import type { CodeGenerationStreamEvent } from '../../../../index';
import type { ResumableSseStreamOptions } from '../../../shared/sse/resumable-sse-stream';
import type { CodeGenerationsRepository } from '../repositories/code-generations.repository';

export type CodegenEventsSseDependencies = {
  codeGenerationsRepository: CodeGenerationsRepository;
  streamResumableEventsToResponse(
    options: ResumableSseStreamOptions<CodeGenerationStreamEvent>
  ): Promise<void>;
};
