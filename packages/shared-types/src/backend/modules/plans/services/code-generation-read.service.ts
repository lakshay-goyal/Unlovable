import type { RevisionStore } from '../../../../project-revisions/revision-types';
import type {
  CodeGenerationDetailRow,
  CodeGenerationsRepository,
} from '../repositories/code-generations.repository';
import type { GenerationStartRepository } from '../repositories/generation-start.repository';
import type { PlanRepository } from '../repositories/plans.repository';

export interface CodeGenerationReadServiceContract {
  getCodeGenerationForUser(input: { userId: string; codeGenerationId: string }): Promise<unknown>;
}

export type CodeGenerationReadDependencies = {
  codeGenerationsRepository: CodeGenerationsRepository;
  planRepository: PlanRepository;
  generationStartRepository: GenerationStartRepository;
  revisionStore: Pick<RevisionStore, 'loadRevisionFiles'>;
  serializeFilesAsBoltArtifactXml(input: {
    artifactId: string;
    title: string;
    files: { path: string; content: string }[];
  }): string;
  getLanguageFromFilePath(filePath: string): string;
  hydrateCodeGenerationArtifact(record: CodeGenerationDetailRow): Promise<CodeGenerationDetailRow>;
};
