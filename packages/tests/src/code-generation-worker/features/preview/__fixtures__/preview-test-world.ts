/**
 * Test-only wiring for the spec 08 preview processors: every seam the spec names, replaced by
 * the spec 00 fakes (clock, lock, queue, revision store, turn repository) plus the spec 08
 * in-memory session repository and a recording sandbox. Tests read the observable outcome from
 * here: sessions, build statuses, sandboxes, project events, legacy events, enqueued jobs.
 */

/**
 * Test-only wiring for the spec 08 preview processors: every seam the spec names, replaced by
 * the spec 00 fakes (clock, lock, queue, revision store, turn repository) plus the spec 08
 * in-memory session repository and a recording sandbox. Tests read the observable outcome from
 * here: sessions, build statuses, sandboxes, project events, legacy events, enqueued jobs.
 */
/**
 * Test-only wiring for the spec 08 preview processors: every seam the spec names, replaced by
 * the spec 00 fakes (clock, lock, queue, revision store, turn repository) plus the spec 08
 * in-memory session repository and a recording sandbox. Tests read the observable outcome from
 * here: sessions, build statuses, sandboxes, project events, legacy events, enqueued jobs.
 */
/**
 * Test-only wiring for the spec 08 preview processors: every seam the spec names, replaced by
 * the spec 00 fakes (clock, lock, queue, revision store, turn repository) plus the spec 08
 * in-memory session repository and a recording sandbox. Tests read the observable outcome from
 * here: sessions, build statuses, sandboxes, project events, legacy events, enqueued jobs.
 */
import { DevServerController } from 'code-generation-worker/src/features/preview/sandbox/dev-server-controller.ts';
import { LegacyCodegenPreviewMirror } from 'code-generation-worker/src/features/preview/sessions/legacy-codegen-preview-mirror.ts';

import { buildPreviewLockKey } from '@repo/utils/constants';

import {
  FakeClock,
  InMemoryJobQueueProducer,
  InMemoryRedisLockProvider,
} from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryTurnRepository } from '../../../testing/in-memory-turn-repository';
import { InMemoryPreviewSessionRepository } from '../__test-helpers__/in-memory-preview-session-repository';

import { RecordingSandboxGateway } from './recording-sandbox-gateway';

import type {
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
} from '@repo/service-integrations/plans';
import type {
  CodegenJobPayload,
  PreviewEnsureJobPayload,
  PreviewJobPayload,
  PreviewStopJobPayload,
  ProjectStreamEvent,
  TechStack,
} from '@repo/shared-types';
import type { RepeatingTimer } from '@repo/shared-types/code-generation-worker/features/preview/locking/job-keepalive-ticker';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';
import type { PreviewProcessorDependencies } from 'code-generation-worker/src/features/preview/jobs/ensure/preview-ensure-job-processor.ts';
import type { PreviewSessionRecord } from 'code-generation-worker/src/features/preview/sessions/preview-session-repository.ts';
import type {
  ProjectRecord,
  TurnRecord,
} from 'code-generation-worker/src/features/turns/turn-repository.ts';

export const PROJECT_ID = 'project-1';
export const USER_ID = 'user-1';
export const THREAD_ID = 'thread-1';
export const APP_DIRECTORY = '/home/user/app';

export const TEST_CONFIGURATION = {
  previewLockTtlMs: 120_000,
  previewSandboxIdleTimeoutMs: 600_000,
  previewInstallTimeoutMs: 300_000,
  previewProbeTimeoutMs: 90_000,
  previewMaxRepairAttempts: 2,
};

/** A keep-alive timer the test fires by hand instead of waiting 30 seconds. */
class ManualRepeatingTimer implements RepeatingTimer {
  task: (() => Promise<void>) | null = null;
  intervalMs: number | null = null;
  isStopped = false;

  start(task: () => Promise<void>, intervalMs: number): void {
    this.task = task;
    this.intervalMs = intervalMs;
  }

  stop(): void {
    this.isStopped = true;
  }

