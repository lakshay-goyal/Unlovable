import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import pg from 'pg';

import { RevisionConflictError } from '@repo/project-revisions/src/revision-types.ts';
import { NotImplementedYetError } from '@repo/shared-types';

import type { NewRevisionValues } from '@repo/shared-types/project-revisions/repository/revision-repository';

// Integration test: needs `docker compose up -d postgres` and `db:migrate`. Skips when Postgres is unreachable.
const databaseUrl =
  process.env.DATABASE_URL?.replace('@postgres:5432', '@localhost:5434') ??
  'postgresql://unlovable:unlovable@localhost:5434/unlovable';

// @repo/database reads DATABASE_URL when it is first imported, so point it at the reachable database first.
process.env.DATABASE_URL = databaseUrl;

async function postgresIsReachable(): Promise<boolean> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** TP18 commits through the real snapshot codec, which spec 02 builds; until it lands it is a stub. */
async function realSnapshotCodecExists(): Promise<boolean> {
  const { serializeRevisionSnapshotXml } = await import('@repo/generated-artifact-xml');
  try {
    serializeRevisionSnapshotXml({
      projectId: 'p',
      revisionId: 'r',
      parentRevisionId: null,
      techStack: 'reactjs',
      title: 't',
      createdAt: new Date(0).toISOString(),
      files: [],
    });
    return true;
  } catch (error) {
    return !(error instanceof NotImplementedYetError);
  }
}

const reachable = await postgresIsReachable();
const codecExists = await realSnapshotCodecExists();

