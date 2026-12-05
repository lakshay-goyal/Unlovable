// Test helper for spec 13 (feature 001-architecture-revamp): the plans-module repositories kept in Maps.
// Mirrors the two database rules the services depend on:
//   1. one active (queued/running) turn per project — a second one is a ConflictError and nothing is kept;
//   2. the backfill claim links a code_generation row only while its project_id is still null.
// Test helper for spec 13 (feature 001-architecture-revamp): the plans-module repositories kept in Maps.
// Mirrors the two database rules the services depend on:
//   1. one active (queued/running) turn per project — a second one is a ConflictError and nothing is kept;
//   2. the backfill claim links a code_generation row only while its project_id is still null.
// Test helper for spec 13 (feature 001-architecture-revamp): the plans-module repositories kept in Maps.
// Mirrors the two database rules the services depend on:
//   1. one active (queued/running) turn per project — a second one is a ConflictError and nothing is kept;
//   2. the backfill claim links a code_generation row only while its project_id is still null.
// Test helper for spec 13 (feature 001-architecture-revamp): the plans-module repositories kept in Maps.
// Mirrors the two database rules the services depend on:
//   1. one active (queued/running) turn per project — a second one is a ConflictError and nothing is kept;
//   2. the backfill claim links a code_generation row only while its project_id is still null.
import { ConflictError } from 'backend/src/errors/api-error.ts';

import type { codeGeneration, project, promptPlan, thread, turn } from '@repo/database/schema';
import type { CreatePlanPayload } from '@repo/shared-types';
import type { CodeGenerationHistoryRow } from '@repo/shared-types/backend/modules/plans/repositories/code-generations.repository';
import type {
  CodeGenerationDetailRow,
  CodeGenerationsRepository,
} from 'backend/src/modules/plans/repositories/code-generations.repository.ts';
import type {
  CreatedGenerationRecords,
  GenerationStartRepository,
} from 'backend/src/modules/plans/repositories/generation-start.repository.ts';

type PlanRow = typeof promptPlan.$inferSelect;
type ProjectRow = typeof project.$inferSelect;
type ThreadRow = typeof thread.$inferSelect;
type TurnRow = typeof turn.$inferSelect;
type CodeGenerationRow = typeof codeGeneration.$inferSelect;

const fixedDate = new Date('2026-11-28T10:00:00.000Z');

/** The rows every in-memory repository below reads and writes. */
class PlansModuleStore {
  readonly plans: PlanRow[] = [];
  readonly codeGenerations: CodeGenerationRow[] = [];
  readonly projects: ProjectRow[] = [];
  readonly threads: ThreadRow[] = [];
  readonly turns: TurnRow[] = [];
  private nextNumber = 1;

  nextId(prefix: string): string {
    const id = `${prefix}-${this.nextNumber}`;
    this.nextNumber += 1;
    return id;
  }

  addPlan(overrides: Partial<PlanRow> = {}): PlanRow {
    const row: PlanRow = {
      id: this.nextId('plan'),
      jobId: null,
      userId: 'user-owner',
      prompt: 'Build a todo app',
      techStack: 'reactjs',
      mode: 'plan',
      status: 'completed',
      workerId: null,
      queryValidation: { isValid: true },
      queryMeaning: null,
      generatedPlan: { title: 'Todo app', summary: 'A todo app.', sections: [] },
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt: fixedDate,
      updatedAt: fixedDate,
      ...overrides,
    };
    this.plans.push(row);
    return row;
  }