  async fire(): Promise<void> {
    if (this.task && !this.isStopped) await this.task();
  }
}

/** Legacy `code_generation` row seeding and column-write recording, which the contract leaves to Postgres. */
class SeededPreviewSessionRepository extends InMemoryPreviewSessionRepository {
  codeGenerationRow: { id: string; jobId: string | null; planId: string } | null = null;
  readonly legacyColumnUpdates: Array<{
    codeGenerationId: string;
    status: CodeGenerationSandboxStatus;
    sandboxId: string | null;
    templateAlias: string | null;
    previewUrl?: string | null;
    port?: number | null;
    errorMessage?: string | null;
    readyAt?: Date | null;
    now: Date;
  }> = [];

  override async findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null> {
    return projectId === PROJECT_ID ? this.codeGenerationRow : null;
  }

  override async updateLegacyCodeGenerationSandboxColumns(
    input: SeededPreviewSessionRepository['legacyColumnUpdates'][number]
  ): Promise<void> {
    this.legacyColumnUpdates.push(input);
  }
}

export type PreviewTestWorld = ReturnType<typeof createPreviewTestWorld>;

export function createPreviewTestWorld(options: { probeOutput?: string } = {}) {
  const clock = new FakeClock(new Date('2026-11-28T10:00:00.000Z'));
  const sessionRepository = new SeededPreviewSessionRepository();
  const sandboxGateway = new RecordingSandboxGateway();
  sandboxGateway.scriptCommandResult('curl', {
    exitCode: 0,
    stdout: options.probeOutput ?? 'HEALTHY\n',
    stderr: '',
  });
  const revisionStore = new InMemoryRevisionStore();
  const turnRepository = new InMemoryTurnRepository(clock);
  const lockProvider = new InMemoryRedisLockProvider(clock);
  const codegenJobQueue = new InMemoryJobQueueProducer<CodegenJobPayload>();
  const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  const projectEvents: ProjectStreamEvent[] = [];
  const legacyEvents: CodeGenerationStreamEvent[] = [];
  const timer = new ManualRepeatingTimer();
  const leaseExtensions: string[] = [];

  const legacyMirror = new LegacyCodegenPreviewMirror({
    sessionRepository,
    publishLegacyCodegenEventSafely: async (event) => {
      legacyEvents.push(event);
    },
    clock,
  });

  const dependencies: PreviewProcessorDependencies = {
    sessionRepository,
    sandboxGateway,
    revisionStore,
    turnRepository,
    lockProvider,
    codegenJobQueue,
    previewJobQueue,
    publishProjectEventSafely: async (event) => {
      projectEvents.push(event);
    },
    legacyMirror,
    createDevServerController: (publishStageLog) =>
      new DevServerController({ sandboxGateway, publishStageLog }),
    createRepeatingTimer: () => timer,
    clock,
    configuration: TEST_CONFIGURATION,
  };

  const context: JobHandlerContext = {
    jobId: 'preview-job-1',
    workerName: 'preview-worker-1',
    attempt: 1,
    extendLease: async () => {
      leaseExtensions.push(clock.now().toISOString());
    },
  };

  return {
    clock,
    sessionRepository,
    sandboxGateway,
    revisionStore,
    turnRepository,
    lockProvider,
    codegenJobQueue,
    previewJobQueue,
    projectEvents,
    legacyEvents,
    timer,
    leaseExtensions,
    dependencies,
    context,
  };
}

export function seedProject(
  world: PreviewTestWorld,
  overrides: Partial<ProjectRecord> = {}
): ProjectRecord {
  const now = world.clock.now();
  const record: ProjectRecord = {
    id: PROJECT_ID,
    userId: USER_ID,
    name: 'Todo app',
    techStack: 'reactjs',
    headRevisionId: null,
    originPlanId: null,
    designSystemKey: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    ...overrides,
  };
  world.turnRepository.projects.set(record.id, record);
  return record;
}

