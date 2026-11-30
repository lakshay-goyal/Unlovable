/**
 * Review 06 regression tests (F1, F2, F4) for `CreateGenerationJobProcessor`. Kept apart from the
 * frozen spec 06 test file.
 */
/**
 * Review 06 regression tests (F1, F2, F4) for `CreateGenerationJobProcessor`. Kept apart from the
 * frozen spec 06 test file.
 */
import { describe, expect, test } from 'bun:test';
import { buildFullAppFilesFromStarterAndGeneratedFiles } from 'code-generation-worker/src/features/code-generation/create/starter-app-files.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import {
  buildCreateJobPayload,
  createCreateJobTestSetup,
} from '../__test-helpers__/create-job-test-setup';
import { readCreateReplyFixture } from '../__test-helpers__/fixture-bolt-artifact-parser';
import { InMemoryCreateJobRepository } from '../__test-helpers__/in-memory-create-job-repository';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/shared-types';
import type { LlmStreamClient } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

/** Row repository whose next completed/failed write throws once, like a Postgres blip. */
class FlakyFinishCreateJobRepository extends InMemoryCreateJobRepository {
  failNextCompletedWrite = false;
  failNextFailedWrite = false;

  override async markCodeGenerationAsCompleted(codeGenerationId: string): Promise<boolean> {
    if (this.failNextCompletedWrite) {
      this.failNextCompletedWrite = false;
      throw new Error('connection reset while completing the code generation row');
    }
    return super.markCodeGenerationAsCompleted(codeGenerationId);
  }

  override async markCodeGenerationAsFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<boolean> {
    if (this.failNextFailedWrite) {
      this.failNextFailedWrite = false;
      throw new Error('connection reset while failing the code generation row');
    }
    return super.markCodeGenerationAsFailed(input);
  }
}

function setupWithFlakyRowRepository(input: Parameters<typeof createCreateJobTestSetup>[0] = {}) {
  const payload = input.payload ?? buildCreateJobPayload();
  const createJobRepository = new FlakyFinishCreateJobRepository();
  const setup = createCreateJobTestSetup({
    ...input,
    payload,
    overrides: { ...input.overrides, createJobRepository },
  });
  createJobRepository.addCodeGeneration(payload.codeGenerationId, 'queued');
  return {
    ...setup,
    createJobRepository,
    codeGenerationRow: () => createJobRepository.rows.get(payload.codeGenerationId) ?? null,
  };
}

function projectEventTypes(events: ProjectStreamEvent[]): string[] {
  return events.map((event) => event.type);
}

function legacyEventTypes(events: CodeGenerationStreamEvent[]): string[] {
  return events.map((event) => event.type);
}

describe('review 06 F1: the turn is the last durable write', () => {
  test('a row-completed write that throws once is finished by the retry: row and turn completed, completion events published, apply preview queued', async () => {
    const setup = setupWithFlakyRowRepository();
    const fixtureText = await readCreateReplyFixture('landing-page-create-reply');
    setup.llmStreamClient.scriptResult({ text: fixtureText });
    setup.llmStreamClient.scriptResult({ text: fixtureText });
    setup.createJobRepository.failNextCompletedWrite = true;

    await expect(setup.run()).rejects.toThrow('connection reset');
    await setup.run();

    expect(setup.codeGenerationRow()?.status).toBe('completed');
    expect(setup.turn()?.status).toBe('completed');
    expect(setup.turn()?.resultRevisionId).toBe('rev_1');
    const projectTypes = projectEventTypes(setup.projectEvents());
    expect(projectTypes).toContain('revision_committed');
    expect(projectTypes).toContain('turn_completed');
    expect(legacyEventTypes(setup.legacyEvents())).toContain('completed');
    expect(
      setup.previewJobQueue.enqueuedJobs.some(
        (job) => job.payload.kind === 'preview.ensure' && job.payload.revisionId === 'rev_1'
      )
    ).toBe(true);
  });

  test('a row-failed write that throws once is finished by the retry: row and turn failed, turn_failed and error published', async () => {
    const setup = setupWithFlakyRowRepository();
    setup.llmStreamClient.scriptError(new LlmCallFailedError('idle_timeout', 'no tokens'));
    setup.llmStreamClient.scriptError(new LlmCallFailedError('idle_timeout', 'no tokens'));
    setup.createJobRepository.failNextFailedWrite = true;

    await expect(setup.run()).rejects.toThrow('connection reset');
    await setup.run();

    expect(setup.codeGenerationRow()?.status).toBe('failed');
    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('llm_timeout');
    expect(projectEventTypes(setup.projectEvents())).toContain('turn_failed');
    expect(legacyEventTypes(setup.legacyEvents())).toContain('error');
  });
});