  addCodeGeneration(overrides: Partial<CodeGenerationRow> = {}): CodeGenerationRow {
    const row: CodeGenerationRow = {
      id: this.nextId('cg'),
      jobId: 'job-legacy',
      planId: 'plan-missing',
      userId: 'user-owner',
      status: 'completed',
      workerId: 'worker-1',
      artifactXml: null,
      artifactS3Key: null,
      projectId: null,
      turnId: null,
      files: null,
      actions: null,
      sandboxStatus: null,
      sandboxId: null,
      sandboxTemplate: null,
      sandboxPreviewUrl: null,
      sandboxPort: null,
      sandboxErrorMessage: null,
      errorMessage: null,
      approvedAt: fixedDate,
      startedAt: null,
      sandboxStartedAt: null,
      sandboxReadyAt: null,
      completedAt: null,
      createdAt: fixedDate,
      updatedAt: fixedDate,
      ...overrides,
    };
    this.codeGenerations.push(row);
    return row;
  }

  addProject(overrides: Partial<ProjectRow> = {}): ProjectRow {
    const row: ProjectRow = {
      id: this.nextId('project'),
      userId: 'user-owner',
      name: 'Todo app',
      techStack: 'reactjs',
      headRevisionId: null,
      originPlanId: null,
      designSystemKey: null,
      createdAt: fixedDate,
      updatedAt: fixedDate,
      archivedAt: null,
      ...overrides,
    };
    this.projects.push(row);
    return row;
  }

  addThread(projectId: string): ThreadRow {
    const row: ThreadRow = {
      id: this.nextId('thread'),
      projectId,
      title: 'Main',
      createdAt: fixedDate,
      updatedAt: fixedDate,
    };
    this.threads.push(row);
    return row;
  }

  addTurn(overrides: Partial<TurnRow> & Pick<TurnRow, 'projectId' | 'threadId'>): TurnRow {
    const row: TurnRow = {
      id: this.nextId('turn'),
      userId: 'user-owner',
      kind: 'create',
      status: 'queued',
      jobId: this.nextId('job'),
      userMessage: 'Build a todo app',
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
      startedAt: null,
      completedAt: null,
      createdAt: fixedDate,
      updatedAt: fixedDate,
      ...overrides,
    };
    this.turns.push(row);
    return row;
  }

  plan(id: string): PlanRow | undefined {
    return this.plans.find((row) => row.id === id);
  }

  codeGeneration(id: string): CodeGenerationRow | undefined {
    return this.codeGenerations.find((row) => row.id === id);
  }

  turn(id: string): TurnRow | undefined {
    return this.turns.find((row) => row.id === id);
  }

  hasActiveTurn(projectId: string): boolean {
    return this.turns.some(
      (row) => row.projectId === projectId && (row.status === 'queued' || row.status === 'running')
    );
  }
}

/** PlanRepository moved as-is (spec 13 Contracts): same method names and array results. */
class InMemoryPlanRepository {
  constructor(private readonly store: PlansModuleStore) {}

  async createPlan(
    userId: string,
    payload: CreatePlanPayload,
    options: { planId?: string; jobId?: string } = {}
  ): Promise<PlanRow[]> {
    const row = this.store.addPlan({
      id: options.planId ?? this.store.nextId('plan'),
      jobId: options.jobId ?? null,
      userId,
      prompt: payload.prompt,
      techStack: payload.techStack,
      mode: payload.mode,
      status: options.jobId ? 'queued' : 'saved',
      queryValidation: null,
      generatedPlan: null,
    });
    return [{ ...row }];
  }

  async markPlanQueueFailed(planId: string, message: string): Promise<void> {
    const row = this.store.plan(planId);
    if (!row) return;
    row.status = 'failed';
    row.errorMessage = message;
  }

  async getLatestPlan(userId: string): Promise<PlanRow[]> {
    const rows = this.store.plans.filter((row) => row.userId === userId);
    return rows.length > 0 ? [{ ...rows[rows.length - 1]! }] : [];
  }

  async getPlans(userId: string): Promise<PlanRow[]> {
    return this.store.plans
      .filter((row) => row.userId === userId)
      .reverse()
      .map((row) => ({ ...row }));
  }

  async getPlanById(userId: string, planId: string): Promise<PlanRow[]> {
    const row = this.store.plans.find((plan) => plan.id === planId && plan.userId === userId);
    return row ? [{ ...row }] : [];
  }
}

