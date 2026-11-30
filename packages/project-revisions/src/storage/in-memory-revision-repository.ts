/**
 * The revision repository kept in Maps, for unit tests. It follows the same
 * rules as the Postgres one: a missing project row or a HEAD mismatch is a
 * conflict, numbers count up per project, and a turn commits only once.
 */
/**
 * The revision repository kept in Maps, for unit tests. It follows the same
 * rules as the Postgres one: a missing project row or a HEAD mismatch is a
 * conflict, numbers count up per project, and a turn commits only once.
 */
import {
  type InsertRevisionResult,
  PROJECT_CHANGED_DURING_SAVE_MESSAGE,
  type RevisionRecord,
  type RevisionRepository,
} from '../repository/revision-repository';
import { RevisionConflictError } from '../revision-types';

import type { NewRevisionValues } from '@repo/shared-types/project-revisions/repository/revision-repository';
import type { ConcurrentWinner } from '@repo/shared-types/project-revisions/storage/in-memory-revision-repository';

export class InMemoryRevisionRepository implements RevisionRepository {
  /** A project with no entry here has no project row. */
  readonly headRevisionIdByProject = new Map<string, string | null>();
  private readonly revisionsById = new Map<string, RevisionRecord>();
  private shouldSimulateConcurrentCommit = false;
  private concurrentWinner: ConcurrentWinner | null = null;

  setProjectHead(projectId: string, revisionId: string | null): void {
    this.headRevisionIdByProject.set(projectId, revisionId);
  }

  /**
   * The next insert behaves as if another writer committed the same turn first: the
   * winner's revision is stored, HEAD moves to it, and the insert reports it. Pass the
   * winner's values (with blobs already written) to control its id and keys; without
   * them the winner gets its own id and reuses the caller's keys.
   */
  simulateConcurrentCommitOnNextInsert(winner?: ConcurrentWinner): void {
    this.shouldSimulateConcurrentCommit = true;
    this.concurrentWinner = winner ?? null;
  }

  async findRevisionByTurnId(turnId: string): Promise<RevisionRecord | null> {
    for (const record of this.revisionsById.values()) {
      if (record.turnId === turnId) return { ...record };
    }
    return null;
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRecord | null> {
    const record = this.revisionsById.get(input.revisionId);
    if (!record || record.projectId !== input.projectId) return null;
    return { ...record };
  }

  async insertRevisionAndMoveProjectHead(values: NewRevisionValues): Promise<InsertRevisionResult> {
    if (this.shouldSimulateConcurrentCommit) {
      this.shouldSimulateConcurrentCommit = false;
      const winner = this.concurrentWinner;
      this.concurrentWinner = null;
      const otherWritersRevision = this.storeRevision({
        id: winner?.id ?? `${values.id}-concurrent-winner`,
        projectId: values.projectId,
        parentRevisionId: winner ? winner.parentRevisionId : values.parentRevisionId,
        turnId: values.turnId,
        source: winner?.source ?? values.source,
        snapshotKey: winner?.snapshotKey ?? values.snapshotKey,
        manifestKey: winner?.manifestKey ?? values.manifestKey,
        patchKey: winner ? winner.patchKey : values.patchKey,
        sha256: winner?.sha256 ?? values.sha256,
        bytes: winner?.bytes ?? values.bytes,
        fileCount: winner?.fileCount ?? values.fileCount,
      });
      this.headRevisionIdByProject.set(values.projectId, otherWritersRevision.id);
      return { status: 'turn_already_committed', revision: { ...otherWritersRevision } };
    }

    // Same order as Postgres: the turn check runs before the HEAD check.
    const existing = await this.findRevisionByTurnId(values.turnId);
    if (existing) return { status: 'turn_already_committed', revision: existing };

    const hasProjectRow = this.headRevisionIdByProject.has(values.projectId);
    const head = this.headRevisionIdByProject.get(values.projectId) ?? null;
    if (!hasProjectRow || head !== values.parentRevisionId) {
      throw new RevisionConflictError(PROJECT_CHANGED_DURING_SAVE_MESSAGE);
    }

    const inserted = this.storeRevision(values);
    this.headRevisionIdByProject.set(values.projectId, inserted.id);
    return { status: 'inserted', revision: { ...inserted } };
  }

  private storeRevision(values: NewRevisionValues): RevisionRecord {
    let highestNumber = 0;
    for (const record of this.revisionsById.values()) {
      if (record.projectId === values.projectId && record.number > highestNumber) {
        highestNumber = record.number;
      }
    }
    const record: RevisionRecord = {
      ...values,
      number: highestNumber + 1,
      buildStatus: 'unknown',
      createdAt: new Date(),
    };
    this.revisionsById.set(record.id, record);
    return record;
  }
}