describe('review 06 F2: a turn that is no longer running is not announced as failed', () => {
  test('a turn completed by another attempt whose model call then fails publishes no turn_failed and no error', async () => {
    const setup = createCreateJobTestSetup({ turnStatus: 'running' });
    const otherAttemptCompletesThenTimeout: LlmStreamClient = {
      async streamChatCompletion() {
        await setup.turnRepository.markTurnAsCompleted({
          turnId: setup.payload.turnId,
          resultRevisionId: 'rev_1',
          assistantSummary: 'Pet adoption landing page',
          turnXmlKey: null,
        });
        throw new LlmCallFailedError('idle_timeout', 'no tokens');
      },
    };
    const racingSetup = createCreateJobTestSetup({
      overrides: {
        llmStreamClient: otherAttemptCompletesThenTimeout,
        turnRepository: setup.turnRepository,
        createJobRepository: setup.createJobRepository,
      },
    });

    await racingSetup.run();

    expect(setup.turn()?.status).toBe('completed');
    expect(projectEventTypes(racingSetup.projectEvents())).not.toContain('turn_failed');
    expect(legacyEventTypes(racingSetup.legacyEvents())).not.toContain('error');
  });

  test('a turn the reaper already failed whose model call then fails publishes no second turn_failed', async () => {
    const setup = createCreateJobTestSetup();
    const reaperThenTimeout: LlmStreamClient = {
      async streamChatCompletion() {
        await setup.turnRepository.markTurnAsFailed({
          turnId: setup.payload.turnId,
          reason: 'stale_job',
          message: 'The turn ran too long.',
        });
        throw new LlmCallFailedError('idle_timeout', 'no tokens');
      },
    };
    const racingSetup = createCreateJobTestSetup({
      overrides: {
        llmStreamClient: reaperThenTimeout,
        turnRepository: setup.turnRepository,
        createJobRepository: setup.createJobRepository,
      },
    });

    await racingSetup.run();

    expect(setup.turn()?.failureReason).toBe('stale_job');
    expect(projectEventTypes(racingSetup.projectEvents())).not.toContain('turn_failed');
    expect(legacyEventTypes(racingSetup.legacyEvents())).not.toContain('error');
  });
});

describe('review 06 F4: a missing starter is announced', () => {
  const buildWithoutStarter: typeof buildFullAppFilesFromStarterAndGeneratedFiles = async (
    input
  ) => {
    const built = await buildFullAppFilesFromStarterAndGeneratedFiles(input);
    return { ...built, starterFileCount: 0 };
  };

  function starterMissingLogs(events: CodeGenerationStreamEvent[]) {
    return events.filter(
      (event) => event.type === 'stage_log' && event.stage === 'starter.merge.starter_missing'
    );
  }

  test('a reactjs job whose starter is missing publishes one warn starter_missing stage_log', async () => {
    const setup = createCreateJobTestSetup({
      overrides: { buildFullAppFiles: buildWithoutStarter },
    });
    setup.llmStreamClient.scriptResult({
      text: await readCreateReplyFixture('landing-page-create-reply'),
    });

    await setup.run();

    expect(starterMissingLogs(setup.legacyEvents())).toEqual([
      expect.objectContaining({
        type: 'stage_log',
        level: 'warn',
        stage: 'starter.merge.starter_missing',
        message: 'The starter project was not found, so the revision holds only generated files.',
        metadata: { techStack: 'reactjs' },
      }),
    ]);
  });

  test('a react-native job with no starter files publishes no starter_missing stage_log', async () => {
    const setup = createCreateJobTestSetup({
      payload: buildCreateJobPayload({ techStack: 'react-native' }),
      overrides: { buildFullAppFiles: buildWithoutStarter },
    });
    setup.llmStreamClient.scriptResult({
      text: await readCreateReplyFixture('landing-page-create-reply'),
    });

    await setup.run();

    expect(starterMissingLogs(setup.legacyEvents())).toEqual([]);
    expect(setup.turn()?.status).toBe('completed');
  });
});