class InMemoryCodeGenerationsRepository implements CodeGenerationsRepository {
  constructor(private readonly store: PlansModuleStore) {}

  async listCodeGenerationHistoryForUser(userId: string): Promise<CodeGenerationHistoryRow[]> {
    return this.store.codeGenerations
      .filter((row) => row.userId === userId)
      .reverse()
      .map((row) => ({
        id: row.id,
        planId: row.planId,
        status: row.status,
        artifactS3Key: row.artifactS3Key,
        projectId: row.projectId,
        hasArtifactXml: row.artifactXml !== null,
        hasFiles: Array.isArray(row.files) && row.files.length > 0,
      }));
  }

  async findCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<CodeGenerationDetailRow | null> {
    const row = this.store.codeGenerations.find(
      (record) => record.id === input.codeGenerationId && record.userId === input.userId
    );
    return row ? { ...row } : null;
  }

  async findLatestCodeGenerationForPlan(input: {
    userId: string;
    planId: string;
  }): Promise<CodeGenerationDetailRow | null> {
    const rows = this.store.codeGenerations.filter(
      (record) => record.planId === input.planId && record.userId === input.userId
    );
    return rows.length > 0 ? { ...rows[rows.length - 1]! } : null;
  }

  async markCodeGenerationAsQueueFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void> {
    const row = this.store.codeGeneration(input.codeGenerationId);
    if (!row) return;
    row.status = 'failed';
    row.errorMessage = input.message;
  }
}

class InMemoryGenerationStartRepository implements GenerationStartRepository {
  constructor(private readonly store: PlansModuleStore) {}

  async createProjectThreadTurnAndCodeGeneration(input: {
    userId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    codeGenerationId: string;
    turnId: string;
    jobId: string;
  }): Promise<CreatedGenerationRecords> {
    // Step 1: reuse the plan's head-less project, or plan a new one (kept only if the step 2 rule passes).
    const reusable = this.store.projects.find(
      (row) =>
        row.originPlanId === input.planId &&
        row.userId === input.userId &&
        row.headRevisionId === null &&
        row.archivedAt === null
    );
    if (reusable && this.store.hasActiveTurn(reusable.id)) {
      throw new ConflictError('A generation for this project is already in progress.');
    }
    const projectRow =
      reusable ??
      this.store.addProject({
        userId: input.userId,
        name: input.projectName,
        techStack: input.techStack,
        originPlanId: input.planId,
      });
    const threadRow =
      this.store.threads.find((row) => row.projectId === projectRow.id) ??
      this.store.addThread(projectRow.id);

    // Step 2: code_generation first, then the create turn.
    const codeGenerationRow = this.store.addCodeGeneration({
      id: input.codeGenerationId,
      jobId: input.jobId,
      planId: input.planId,
      userId: input.userId,
      status: 'queued',
      workerId: null,
      projectId: projectRow.id,
      turnId: input.turnId,
    });
    this.store.addTurn({
      id: input.turnId,
      projectId: projectRow.id,
      threadId: threadRow.id,
      userId: input.userId,
      kind: 'create',
      status: 'queued',
      jobId: input.jobId,
      userMessage: input.prompt,
      planId: input.planId,
      codeGenerationId: input.codeGenerationId,
    });

    return {
      project: {
        id: projectRow.id,
        name: projectRow.name,
        techStack: projectRow.techStack,
        headRevisionId: projectRow.headRevisionId,
      },
      threadId: threadRow.id,
      turn: { id: input.turnId, jobId: input.jobId },
      codeGeneration: { ...codeGenerationRow },
    };
  }

  async markGenerationStartFailed(input: {
    codeGenerationId: string;
    turnId: string;
    message: string;
  }): Promise<void> {
    const codeGenerationRow = this.store.codeGeneration(input.codeGenerationId);
    if (codeGenerationRow) {
      codeGenerationRow.status = 'failed';
      codeGenerationRow.errorMessage = input.message;
    }
    const turnRow = this.store.turn(input.turnId);
    if (turnRow && (turnRow.status === 'queued' || turnRow.status === 'running')) {
      turnRow.status = 'failed';
      turnRow.failureReason = 'internal_error';
      turnRow.errorMessage = input.message;
    }
  }

