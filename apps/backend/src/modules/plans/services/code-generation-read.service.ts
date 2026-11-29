import {
  getLanguageFromFilePath,
  serializeFilesAsBoltArtifactXml,
} from '@repo/generated-artifact-xml';
import { createRevisionStoreFromEnvironment } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import {
  codeGenerationsRepository,
  type CodeGenerationDetailRow,
} from '../repositories/code-generations.repository';
import { generationStartRepository } from '../repositories/generation-start.repository';
import { planRepository } from '../repositories/plans.repository';

import { hydrateCodeGenerationArtifact } from './artifact-storage.service';
import { codeGenerationResponseService } from './code-generation-response.service';

import type {
  CodeGenerationReadDependencies,
  CodeGenerationReadServiceContract,
} from '@repo/shared-types/backend/modules/plans/services/code-generation-read.service';

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** GET /api/code-generations/:id: the code view shows what the preview runs (the project's HEAD). */
export class CodeGenerationReadService implements CodeGenerationReadServiceContract {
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

    logGenerationPipelineEvent('info', 'backend.codegen.read.legacy_hydrate', {
      codeGenerationId: record.id,
    });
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

      logGenerationPipelineEvent('info', 'backend.codegen.read.from_head', {
        codeGenerationId: record.id,
        projectId,
        revisionId: project.headRevisionId,
      });
      return { ...record, files, artifactXml };
    } catch (error) {
      logGenerationPipelineEvent('warn', 'backend.codegen.read.legacy_hydrate', {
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
