// Test fake for spec 11 of feature 001-architecture-revamp.
// Same rules as Postgres: one queued/running turn per project, conditional status moves.

// Test fake for spec 11 of feature 001-architecture-revamp.
// Same rules as Postgres: one queued/running turn per project, conditional status moves.
// Test fake for spec 11 of feature 001-architecture-revamp.
// Same rules as Postgres: one queued/running turn per project, conditional status moves.
// Test fake for spec 11 of feature 001-architecture-revamp.
// Same rules as Postgres: one queued/running turn per project, conditional status moves.
import { ActiveTurnAlreadyExistsError } from 'backend/src/modules/projects/repositories/project-turns.repository.ts';

import type {
  ProjectForTurnRow,
  ProjectTurnsRepository,
  RevisionInProjectRow,
  ThreadRow,
  TurnRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-turns.repository';
import type { Clock } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

type StoredThread = ThreadRow & { createdAt: Date };
type StoredTurn = TurnRow & { userId: string };

type InsertTurnInput = {
  projectId: string;
  threadId: string;
  userId: string;
  baseRevisionId: string;
  userMessage: string;
  jobId: string;
};

const activeStatuses = new Set(['queued', 'running']);

export class InMemoryProjectTurnsRepository implements ProjectTurnsRepository {
  readonly projects = new Map<string, ProjectForTurnRow & { archived: boolean }>();
  readonly threads = new Map<string, StoredThread>();
  readonly revisions = new Map<string, RevisionInProjectRow>();
  readonly turns = new Map<string, StoredTurn>();
  private nextTurnNumber = 1;

  constructor(private readonly clock: Clock) {}

  // ----- seeding helpers used by tests -----
  addProject(project: ProjectForTurnRow & { archived?: boolean }): void {
    this.projects.set(project.id, { ...project, archived: project.archived ?? false });
  }

  addThread(thread: ThreadRow & { createdAt?: Date }): void {
    this.threads.set(thread.id, { ...thread, createdAt: thread.createdAt ?? this.clock.now() });
  }

  addRevision(revision: RevisionInProjectRow): void {
    this.revisions.set(revision.id, revision);
  }

  addTurn(turn: StoredTurn): void {
    this.turns.set(turn.id, turn);
  }

  turnsOfProject(projectId: string): StoredTurn[] {
    return [...this.turns.values()].filter((turn) => turn.projectId === projectId);
  }

  // ----- ProjectTurnsRepository -----
  async findOwnedProjectForTurns(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectForTurnRow | null> {
    const project = this.projects.get(input.projectId);
    if (!project || project.archived || project.userId !== input.userId) return null;
    const { archived: _archived, ...row } = project;
    return row;
  }

  async findThreadInProject(input: {
    projectId: string;
    threadId: string;
  }): Promise<ThreadRow | null> {
    const thread = this.threads.get(input.threadId);
    if (!thread || thread.projectId !== input.projectId) return null;
    return { id: thread.id, projectId: thread.projectId };
  }

  async findDefaultThreadForProject(projectId: string): Promise<ThreadRow | null> {
    const oldest = [...this.threads.values()]
      .filter((thread) => thread.projectId === projectId)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())[0];
    return oldest ? { id: oldest.id, projectId: oldest.projectId } : null;
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionInProjectRow | null> {
    const revision = this.revisions.get(input.revisionId);
    if (!revision || revision.projectId !== input.projectId) return null;
    return revision;
  }

  async insertQueuedEditTurn(input: InsertTurnInput): Promise<TurnRow> {
    return this.insertTurn(input, 'edit', 'queued');
  }

  async insertRunningRevertTurn(input: InsertTurnInput): Promise<TurnRow> {
    return this.insertTurn(input, 'revert', 'running');
  }

  async markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string;
    assistantSummary: string;
  }): Promise<TurnRow | null> {
    const current = this.turns.get(input.turnId);
    if (current?.status !== 'running') return null;
    const updated: StoredTurn = {
      ...current,
      status: 'completed',
      resultRevisionId: input.resultRevisionId,
      assistantSummary: input.assistantSummary,
      completedAt: this.clock.now(),
    };
    this.turns.set(input.turnId, updated);
    return withoutUserId(updated);
  }

  async markTurnAsFailed(input: {
    turnId: string;
    reason: TurnRow['failureReason'] & string;
    message: string;
  }): Promise<TurnRow | null> {
    const current = this.turns.get(input.turnId);
    if (!current || !activeStatuses.has(current.status)) return null;
    const updated: StoredTurn = {
      ...current,
      status: 'failed',
      failureReason: input.reason,
      errorMessage: input.message,
      completedAt: this.clock.now(),
    };
    this.turns.set(input.turnId, updated);
    return withoutUserId(updated);
  }

  private insertTurn(
    input: InsertTurnInput,
    kind: TurnRow['kind'],
    status: TurnRow['status']
  ): TurnRow {
    const hasActiveTurn = this.turnsOfProject(input.projectId).some((turn) =>
      activeStatuses.has(turn.status)
    );
    if (hasActiveTurn) {
      throw new ActiveTurnAlreadyExistsError(
        `Project ${input.projectId} already has a queued or running turn.`
      );
    }
    const now = this.clock.now();
    const turn: StoredTurn = {
      id: `turn_${this.nextTurnNumber}`,
      projectId: input.projectId,
      threadId: input.threadId,
      userId: input.userId,
      kind,
      status,
      jobId: input.jobId,
      userMessage: input.userMessage,
      assistantSummary: null,
      baseRevisionId: input.baseRevisionId,
      resultRevisionId: null,
      parentTurnId: null,
      repairAttempt: 0,
      failureReason: null,
      errorMessage: null,
      createdAt: now,
      startedAt: status === 'running' ? now : null,
      completedAt: null,
    };
    this.nextTurnNumber += 1;
    this.turns.set(turn.id, turn);
    return withoutUserId(turn);
  }
}

function withoutUserId(turn: StoredTurn): TurnRow {
  const { userId: _userId, ...row } = turn;
  return row;
}
