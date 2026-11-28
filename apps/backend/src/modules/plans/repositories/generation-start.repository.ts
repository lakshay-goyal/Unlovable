import { randomUUID } from 'node:crypto';

import type { db } from '@repo/db';
import { codeGeneration, project, thread, turn } from '@repo/db/schema';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { ConflictError } from '../../../errors/api-error';
import type { CodeGenerationDetailRow } from './code-generations.repository';

type Database = typeof db;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type CreatedGenerationRecords = {
  project: {
    id: string;
    name: string;
    techStack: string;
    headRevisionId: string | null;
  };
  threadId: string;
  turn: { id: string; jobId: string };
  codeGeneration: CodeGenerationDetailRow;
};

export type ProjectHead = {
  id: string;
  headRevisionId: string | null;
  techStack: string;
  name: string;
};

export type BackfillClaimResult =
  | { status: 'claimed'; projectId: string; threadId: string; turnId: string }
  | { status: 'already_linked'; projectId: string };

export interface GenerationStartRepository {
  /** One transaction; reuses the plan's head-less project. */
  createProjectThreadTurnAndCodeGeneration(input: {
    userId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    codeGenerationId: string;
    turnId: string;
    jobId: string;
  }): Promise<CreatedGenerationRecords>;
  markGenerationStartFailed(input: {
    codeGenerationId: string;
    turnId: string;
    message: string;
  }): Promise<void>;
  findProjectHead(projectId: string): Promise<ProjectHead | null>;
  createBackfillProjectAndClaimCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    turnId: string;
    jobId: string;
  }): Promise<BackfillClaimResult>;
  completeBackfillTurn(input: { turnId: string; resultRevisionId: string }): Promise<void>;
  failBackfillTurn(input: { turnId: string; message: string }): Promise<void>;
}

const IN_PROGRESS_MESSAGE = 'A generation for this project is already in progress.';
const UNFINISHED_TURN_STATUSES: Array<'queued' | 'running'> = ['queued', 'running'];

/** Thrown inside the backfill transaction when another backfill linked the row first, so drizzle rolls back. */
class BackfillLostRaceError extends Error {
  constructor() {
    super('Another backfill linked this code generation first.');
    this.name = 'BackfillLostRaceError';
  }
}