/** Commits a revision for the project and moves the project's HEAD to it; returns the revision id. */
export async function commitRevision(
  world: PreviewTestWorld,
  files: Record<string, string>,
  techStack: TechStack = 'reactjs'
): Promise<string> {
  const turnNumber = world.revisionStore.headRevisionIdByProject.size + Math.random();
  const committed = await world.revisionStore.commitRevision({
    projectId: PROJECT_ID,
    turnId: `seed-turn-${turnNumber}`,
    parentRevisionId: world.revisionStore.headRevisionIdByProject.get(PROJECT_ID) ?? null,
    source: 'edit',
    techStack,
    title: 'seed',
    files: toRevisionFiles(files),
  });
  const project = world.turnRepository.projects.get(PROJECT_ID);
  if (project) {
    world.turnRepository.projects.set(PROJECT_ID, {
      ...project,
      headRevisionId: committed.revisionId,
    });
  }
  return committed.revisionId;
}

function toRevisionFiles(files: Record<string, string>): RevisionFile[] {
  return Object.entries(files).map(([path, content]) => ({ path, content }));
}

export function seedSession(
  world: PreviewTestWorld,
  overrides: Partial<PreviewSessionRecord> = {}
): PreviewSessionRecord {
  const now = world.clock.now();
  const record: PreviewSessionRecord = {
    id: `session-${world.sessionRepository.sessions.length + 1}`,
    projectId: PROJECT_ID,
    userId: USER_ID,
    revisionId: null,
    sandboxId: null,
    templateAlias: 'unlovable-vite-dev',
    status: 'creating',
    previewUrl: null,
    port: null,
    packageJsonSha256: null,
    lastHeartbeatAt: null,
    errorMessage: null,
    startedAt: now,
    readyAt: null,
    pausedAt: null,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  world.sessionRepository.sessions.push(record);
  return record;
}

export function seedTurn(world: PreviewTestWorld, overrides: Partial<TurnRecord> = {}): TurnRecord {
  const now = world.clock.now();
  const record: TurnRecord = {
    id: 'turn-edit-1',
    projectId: PROJECT_ID,
    threadId: THREAD_ID,
    userId: USER_ID,
    kind: 'edit',
    status: 'completed',
    jobId: 'job-turn-edit-1',
    userMessage: 'Make the header blue',
    assistantSummary: null,
    planId: null,
    codeGenerationId: null,
    baseRevisionId: null,
    resultRevisionId: null,
    parentTurnId: null,
    repairAttempt: 0,
    turnXmlKey: null,
    failureReason: null,
    errorMessage: null,
    startedAt: now,
    completedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  world.turnRepository.turns.set(record.id, record);
  return record;
}

export function ensurePayload(
  overrides: Partial<PreviewEnsureJobPayload> = {}
): PreviewEnsureJobPayload {
  return {
    kind: 'preview.ensure',
    projectId: PROJECT_ID,
    userId: USER_ID,
    revisionId: null,
    triggeredByTurnId: null,
    reason: 'revision_committed',
    ...overrides,
  };
}

export function stopPayload(overrides: Partial<PreviewStopJobPayload> = {}): PreviewStopJobPayload {
  return {
    kind: 'preview.stop',
    projectId: PROJECT_ID,
    userId: USER_ID,
    reason: 'user_requested',
    ...overrides,
  };
}

export function activeSession(world: PreviewTestWorld): PreviewSessionRecord | undefined {
  return world.sessionRepository.sessions.find((session) =>
    ['creating', 'ready', 'paused'].includes(session.status)
  );
}

export function eventsOfType<TType extends ProjectStreamEvent['type']>(
  world: PreviewTestWorld,
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return world.projectEvents.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

export function previewLockKey(): string {
  return buildPreviewLockKey(PROJECT_ID);
}

export const BASE_FILES = {
  'package.json': '{"name":"app","dependencies":{"react":"19.0.0"}}',
  'src/App.tsx': 'export default function App() { return <h1>One</h1>; }',
  'src/main.tsx': 'render(<App />);',
};