  async findProjectHead(projectId: string): Promise<{
    id: string;
    headRevisionId: string | null;
    techStack: string;
    name: string;
  } | null> {
    const row = this.store.projects.find((projectRow) => projectRow.id === projectId);
    return row
      ? { id: row.id, headRevisionId: row.headRevisionId, techStack: row.techStack, name: row.name }
      : null;
  }

  async createBackfillProjectAndClaimCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    turnId: string;
    jobId: string;
  }): Promise<
    | { status: 'claimed'; projectId: string; threadId: string; turnId: string }
    | { status: 'already_linked'; projectId: string }
  > {
    const codeGenerationRow = this.store.codeGeneration(input.codeGenerationId);
    if (!codeGenerationRow) {
      throw new Error(`Code generation ${input.codeGenerationId} does not exist.`);
    }
    // The claim lost: the transaction rolls back, so nothing this call would insert is kept.
    if (codeGenerationRow.projectId !== null) {
      return { status: 'already_linked', projectId: codeGenerationRow.projectId };
    }
    const projectRow = this.store.addProject({
      userId: input.userId,
      name: input.projectName,
      techStack: input.techStack,
      originPlanId: input.planId,
    });
    const threadRow = this.store.addThread(projectRow.id);
    this.store.addTurn({
      id: input.turnId,
      projectId: projectRow.id,
      threadId: threadRow.id,
      userId: input.userId,
      kind: 'create',
      status: 'running',
      jobId: input.jobId,
      userMessage: input.prompt,
      planId: input.planId,
      codeGenerationId: input.codeGenerationId,
      startedAt: fixedDate,
    });
    codeGenerationRow.projectId = projectRow.id;
    codeGenerationRow.turnId = input.turnId;
    return {
      status: 'claimed',
      projectId: projectRow.id,
      threadId: threadRow.id,
      turnId: input.turnId,
    };
  }

  async completeBackfillTurn(input: { turnId: string; resultRevisionId: string }): Promise<void> {
    const turnRow = this.store.turn(input.turnId);
    if (!turnRow || (turnRow.status !== 'queued' && turnRow.status !== 'running')) return;
    turnRow.status = 'completed';
    turnRow.resultRevisionId = input.resultRevisionId;
    // The revision store moved HEAD in the real database; mirror it here.
    const projectRow = this.store.projects.find((row) => row.id === turnRow.projectId);
    if (projectRow) projectRow.headRevisionId = input.resultRevisionId;
  }

  async failBackfillTurn(input: {
    turnId: string;
    message: string;
    projectId: string;
    codeGenerationId: string;
  }): Promise<void> {
    const turnRow = this.store.turn(input.turnId);
    if (turnRow && (turnRow.status === 'queued' || turnRow.status === 'running')) {
      turnRow.status = 'failed';
      turnRow.failureReason = 'internal_error';
      turnRow.errorMessage = input.message;
    }
    const projectRow = this.store.projects.find((row) => row.id === input.projectId);
    if (!projectRow || projectRow.headRevisionId !== null || projectRow.archivedAt !== null) return;
    projectRow.archivedAt = fixedDate;
    const codeGenerationRow = this.store.codeGeneration(input.codeGenerationId);
    if (codeGenerationRow?.projectId === input.projectId) {
      codeGenerationRow.projectId = null;
      codeGenerationRow.turnId = null;
    }
  }
}

export function createInMemoryPlansModuleRepositories() {
  const store = new PlansModuleStore();
  return {
    store,
    planRepository: new InMemoryPlanRepository(store),
    codeGenerationsRepository: new InMemoryCodeGenerationsRepository(store),
    generationStartRepository: new InMemoryGenerationStartRepository(store),
  };
}
