import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '../index';

export interface WorkerEventPublisher {
  publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
  publishLegacyCodegenEventSafely(event: CodeGenerationStreamEvent): Promise<void>;
}
