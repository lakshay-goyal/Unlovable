// Test fake for spec 09: the PresenceSessionRepository contract over plain arrays,
// with the same conditional-update rules as the Postgres SQL table in the spec.
// Test fake for spec 09: the PresenceSessionRepository contract over plain arrays,
// with the same conditional-update rules as the Postgres SQL table in the spec.
// Test fake for spec 09: the PresenceSessionRepository contract over plain arrays,
// with the same conditional-update rules as the Postgres SQL table in the spec.
// Test fake for spec 09: the PresenceSessionRepository contract over plain arrays,
// with the same conditional-update rules as the Postgres SQL table in the spec.
import type { CodeGenerationSandboxStatus } from '@repo/shared-types';
import type {
  ControlledCodeGenerationRow,
  PresenceSessionRepository,
  PresenceSessionRow,
} from '@repo/shared-types/code-generation-worker/features/preview-presence/presence-session-repository';

type ActiveStatus = 'creating' | 'ready' | 'paused';
const activeStatuses: readonly string[] = ['creating', 'ready', 'paused'];

export type StoredPresenceSession = Omit<PresenceSessionRow, 'status' | 'sandboxId'> & {
  status: ActiveStatus | 'stopped' | 'failed';
  sandboxId: string | null;
  endedAt: Date | null;
};

export type StoredCodeGeneration = ControlledCodeGenerationRow & {
  createdAt: Date;
  sandboxErrorMessage: string | null;
};

export type StoredProject = { id: string; userId: string; headRevisionId: string | null };

export function buildStoredSession(
  overrides: Partial<StoredPresenceSession> & { id: string }
): StoredPresenceSession {
  return {
    projectId: 'project-1',
    userId: 'user-1',
    revisionId: 'revision-1',
    sandboxId: `sandbox-for-${overrides.id}`,
    status: 'ready',
    lastHeartbeatAt: null,
    readyAt: null,
    pausedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    endedAt: null,
    ...overrides,
  };
}

export function buildStoredCodeGeneration(
  overrides: Partial<StoredCodeGeneration> & { id: string }
): StoredCodeGeneration {
  return {
    userId: 'user-1',
    planId: 'plan-1',
    jobId: 'job-1',
    projectId: 'project-1',
    sandboxId: null,
    sandboxStatus: 'ready',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    sandboxErrorMessage: null,
    ...overrides,
  };
}

function isActive(session: StoredPresenceSession): boolean {
  return activeStatuses.includes(session.status);
}

export class InMemoryPresenceSessionRepository implements PresenceSessionRepository {
  readonly sessions: StoredPresenceSession[] = [];
  readonly codeGenerations: StoredCodeGeneration[] = [];
  readonly projects: StoredProject[] = [];

  async listSessionsWithSandbox(limit: number): Promise<PresenceSessionRow[]> {
    return this.sessions
      .filter((session) => isActive(session) && session.sandboxId !== null)
      .sort((left, right) => left.updatedAt.getTime() - right.updatedAt.getTime())
      .slice(0, limit)
      .map((session) => ({
        id: session.id,
        projectId: session.projectId,
        userId: session.userId,
        revisionId: session.revisionId,
        sandboxId: session.sandboxId as string,
        status: session.status as ActiveStatus,
        lastHeartbeatAt: session.lastHeartbeatAt,
        readyAt: session.readyAt,
        pausedAt: session.pausedAt,
        updatedAt: session.updatedAt,
      }));
  }

  async markPreviewSessionPaused(input: { sessionId: string; pausedAt: Date }): Promise<boolean> {
    const session = this.sessions.find((candidate) => candidate.id === input.sessionId);
    if (!session || session.status !== 'ready') return false;
    session.status = 'paused';
    session.pausedAt = input.pausedAt;
    session.updatedAt = input.pausedAt;
    return true;
  }

  async markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<boolean> {
    const session = this.sessions.find((candidate) => candidate.id === input.sessionId);
    if (!session || !isActive(session)) return false;
    session.status = 'stopped';
    session.endedAt = input.endedAt;
    session.updatedAt = input.endedAt;
    return true;
  }

  async touchActivePreviewSessionHeartbeat(input: { projectId: string; now: Date }) {
    const session = this.sessions.find(
      (candidate) => candidate.projectId === input.projectId && isActive(candidate)
    );
    if (!session) return null;
    session.lastHeartbeatAt = input.now;
    session.updatedAt = input.now;
    return {
      id: session.id,
      status: session.status as ActiveStatus,
      sandboxId: session.sandboxId,
      revisionId: session.revisionId,
    };
  }

  async findActivePreviewSessionForProject(projectId: string) {
    const session = this.sessions.find(
      (candidate) => candidate.projectId === projectId && isActive(candidate)
    );
    return session ? { id: session.id, sandboxId: session.sandboxId } : null;
  }

  async findProjectHeadRevision(projectId: string) {
    const project = this.projects.find((candidate) => candidate.id === projectId);
    return project ? { userId: project.userId, headRevisionId: project.headRevisionId } : null;
  }

  async findCodeGenerationForControlToken(
    codeGenerationId: string
  ): Promise<ControlledCodeGenerationRow | null> {
    const row = this.codeGenerations.find((candidate) => candidate.id === codeGenerationId);
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      planId: row.planId,
      jobId: row.jobId,
      projectId: row.projectId,
      sandboxId: row.sandboxId,
      sandboxStatus: row.sandboxStatus,
    };
  }

  async findLatestCodeGenerationForProject(projectId: string) {
    const latest = this.codeGenerations
      .filter((candidate) => candidate.projectId === projectId)
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];
    return latest ? { id: latest.id, jobId: latest.jobId, planId: latest.planId } : null;
  }

  async updateLegacyCodeGenerationSandboxState(input: {
    codeGenerationId: string;
    status?: CodeGenerationSandboxStatus;
    errorMessage?: string | null;
  }): Promise<void> {
    const row = this.codeGenerations.find((candidate) => candidate.id === input.codeGenerationId);
    if (!row) return;
    if (input.status) row.sandboxStatus = input.status;
    if (input.errorMessage !== undefined) row.sandboxErrorMessage = input.errorMessage;
  }

  sessionById(sessionId: string): StoredPresenceSession | undefined {
    return this.sessions.find((session) => session.id === sessionId);
  }

  codeGenerationById(codeGenerationId: string): StoredCodeGeneration | undefined {
    return this.codeGenerations.find((row) => row.id === codeGenerationId);
  }
}
