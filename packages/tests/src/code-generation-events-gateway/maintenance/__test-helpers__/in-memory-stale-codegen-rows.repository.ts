import type {
  FailedCodeGenerationRow,
  FailedPreviewSessionRow,
  StaleCodegenRowsRepository,
  StaleTurnRow,
} from '@repo/shared-types/code-generation-events-gateway/maintenance/stale-codegen-rows.repository';

export type InMemoryTurn = {
  id: string;
  projectId: string;
  codeGenerationId: string | null;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  startedAt: Date | null;
  createdAt: Date;
  failureReason: string | null;
  errorMessage: string | null;
};

export type InMemoryCodeGeneration = {
  id: string;
  jobId: string | null;
  planId: string;
  turnId: string | null;
  status: string;
  updatedAt: Date;
  errorMessage: string | null;
};

export type InMemoryPreviewSession = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: 'creating' | 'ready' | 'paused' | 'stopped' | 'failed';
  updatedAt: Date;
  errorMessage: string | null;
};

const ACTIVE_CODE_GENERATION_STATUSES = new Set(['queued', 'assigned', 'running']);

/**
 * Same conditional rules as the Postgres repository's UPDATE … WHERE … RETURNING:
 * a row moves only when its status and age still match at the moment of the update,
 * and only moved rows are returned.
 */
export class InMemoryStaleCodegenRowsRepository implements StaleCodegenRowsRepository {
  readonly turns = new Map<string, InMemoryTurn>();
  readonly codeGenerations = new Map<string, InMemoryCodeGeneration>();
  readonly previewSessions = new Map<string, InMemoryPreviewSession>();
  /** Runs right before the next failStaleTurns update: lets a test finish a turn "in the meantime". */
  private beforeNextTurnUpdate: (() => void) | null = null;
  private readonly nextErrors = new Map<keyof StaleCodegenRowsRepository, Error>();

  addTurn(turn: Partial<InMemoryTurn> & Pick<InMemoryTurn, 'id' | 'status'>): void {
    this.turns.set(turn.id, {
      projectId: 'project-1',
      codeGenerationId: null,
      startedAt: null,
      createdAt: new Date(0),
      failureReason: null,
      errorMessage: null,
      ...turn,
    });
  }

  addCodeGeneration(
    row: Partial<InMemoryCodeGeneration> & Pick<InMemoryCodeGeneration, 'id' | 'status'>
  ): void {
    this.codeGenerations.set(row.id, {
      jobId: `job-${row.id}`,
      planId: `plan-${row.id}`,
      turnId: null,
      updatedAt: new Date(0),
      errorMessage: null,
      ...row,
    });
  }

  addPreviewSession(
    row: Partial<InMemoryPreviewSession> & Pick<InMemoryPreviewSession, 'id' | 'status'>
  ): void {
    this.previewSessions.set(row.id, {
      projectId: 'project-1',
      revisionId: null,
      updatedAt: new Date(0),
      errorMessage: null,
      ...row,
    });
  }

  runBeforeNextTurnUpdate(callback: () => void): void {
    this.beforeNextTurnUpdate = callback;
  }

  /** The next call of `method` throws `error` (once), like a database outage for that statement. */
  failNextCallWith(method: keyof StaleCodegenRowsRepository, error: Error): void {
    this.nextErrors.set(method, error);
  }

  private throwIfFailing(method: keyof StaleCodegenRowsRepository): void {
    const error = this.nextErrors.get(method);
    if (error) {
      this.nextErrors.delete(method);
      throw error;
    }
  }

  async failStaleTurns(input: {
    startedBefore: Date;
    queuedBefore: Date;
    message: string;
  }): Promise<StaleTurnRow[]> {
    this.throwIfFailing('failStaleTurns');
    const hook = this.beforeNextTurnUpdate;
    this.beforeNextTurnUpdate = null;
    hook?.();
    const moved: StaleTurnRow[] = [];
    for (const turn of this.turns.values()) {
      const staleRunning =
        turn.status === 'running' &&
        turn.startedAt !== null &&
        turn.startedAt.getTime() < input.startedBefore.getTime();
      const staleQueued =
        turn.status === 'queued' && turn.createdAt.getTime() < input.queuedBefore.getTime();
      if (!staleRunning && !staleQueued) continue;
      turn.status = 'failed';
      turn.failureReason = 'stale_job';
      turn.errorMessage = input.message;
      moved.push({
        turnId: turn.id,
        projectId: turn.projectId,
        codeGenerationId: turn.codeGenerationId,
      });
    }
    return moved;
  }

  async failCodeGenerationIfActive(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<FailedCodeGenerationRow | null> {
    this.throwIfFailing('failCodeGenerationIfActive');
    const row = this.codeGenerations.get(input.codeGenerationId);
    if (!row || !ACTIVE_CODE_GENERATION_STATUSES.has(row.status)) return null;
    row.status = 'failed';
    row.errorMessage = input.message;
    return { codeGenerationId: row.id, jobId: row.jobId, planId: row.planId };
  }

  async failStaleLegacyCodeGenerations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedCodeGenerationRow[]> {
    this.throwIfFailing('failStaleLegacyCodeGenerations');
    const moved: FailedCodeGenerationRow[] = [];
    for (const row of this.codeGenerations.values()) {
      if (row.turnId !== null) continue;
      if (!ACTIVE_CODE_GENERATION_STATUSES.has(row.status)) continue;
      if (row.updatedAt.getTime() >= input.updatedBefore.getTime()) continue;
      row.status = 'failed';
      row.errorMessage = input.message;
      moved.push({ codeGenerationId: row.id, jobId: row.jobId, planId: row.planId });
    }
    return moved;
  }

  async failStalePreviewCreations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPreviewSessionRow[]> {
    this.throwIfFailing('failStalePreviewCreations');
    const moved: FailedPreviewSessionRow[] = [];
    for (const row of this.previewSessions.values()) {
      if (row.status !== 'creating') continue;
      if (row.updatedAt.getTime() >= input.updatedBefore.getTime()) continue;
      row.status = 'failed';
      row.errorMessage = input.message;
      moved.push({ sessionId: row.id, projectId: row.projectId, revisionId: row.revisionId });
    }
    return moved;
  }
}