/** True when Postgres refused a row for a unique index (code 23505); drizzle wraps the pg error in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  while (current && typeof current === 'object') {
    if ((current as { code?: unknown }).code === '23505') {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

export class PostgresGenerationStartRepository implements GenerationStartRepository {
  constructor(private readonly injectedDatabase?: Database) {}

  private async database(): Promise<Database> {
    return this.injectedDatabase ?? (await defaultDatabase());
  }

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
    const database = await this.database();

    // Project, thread, turn and code_generation are written together: a code_generation without
    // its turn (or a turn without its project) would leave a generation nobody can edit or resume.
    try {
      return await database.transaction(async (transaction) => {
        // Two first-time approves of one plan wait here for each other, so only one project is made.
        await transaction.execute(sql`select pg_advisory_xact_lock(hashtext(${input.planId}))`);

        // Step 1: reuse the plan's head-less project (a previous failed create), else make one.
        const { projectRow, threadId } = await this.findOrCreateProjectForPlan(transaction, input);

        // Step 2: code_generation first (the turn's foreign key points at it), then the create turn.
        const [codeGenerationRow] = await transaction
          .insert(codeGeneration)
          .values({
            id: input.codeGenerationId,
            jobId: input.jobId,
            planId: input.planId,
            userId: input.userId,
            status: 'queued',
            approvedAt: new Date(),
            projectId: projectRow.id,
            turnId: input.turnId,
          })
          .returning();

        await transaction.insert(turn).values({
          id: input.turnId,
          projectId: projectRow.id,
          threadId,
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
          threadId,
          turn: { id: input.turnId, jobId: input.jobId },
          codeGeneration: codeGenerationRow!,
        };
      });
    } catch (error) {
      // turn_one_active_per_project_idx: the project already has a queued or running turn.
      if (isUniqueViolation(error)) {
        throw new ConflictError(IN_PROGRESS_MESSAGE);
      }
      throw error;
    }
  }

  private async findOrCreateProjectForPlan(
    transaction: Transaction,
    input: { userId: string; planId: string; projectName: string; techStack: string }
  ) {
    const [reusable] = await transaction
      .select({
        id: project.id,
        name: project.name,
        techStack: project.techStack,
        headRevisionId: project.headRevisionId,
      })
      .from(project)
      .where(
        and(
          eq(project.originPlanId, input.planId),
          eq(project.userId, input.userId),
          isNull(project.headRevisionId),
          isNull(project.archivedAt)
        )
      )
      .limit(1);

    if (reusable) {
      const [oldestThread] = await transaction
        .select({ id: thread.id })
        .from(thread)
        .where(eq(thread.projectId, reusable.id))
        .orderBy(asc(thread.createdAt))
        .limit(1);
      const threadId = oldestThread?.id ?? (await this.insertMainThread(transaction, reusable.id));
      return { projectRow: reusable, threadId };
    }

    const projectRow = {
      id: randomUUID(),
      name: input.projectName,
      techStack: input.techStack,
      headRevisionId: null,
    };
    await transaction.insert(project).values({
      id: projectRow.id,
      userId: input.userId,
      name: projectRow.name,
      techStack: projectRow.techStack,
      originPlanId: input.planId,
    });
    const threadId = await this.insertMainThread(transaction, projectRow.id);
    return { projectRow, threadId };
  }

  private async insertMainThread(transaction: Transaction, projectId: string): Promise<string> {
    const threadId = randomUUID();
    await transaction.insert(thread).values({ id: threadId, projectId, title: 'Main' });
    return threadId;
  }

  async markGenerationStartFailed(input: {
    codeGenerationId: string;
    turnId: string;
    message: string;
  }): Promise<void> {
    const database = await this.database();
    const now = new Date();
    // One transaction: a failed row with a still-queued turn would block the project forever.
    await database.transaction(async (transaction) => {
      await transaction
        .update(codeGeneration)
        .set({ status: 'failed', errorMessage: input.message, completedAt: now, updatedAt: now })
        .where(eq(codeGeneration.id, input.codeGenerationId));
      await this.failTurnIfUnfinished(transaction, input.turnId, input.message);
    });
  }

  async findProjectHead(projectId: string): Promise<ProjectHead | null> {
    const database = await this.database();
    const [row] = await database
      .select({
        id: project.id,
        headRevisionId: project.headRevisionId,
        techStack: project.techStack,
        name: project.name,
      })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    return row ?? null;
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
  }): Promise<BackfillClaimResult> {
    const database = await this.database();

    try {
      // The new project and the claim on the row commit together: a loser of the claim must
      // leave no project behind, so its inserts roll back with the failed claim.
      return await database.transaction(async (transaction) => {
        // Step 1: project, Main thread and a running create turn.
        const projectId = randomUUID();
        await transaction.insert(project).values({
          id: projectId,
          userId: input.userId,
          name: input.projectName,
          techStack: input.techStack,
          originPlanId: input.planId,
        });
        const threadId = await this.insertMainThread(transaction, projectId);
        await transaction.insert(turn).values({
          id: input.turnId,
          projectId,
          threadId,
          userId: input.userId,
          kind: 'create',
          status: 'running',
          jobId: input.jobId,
          userMessage: input.prompt,
          planId: input.planId,
          codeGenerationId: input.codeGenerationId,
          startedAt: new Date(),
        });

        // Step 2: claim the row only while it is still unlinked.
        const claimed = await transaction
          .update(codeGeneration)
          .set({ projectId, turnId: input.turnId, updatedAt: new Date() })
          .where(
            and(eq(codeGeneration.id, input.codeGenerationId), isNull(codeGeneration.projectId))
          )
          .returning({ id: codeGeneration.id });

        if (claimed.length === 0) {
          throw new BackfillLostRaceError();
        }

        return { status: 'claimed' as const, projectId, threadId, turnId: input.turnId };
      });
    } catch (error) {
      if (!(error instanceof BackfillLostRaceError)) {
        throw error;
      }
      const [winner] = await database
        .select({ projectId: codeGeneration.projectId })
        .from(codeGeneration)
        .where(eq(codeGeneration.id, input.codeGenerationId))
        .limit(1);
      if (!winner?.projectId) {
        throw error;
      }
      return { status: 'already_linked', projectId: winner.projectId };
    }
  }

  async completeBackfillTurn(input: { turnId: string; resultRevisionId: string }): Promise<void> {
    const database = await this.database();
    const now = new Date();
    await database
      .update(turn)
      .set({
        status: 'completed',
        resultRevisionId: input.resultRevisionId,
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(turn.id, input.turnId), inArray(turn.status, UNFINISHED_TURN_STATUSES)));
  }

  async failBackfillTurn(input: { turnId: string; message: string }): Promise<void> {
    const database = await this.database();
    await this.failTurnIfUnfinished(database, input.turnId, input.message);
  }

  private async failTurnIfUnfinished(
    database: Database | Transaction,
    turnId: string,
    message: string
  ) {
    const now = new Date();
    await database
      .update(turn)
      .set({
        status: 'failed',
        failureReason: 'internal_error',
        errorMessage: message,
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(turn.id, turnId), inArray(turn.status, UNFINISHED_TURN_STATUSES)));
  }
}

export const generationStartRepository: GenerationStartRepository =
  new PostgresGenerationStartRepository();
