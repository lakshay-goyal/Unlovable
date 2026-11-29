import { describe, expect, test } from 'bun:test';

import { FakeClock } from '../../durable-job-runtime/testing';

import { InMemoryTurnRepository } from './in-memory-turn-repository';

const repairInput = {
  projectId: 'project-1',
  threadId: 'thread-1',
  userId: 'user-1',
  parentTurnId: 'turn-0',
  baseRevisionId: 'rev-1',
  repairAttempt: 1,
  errorText: 'Module not found',
};

const start = new Date('2026-06-01T12:00:00.000Z');

describe('InMemoryTurnRepository with an injected clock', () => {
  test('a repair turn is stamped with the clock time, like Postgres now()', async () => {
    const clock = new FakeClock(start);
    const repository = new InMemoryTurnRepository(clock);

    const created = await repository.createRepairTurn(repairInput);

    expect(created?.createdAt).toEqual(start);
    expect(created?.updatedAt).toEqual(start);
    expect(created?.startedAt).toBeNull();
    expect(created?.completedAt).toBeNull();
  });

  test('a repair turn created after a seeded parent is listed before it', async () => {
    const clock = new FakeClock(start);
    const repository = new InMemoryTurnRepository(clock);
    const parent = await repository.createRepairTurn(repairInput);
    await repository.markTurnAsFailed({
      turnId: parent!.id,
      reason: 'internal_error',
      message: 'x',
    });
    // Seed a parent "today" by moving the existing row to the clock's current time.
    repository.turns.set(parent!.id, { ...parent!, status: 'failed', createdAt: clock.now() });
    clock.advanceByMilliseconds(5_000);

    const repair = await repository.createRepairTurn({ ...repairInput, repairAttempt: 2 });
    const recent = await repository.listRecentTurnsForThread({ threadId: 'thread-1', limit: 2 });

    expect(recent.map((turn) => turn.id)).toEqual([repair!.id, parent!.id]);
  });

  test('every status write stamps startedAt, completedAt and updatedAt from the clock', async () => {
    const clock = new FakeClock(start);
    const repository = new InMemoryTurnRepository(clock);
    const created = await repository.createRepairTurn(repairInput);

    clock.advanceByMilliseconds(1_000);
    await repository.markTurnAsRunningIfStillQueued(created!.id);
    const running = await repository.findTurnById(created!.id);
    expect(running?.startedAt).toEqual(new Date(start.getTime() + 1_000));
    expect(running?.updatedAt).toEqual(new Date(start.getTime() + 1_000));

    clock.advanceByMilliseconds(1_000);
    await repository.markTurnAsCompleted({
      turnId: created!.id,
      resultRevisionId: 'rev-2',
      assistantSummary: null,
      turnXmlKey: null,
    });
    const completed = await repository.findTurnById(created!.id);
    expect(completed?.completedAt).toEqual(new Date(start.getTime() + 2_000));
    expect(completed?.updatedAt).toEqual(new Date(start.getTime() + 2_000));
    expect(completed?.createdAt).toEqual(start);
  });

  test('failing a turn stamps completedAt and updatedAt from the clock', async () => {
    const clock = new FakeClock(start);
    const repository = new InMemoryTurnRepository(clock);
    const created = await repository.createRepairTurn(repairInput);

    clock.advanceByMilliseconds(3_000);
    await repository.markTurnAsFailed({ turnId: created!.id, reason: 'stale_job', message: 'old' });

    const failed = await repository.findTurnById(created!.id);
    expect(failed?.completedAt).toEqual(new Date(start.getTime() + 3_000));
    expect(failed?.updatedAt).toEqual(new Date(start.getTime() + 3_000));
  });

  test('turns created at the same clock reading list the newer insertion first', async () => {
    const clock = new FakeClock(start);
    const repository = new InMemoryTurnRepository(clock);
    const ids: string[] = [];
    for (const attempt of [1, 2, 3]) {
      const created = await repository.createRepairTurn({ ...repairInput, repairAttempt: attempt });
      ids.push(created!.id);
      await repository.markTurnAsFailed({
        turnId: created!.id,
        reason: 'internal_error',
        message: 'x',
      });
    }

    const recent = await repository.listRecentTurnsForThread({ threadId: 'thread-1', limit: 3 });

    expect(recent.map((turn) => turn.id)).toEqual([...ids].reverse());
    expect(recent.every((turn) => turn.createdAt.getTime() === start.getTime())).toBe(true);
  });
});