describe.skipIf(!reachable)('revision database step against Postgres', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const userId = randomUUID();
  const projectIds: string[] = [];
  const threadIdByProject = new Map<string, string>();

  async function createProject(): Promise<string> {
    const projectId = randomUUID();
    const threadId = randomUUID();
    projectIds.push(projectId);
    threadIdByProject.set(projectId, threadId);
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
    await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [threadId, projectId]);
    return projectId;
  }

  async function createCompletedTurn(projectId: string): Promise<string> {
    const turnId = randomUUID();
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message)
       values ($1, $2, $3, $4, 'edit', 'completed', $5, 'change it')`,
      [turnId, projectId, threadIdByProject.get(projectId), userId, randomUUID()]
    );
    return turnId;
  }

  function revisionValues(input: {
    projectId: string;
    turnId: string;
    parentRevisionId: string | null;
  }): NewRevisionValues {
    const id = randomUUID();
    return {
      id,
      projectId: input.projectId,
      parentRevisionId: input.parentRevisionId,
      turnId: input.turnId,
      source: input.parentRevisionId ? 'edit' : 'create',
      snapshotKey: `projects/${input.projectId}/revisions/${id}/snapshot.xml.gz`,
      manifestKey: `projects/${input.projectId}/revisions/${id}/manifest.json`,
      patchKey: input.parentRevisionId
        ? `projects/${input.projectId}/revisions/${id}/patch.diff`
        : null,
      sha256: 'a'.repeat(64),
      bytes: 10,
      fileCount: 1,
    };
  }

  async function readProjectHead(projectId: string): Promise<string | null> {
    const result = await pool.query<{ head_revision_id: string | null }>(
      `select head_revision_id from project where id = $1`,
      [projectId]
    );
    return result.rows[0]?.head_revision_id ?? null;
  }

  async function createRepository() {
    const schema = await import('@repo/database/schema');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { PostgresRevisionRepository } =
      await import('@repo/project-revisions/src/repository/revision-repository.ts');
    return new PostgresRevisionRepository(drizzle(pool, { schema }));
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Revision test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP17 (R6)
  test('TP17 revision numbers increase per project and HEAD follows each insert', async () => {
    const repository = await createRepository();
    const projectA = await createProject();
    const projectB = await createProject();

    const first = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({
        projectId: projectA,
        turnId: await createCompletedTurn(projectA),
        parentRevisionId: null,
      })
    );
    const second = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({
        projectId: projectA,
        turnId: await createCompletedTurn(projectA),
        parentRevisionId: first.revision.id,
      })
    );
    const otherProjectFirst = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({
        projectId: projectB,
        turnId: await createCompletedTurn(projectB),
        parentRevisionId: null,
      })
    );

    expect(first.status).toBe('inserted');
    expect(first.revision.number).toBe(1);
    expect(second.status).toBe('inserted');
    expect(second.revision.number).toBe(2);
    expect(otherProjectFirst.revision.number).toBe(1);
    expect(await readProjectHead(projectA)).toBe(second.revision.id);
    expect(await readProjectHead(projectB)).toBe(otherProjectFirst.revision.id);
    expect(
      await repository.findRevisionInProject({
        projectId: projectA,
        revisionId: second.revision.id,
      })
    ).toMatchObject({ id: second.revision.id, number: 2 });
    expect(
      await repository.findRevisionInProject({
        projectId: projectB,
        revisionId: second.revision.id,
      })
    ).toBeNull();
  });

  // TP17 (R7)
  test('TP17 a stale parent or a missing project is refused and HEAD stays put', async () => {
    const repository = await createRepository();
    const projectId = await createProject();
    const first = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({
        projectId,
        turnId: await createCompletedTurn(projectId),
        parentRevisionId: null,
      })
    );
    const staleTurnId = await createCompletedTurn(projectId);

    const staleAttempt = repository.insertRevisionAndMoveProjectHead(
      revisionValues({ projectId, turnId: staleTurnId, parentRevisionId: null })
    );
    const missingProjectAttempt = repository.insertRevisionAndMoveProjectHead(
      revisionValues({ projectId: randomUUID(), turnId: staleTurnId, parentRevisionId: null })
    );

    await expect(staleAttempt).rejects.toBeInstanceOf(RevisionConflictError);
    await expect(missingProjectAttempt).rejects.toThrow(
      'The project changed while this revision was being saved. Please try again.'
    );
    expect(await readProjectHead(projectId)).toBe(first.revision.id);
    expect(await repository.findRevisionByTurnId(staleTurnId)).toBeNull();
  });

  // TP17 (R8)
  test('TP17 a second insert for the same turn returns the existing revision', async () => {
    const repository = await createRepository();
    const projectId = await createProject();
    const turnId = await createCompletedTurn(projectId);
    const first = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({ projectId, turnId, parentRevisionId: null })
    );

    const duplicate = await repository.insertRevisionAndMoveProjectHead(
      revisionValues({ projectId, turnId, parentRevisionId: first.revision.id })
    );

    expect(duplicate.status).toBe('turn_already_committed');
    expect(duplicate.revision.id).toBe(first.revision.id);
    expect(await readProjectHead(projectId)).toBe(first.revision.id);
  });

  // TP18 (R14) — also needs the real snapshot codec from spec 02 (see decisions.md).
  test.skipIf(!codecExists)(
    'TP18 the environment factory with the local driver commits and loads a revision end to end',
    async () => {
      const localDirectory = await mkdtemp(path.join(tmpdir(), 'revisions-end-to-end-'));
      const savedEnvironment = { ...process.env };
      try {
        process.env.REVISION_STORAGE_DRIVER = 'local';
        process.env.LOCAL_REVISION_STORAGE_DIR = localDirectory;
        process.env.REVISION_S3_PREFIX = 'projects';
        const { createRevisionStoreFromEnvironment } =
          await import('@repo/project-revisions/src/commits/storage-backed-revision-store.ts');
        const projectId = await createProject();
        const turnId = await createCompletedTurn(projectId);
        const files = [
          { path: 'package.json', content: '{"name":"end-to-end"}' },
          { path: 'src/App.tsx', content: 'export const App = () => null;' },
        ];

        const store = createRevisionStoreFromEnvironment();
        const committed = await store.commitRevision({
          projectId,
          turnId,
          parentRevisionId: null,
          source: 'create',
          techStack: 'reactjs',
          title: 'End to end',
          files,
        });

        expect(committed.revisionNumber).toBe(1);
        expect(
          await store.loadRevisionFiles({ projectId, revisionId: committed.revisionId })
        ).toEqual(files);
        expect(await readProjectHead(projectId)).toBe(committed.revisionId);
      } finally {
        process.env = savedEnvironment;
        await rm(localDirectory, { recursive: true, force: true });
      }
    }
  );
});
