import { getLanguageFromFilePath, serializeFilesAsBoltArtifactXml } from '@repo/artifact-xml';
import { logPlanProcess } from '@repo/config/plans';
import { createRevisionStoreFromEnvironment } from '@repo/revisions';

import {
  codeGenerationsRepository,
  type CodeGenerationDetailRow,
  type CodeGenerationsRepository,
} from '../repositories/code-generations.repository';
import {
  generationStartRepository,
  type GenerationStartRepository,
} from '../repositories/generation-start.repository';
import { planRepository, type PlanRepository } from '../repositories/plans.repository';
import { hydrateCodeGenerationArtifact } from './artifact-storage.service';
import { codeGenerationResponseService } from './code-generation-response.service';
import type { RevisionStore } from '@repo/types/revisions/revision-types';

type CodeGenerationReadDependencies = {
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

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** GET /api/code-generations/:id: the code view shows what the preview runs (the project's HEAD). */
export class CodeGenerationReadService {
  constructor(private readonly dependencies: CodeGenerationReadDependencies) {}

  /** Today's enriched body (null codeGeneration for a missing or foreign id), plus projectId/turnId. */
  async getCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<unknown> {
    const record =
      await this.dependencies.codeGenerationsRepository.findCodeGenerationForUser(input);
    const [plan] = record
      ? await this.dependencies.planRepository.getPlanById(input.userId, record.planId)
      : [];
    const codeGeneration = record ? await this.loadCode(record) : null;

    return codeGenerationResponseService.enrichForResponse(codeGeneration, plan);
  }

  /** HEAD files for a completed, linked row; the legacy artifact otherwise or when HEAD cannot be read. */
  private async loadCode(record: CodeGenerationDetailRow): Promise<CodeGenerationDetailRow> {
    // Only completed rows take HEAD: a failed row in a reused project would show a later generation's code.
    if (record.status === 'completed' && record.projectId) {
      const fromHead = await this.loadFromProjectHead(record, record.projectId);
      if (fromHead) {
        return fromHead;
      }
    }

    logPlanProcess('info', 'backend.codegen.read.legacy_hydrate', { codeGenerationId: record.id });
    return this.dependencies.hydrateCodeGenerationArtifact(record);
  }

  private async loadFromProjectHead(
    record: CodeGenerationDetailRow,
    projectId: string
  ): Promise<CodeGenerationDetailRow | null> {
    try {
      const project = await this.dependencies.generationStartRepository.findProjectHead(projectId);
      if (!project?.headRevisionId) {
        return null;
      }

      const revisionFiles = await this.dependencies.revisionStore.loadRevisionFiles({
        projectId,
        revisionId: project.headRevisionId,
      });
      const files = revisionFiles.map((file) => ({
        path: file.path,
        content: file.content,
        language: this.dependencies.getLanguageFromFilePath(file.path),
      }));
      const artifactXml = this.dependencies.serializeFilesAsBoltArtifactXml({
        artifactId: record.id,
        title: project.name,
        files,
      });

      logPlanProcess('info', 'backend.codegen.read.from_head', {
        codeGenerationId: record.id,
        projectId,
        revisionId: project.headRevisionId,
      });
      return { ...record, files, artifactXml };
    } catch (error) {
      logPlanProcess('warn', 'backend.codegen.read.legacy_hydrate', {
        codeGenerationId: record.id,
        projectId,
        error: errorMessageOf(error),
      });
      return null;
    }
  }
}

export const codeGenerationReadService = new CodeGenerationReadService({
  codeGenerationsRepository,
  planRepository,
  generationStartRepository,
  revisionStore: createRevisionStoreFromEnvironment(),
  serializeFilesAsBoltArtifactXml,
  getLanguageFromFilePath,
  hydrateCodeGenerationArtifact,
});
