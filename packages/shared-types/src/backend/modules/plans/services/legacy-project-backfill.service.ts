import type { ParsedBoltArtifact } from '../../../../generated-artifact-xml/artifact-xml-types';
import type { RevisionStore } from '../../../../project-revisions/revision-types';
import type { CodeGenerationDetailRow } from '../repositories/code-generations.repository';
import type { GenerationStartRepository } from '../repositories/generation-start.repository';

export type PlanForBackfill = {
  id: string;
  prompt: string;
  techStack: string;
  generatedPlan: unknown;
};

export interface LegacyProjectBackfillServiceContract {
  ensureProjectForCompletedCodeGeneration(input: {
    userId: string;
    record: CodeGenerationDetailRow;
    plan: PlanForBackfill;
  }): Promise<{ projectId: string; headRevisionId: string }>;
}

export type LegacyProjectBackfillDependencies = {
  generationStartRepository: GenerationStartRepository;
  revisionStore: Pick<RevisionStore, 'commitRevision'>;
  parseBoltArtifactXml(xml: string): ParsedBoltArtifact;
  isS3ArtifactStorageConfigured(): boolean;
  downloadArtifactXml(key: string): Promise<string>;
  createId(): string;
};

export class LegacyArtifactUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LegacyArtifactUnavailableError';
  }
}
