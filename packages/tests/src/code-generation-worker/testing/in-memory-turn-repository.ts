import { randomUUID } from 'node:crypto';

import { AUTOMATIC_REPAIR_USER_MESSAGE } from 'code-generation-worker/src/features/turns/repair-turn-message.ts';

import { systemClock } from '@repo/durable-job-runtime';

import type { TurnFailureReason } from '@repo/shared-types';
import type { TurnStartResult } from '@repo/shared-types/code-generation-worker/features/turns/turn-repository';
import type { Clock } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type {
  ProjectRecord,
  TurnRecord,
  TurnRepository,
} from 'code-generation-worker/src/features/turns/turn-repository.ts';

const activeStatuses = new Set(['queued', 'running']);

/**
 * Turn repository backed by Maps, with the same status rules and one-active-turn-per-project rule as Postgres.
 * Timestamps come from the injected clock, as Postgres stamps `now()`; tests pass a `FakeClock`.
 */
export class InMemoryTurnRepository implements TurnRepository {
  readonly turns = new Map<string, TurnRecord>();
  readonly projects = new Map<string, ProjectRecord>();

  constructor(private readonly clock: Clock = systemClock) {}

  async findTurnById(turnId: string): Promise<TurnRecord | null> {
    return this.turns.get(turnId) ?? null;
  }

  async findProjectById(projectId: string): Promise<ProjectRecord | null> {
    return this.projects.get(projectId) ?? null;
  }

  async markTurnAsRunningIfStillQueued(turnId: string): Promise<TurnStartResult> {
    const current = this.turns.get(turnId);
    if (!current) return 'missing';
    if (current.status === 'queued') {
      const now = this.clock.now();
      this.turns.set(turnId, { ...current, status: 'running', startedAt: now, updatedAt: now });
      return 'started';
    }
    return current.status === 'running' ? 'already_running' : 'already_finished';
  }

  async markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string | null;
    assistantSummary: string | null;
    turnXmlKey: string | null;
  }): Promise<boolean> {
    const current = this.turns.get(input.turnId);
    if (current?.status !== 'running') return false;
    const now = this.clock.now();
    this.turns.set(input.turnId, {
      ...current,
      status: 'completed',
      resultRevisionId: input.resultRevisionId,
      assistantSummary: input.assistantSummary,
      turnXmlKey: input.turnXmlKey,
      completedAt: now,
      updatedAt: now,
    });
    return true;
  }

  async markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<boolean> {
    const current = this.turns.get(input.turnId);
    if (!current || !activeStatuses.has(current.status)) return false;
    const now = this.clock.now();
    this.turns.set(input.turnId, {
      ...current,
      status: 'failed',
      failureReason: input.reason,
      errorMessage: input.message,
      completedAt: now,
      updatedAt: now,
    });
    return true;
  }

  async listRecentTurnsForThread(input: {
    threadId: string;
    limit: number;
  }): Promise<TurnRecord[]> {
    // Map iteration is insertion order; on equal createdAt the later insertion counts as newer.
    return [...this.turns.values()]
      .map((record, insertionIndex) => ({ record, insertionIndex }))
      .filter(({ record }) => record.threadId === input.threadId)
      .sort(
        (left, right) =>
          right.record.createdAt.getTime() - left.record.createdAt.getTime() ||
          right.insertionIndex - left.insertionIndex
      )
      .slice(0, input.limit)
      .map(({ record }) => record);
  }

  async createRepairTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    parentTurnId: string;
    baseRevisionId: string;
    repairAttempt: number;
    errorText: string;
  }): Promise<TurnRecord | null> {
    const projectHasActiveTurn = [...this.turns.values()].some(
      (record) => record.projectId === input.projectId && activeStatuses.has(record.status)
    );
    if (projectHasActiveTurn) return null;

    // `errorText` is not persisted: it travels in the `codegen.repair` job payload, not on the turn row.
    const createdAt = this.clock.now();
    const record: TurnRecord = {
      id: randomUUID(),
      projectId: input.projectId,
      threadId: input.threadId,
      userId: input.userId,
      kind: 'repair',
      status: 'queued',
      jobId: randomUUID(),
      userMessage: AUTOMATIC_REPAIR_USER_MESSAGE,
      assistantSummary: null,
      planId: null,
      codeGenerationId: null,
      baseRevisionId: input.baseRevisionId,
      resultRevisionId: null,
      parentTurnId: input.parentTurnId,
      repairAttempt: input.repairAttempt,
      turnXmlKey: null,
      failureReason: null,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt,
      updatedAt: createdAt,
    };
    this.turns.set(record.id, record);
    return record;
  }
}
