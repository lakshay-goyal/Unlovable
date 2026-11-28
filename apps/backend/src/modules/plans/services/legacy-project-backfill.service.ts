import { randomUUID } from 'node:crypto';

import { parseBoltArtifactXml } from '@repo/artifact-xml';
import { logPlanProcess } from '@repo/config/plans';
import { downloadArtifactXml, isS3ArtifactStorageConfigured } from '@repo/config/storage';
import { createRevisionStoreFromEnvironment } from '@repo/revisions';
import type { TechStack } from '@repo/types';

import type { CodeGenerationDetailRow } from '../repositories/code-generations.repository';
import {
  generationStartRepository,
  type GenerationStartRepository,
} from '../repositories/generation-start.repository';
import type { ParsedBoltArtifact } from '@repo/types/artifact-xml/artifact-xml-types';
import type { RevisionFile, RevisionStore } from '@repo/types/revisions/revision-types';
import type { PlanForBackfill } from '@repo/types/backend/modules/plans/services/legacy-project-backfill.service';

/** The legacy code of a generation could not be loaded, parsed or committed; restore answers 409. */
export class LegacyArtifactUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LegacyArtifactUnavailableError';
  }
}

type LegacyProjectBackfillDependencies = {
  generationStartRepository: GenerationStartRepository;
  revisionStore: Pick<RevisionStore, 'commitRevision'>;
  parseBoltArtifactXml(xml: string): ParsedBoltArtifact;
  isS3ArtifactStorageConfigured(): boolean;
  downloadArtifactXml(key: string): Promise<string>;
  createId(): string;
};

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRevisionFile(value: unknown): value is RevisionFile {
  return (
    Boolean(value) &&
    typeof (value as { path?: unknown }).path === 'string' &&
    typeof (value as { content?: unknown }).content === 'string'
  );
}

/** The project title: the plan's title when it has one, else the start of the prompt. */
function projectNameFor(plan: PlanForBackfill): string {
  const title = (plan.generatedPlan as { title?: unknown } | null)?.title;
  if (typeof title === 'string' && title.length > 0) {
    return title;
  }
  return plan.prompt.slice(0, 80) || 'Build request';
}

/**
 * Lazy backfill: turns a generation made before projects existed into a project whose revision 1
 * holds the generated files, so restore can ensure a preview for it like any other project.
 */
export class LegacyProjectBackfillService {
  constructor(private readonly dependencies: LegacyProjectBackfillDependencies) {}

  async ensureProjectForCompletedCodeGeneration(input: {
    userId: string;
    record: CodeGenerationDetailRow;
    plan: PlanForBackfill;
  }): Promise<{ projectId: string; headRevisionId: string }> {
    const { userId, record, plan } = input;
    const repository = this.dependencies.generationStartRepository;
    logPlanProcess('info', 'backend.backfill.started', { userId, codeGenerationId: record.id });

    // Step 1: the legacy files (S3, else stored XML, else the files jsonb).
    const files = await this.loadLegacyArtifactFiles(record);

    // Step 2: project, thread and a running create turn, committed together with the claim on the row.
    const projectName = projectNameFor(plan);
    const claim = await repository.createBackfillProjectAndClaimCodeGeneration({
      userId,
      codeGenerationId: record.id,
      planId: plan.id,
      projectName,
      techStack: plan.techStack,
      prompt: plan.prompt,
      turnId: this.dependencies.createId(),
      jobId: this.dependencies.createId(),
    });

    if (claim.status === 'already_linked') {
      // Another restore won the claim; reuse its project once its revision 1 is committed.
      logPlanProcess('info', 'backend.backfill.already_linked', {
        userId,
        codeGenerationId: record.id,
        projectId: claim.projectId,
      });
      const winner = await repository.findProjectHead(claim.projectId);
      if (!winner?.headRevisionId) {
        throw new LegacyArtifactUnavailableError('The backfilled project has no revision yet.');
      }
      return { projectId: winner.id, headRevisionId: winner.headRevisionId };
    }

    logPlanProcess('info', 'backend.backfill.claimed', {
      userId,
      codeGenerationId: record.id,
      projectId: claim.projectId,
      turnId: claim.turnId,
    });

    // Steps 3 and 4: commit revision 1 and complete the turn; any failure fails the turn.
    try {
      const committed = await this.dependencies.revisionStore.commitRevision({
        projectId: claim.projectId,
        turnId: claim.turnId,
        parentRevisionId: null,
        source: 'create',
        techStack: plan.techStack as TechStack,
        title: projectName,
        files,
      });
      await repository.completeBackfillTurn({
        turnId: claim.turnId,
        resultRevisionId: committed.revisionId,
      });
      logPlanProcess('info', 'backend.backfill.committed', {
        userId,
        projectId: claim.projectId,
        turnId: claim.turnId,
        revisionId: committed.revisionId,
      });
      return { projectId: claim.projectId, headRevisionId: committed.revisionId };
    } catch (error) {
      const message = errorMessageOf(error);
      logPlanProcess('error', 'backend.backfill.failed', {
        userId,
        projectId: claim.projectId,
        turnId: claim.turnId,
        error: message,
      });
      await repository.failBackfillTurn({ turnId: claim.turnId, message });
      throw new LegacyArtifactUnavailableError(message);
    }
  }

  /** S3 when configured and readable, else the stored XML, else the files jsonb; never empty. */
  private async loadLegacyArtifactFiles(record: CodeGenerationDetailRow): Promise<RevisionFile[]> {
    if (record.artifactS3Key && this.dependencies.isS3ArtifactStorageConfigured()) {
      const s3Key = record.artifactS3Key;
      const files = await this.readFilesOrNothing(record.id, async () =>
        this.dependencies.downloadArtifactXml(s3Key)
      );
      if (files.length > 0) return files;
    }

    if (record.artifactXml) {
      const xml = record.artifactXml;
      const files = await this.readFilesOrNothing(record.id, async () => xml);
      if (files.length > 0) return files;
    }

    if (Array.isArray(record.files)) {
      const files = record.files
        .filter(isRevisionFile)
        .map((file) => ({ path: file.path, content: file.content }));
      if (files.length > 0) return files;
    }

    logPlanProcess('error', 'backend.backfill.failed', {
      codeGenerationId: record.id,
      error: 'no readable legacy code',
    });
    throw new LegacyArtifactUnavailableError('The generation has no readable stored code.');
  }

  /** The files of one XML source; a source that cannot be read or parsed gives none (logged). */
  private async readFilesOrNothing(
    codeGenerationId: string,
    readXml: () => Promise<string>
  ): Promise<RevisionFile[]> {
    try {
      const parsed = this.dependencies.parseBoltArtifactXml(await readXml());
      return parsed.files.map((file) => ({ path: file.path, content: file.content }));
    } catch (error) {
      logPlanProcess('warn', 'backend.backfill.failed', {
        codeGenerationId,
        error: errorMessageOf(error),
      });
      return [];
    }
  }
}

export const legacyProjectBackfillService = new LegacyProjectBackfillService({
  generationStartRepository,
  revisionStore: createRevisionStoreFromEnvironment(),
  parseBoltArtifactXml,
  isS3ArtifactStorageConfigured,
  downloadArtifactXml,
  createId: randomUUID,
});
