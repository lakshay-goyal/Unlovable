import { describe, expect, test } from 'bun:test';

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

describe('InMemoryTurnRepository', () => {
  // TP25 (R9)
  test('TP25 a repair turn is created queued with the automatic repair message', async () => {
    const repository = new InMemoryTurnRepository();

    const created = await repository.createRepairTurn(repairInput);

    expect(created).not.toBeNull();
    expect(created?.kind).toBe('repair');
    expect(created?.status).toBe('queued');
    expect(created?.repairAttempt).toBe(1);
    expect(created?.parentTurnId).toBe('turn-0');
    expect(created?.userMessage).toBe('Automatic repair: the preview failed to start.');
    expect(created?.jobId).toBeTruthy();
    expect(await repository.findTurnById(created!.id)).toEqual(created);
  });

  test('TP25 queued moves to running once; a second start reports already_running', async () => {
    const repository = new InMemoryTurnRepository();
    const created = await repository.createRepairTurn(repairInput);

    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('started');
    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('already_running');
    expect((await repository.findTurnById(created!.id))?.status).toBe('running');
  });

  test('TP25 completing a turn that is not running is refused', async () => {
    const repository = new InMemoryTurnRepository();
    const created = await repository.createRepairTurn(repairInput);
    const completion = {
      turnId: created!.id,
      resultRevisionId: 'rev-2',
      assistantSummary: 'Fixed it',
      turnXmlKey: null,
    };

    expect(await repository.markTurnAsCompleted(completion)).toBe(false);
    expect((await repository.findTurnById(created!.id))?.status).toBe('queued');

    await repository.markTurnAsRunningIfStillQueued(created!.id);
    expect(await repository.markTurnAsCompleted(completion)).toBe(true);
    const completed = await repository.findTurnById(created!.id);
    expect(completed?.status).toBe('completed');
    expect(completed?.resultRevisionId).toBe('rev-2');
    expect(completed?.assistantSummary).toBe('Fixed it');
    expect(await repository.markTurnAsCompleted(completion)).toBe(false);
  });

  test('TP25 a repair turn is not created while another turn of the project is active', async () => {
    const repository = new InMemoryTurnRepository();
    const first = await repository.createRepairTurn(repairInput);

    expect(await repository.createRepairTurn({ ...repairInput, repairAttempt: 2 })).toBeNull();
    expect(
      await repository.createRepairTurn({ ...repairInput, projectId: 'project-2' })
    ).not.toBeNull();

    await repository.markTurnAsRunningIfStillQueued(first!.id);
    await repository.markTurnAsFailed({
      turnId: first!.id,
      reason: 'internal_error',
      message: 'x',
    });
    expect(await repository.createRepairTurn({ ...repairInput, repairAttempt: 2 })).not.toBeNull();
  });

  // TP47 (R9) — edge cases from edge-case-finder
  test('TP47 an unknown turn is missing; a failed turn is already_finished', async () => {
    const repository = new InMemoryTurnRepository();
    const created = await repository.createRepairTurn(repairInput);

    expect(await repository.markTurnAsRunningIfStillQueued('no-such-turn')).toBe('missing');
    expect(await repository.findTurnById('no-such-turn')).toBeNull();

    expect(
      await repository.markTurnAsFailed({
        turnId: created!.id,
        reason: 'stale_job',
        message: 'old',
      })
    ).toBe(true);
    const failed = await repository.findTurnById(created!.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.failureReason).toBe('stale_job');
    expect(failed?.errorMessage).toBe('old');
    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('already_finished');
  });

  test('TP47 failing a completed turn returns false and leaves it completed', async () => {
    const repository = new InMemoryTurnRepository();
    const created = await repository.createRepairTurn(repairInput);
    await repository.markTurnAsRunningIfStillQueued(created!.id);
    await repository.markTurnAsCompleted({
      turnId: created!.id,
      resultRevisionId: 'rev-2',
      assistantSummary: null,
      turnXmlKey: null,
    });

    expect(
      await repository.markTurnAsFailed({
        turnId: created!.id,
        reason: 'internal_error',
        message: 'x',
      })
    ).toBe(false);
    expect((await repository.findTurnById(created!.id))?.status).toBe('completed');
  });

  test('TP47 recent turns for a thread come newest first, limited', async () => {
    const repository = new InMemoryTurnRepository();
    const ids: string[] = [];
    for (const attempt of [1, 2, 3]) {
      const created = await repository.createRepairTurn({ ...repairInput, repairAttempt: attempt });
      ids.push(created!.id);
      await repository.markTurnAsRunningIfStillQueued(created!.id);
      await repository.markTurnAsFailed({
        turnId: created!.id,
        reason: 'internal_error',
        message: 'x',
      });
    }

    const recent = await repository.listRecentTurnsForThread({ threadId: 'thread-1', limit: 2 });

    expect(recent.map((turn) => turn.repairAttempt)).toEqual([3, 2]);
  });
});
