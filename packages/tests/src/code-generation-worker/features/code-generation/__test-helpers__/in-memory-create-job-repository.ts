/**
 * Create-job repository backed by a Map, with the same conditional status rules as
 * `PostgresCreateJobRepository` (spec 06 § Contracts): a status change only moves a row that is
 * still `queued`, `assigned` or `running`.
 */

/**
 * Create-job repository backed by a Map, with the same conditional status rules as
 * `PostgresCreateJobRepository` (spec 06 § Contracts): a status change only moves a row that is
 * still `queued`, `assigned` or `running`.
 */
/**
 * Create-job repository backed by a Map, with the same conditional status rules as
 * `PostgresCreateJobRepository` (spec 06 § Contracts): a status change only moves a row that is
 * still `queued`, `assigned` or `running`.
 */
/**
 * Create-job repository backed by a Map, with the same conditional status rules as
 * `PostgresCreateJobRepository` (spec 06 § Contracts): a status change only moves a row that is
 * still `queued`, `assigned` or `running`.
 */
import type { CreateJobRepository } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-repository';

export type CodeGenerationTestRow = {
  id: string;
  status: string;
  workerId: string | null;
  errorMessage: string | null;
  sandboxStatus: string | null;
  sandboxErrorMessage: string | null;
  artifactXml: string | null;
  files: unknown;
  actions: unknown;
  startedAt: Date | null;
  completedAt: Date | null;
};

const statusesThatCanStartOrFinish = new Set(['queued', 'assigned', 'running']);

export class InMemoryCreateJobRepository implements CreateJobRepository {
  readonly rows = new Map<string, CodeGenerationTestRow>();

  addCodeGeneration(id: string, status = 'queued'): CodeGenerationTestRow {
    const row: CodeGenerationTestRow = {
      id,
      status,
      workerId: null,
      errorMessage: null,
      sandboxStatus: null,
      sandboxErrorMessage: null,
      artifactXml: null,
      files: null,
      actions: null,
      startedAt: null,
      completedAt: null,
    };
    this.rows.set(id, row);
    return row;
  }

  // queued | assigned | running → running
  async markCodeGenerationAsRunning(input: {
    codeGenerationId: string;
    workerName: string;
  }): Promise<boolean> {
    const row = this.rows.get(input.codeGenerationId);
    if (!row || !statusesThatCanStartOrFinish.has(row.status)) return false;
    this.rows.set(row.id, {
      ...row,
      status: 'running',
      workerId: input.workerName,
      startedAt: new Date(),
    });
    return true;
  }

  // queued | assigned | running → completed
  async markCodeGenerationAsCompleted(codeGenerationId: string): Promise<boolean> {
    const row = this.rows.get(codeGenerationId);
    if (!row || !statusesThatCanStartOrFinish.has(row.status)) return false;
    this.rows.set(row.id, {
      ...row,
      status: 'completed',
      errorMessage: null,
      completedAt: new Date(),
    });
    return true;
  }

  // queued | assigned | running → failed
  async markCodeGenerationAsFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<boolean> {
    const row = this.rows.get(input.codeGenerationId);
    if (!row || !statusesThatCanStartOrFinish.has(row.status)) return false;
    this.rows.set(row.id, {
      ...row,
      status: 'failed',
      errorMessage: input.message,
      completedAt: new Date(),
    });
    return true;
  }

  // any status: only the sandbox columns change
  async markCodeGenerationSandboxAsUnsupported(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void> {
    const row = this.rows.get(input.codeGenerationId);
    if (!row) return;
    this.rows.set(row.id, {
      ...row,
      sandboxStatus: 'unsupported',
      sandboxErrorMessage: input.message,
    });
  }
}
