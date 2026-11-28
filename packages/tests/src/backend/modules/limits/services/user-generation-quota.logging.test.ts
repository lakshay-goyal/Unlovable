import { describe, expect, test } from 'bun:test';

import { ServiceUnavailableError } from 'backend/src/errors/api-error.ts';
import { createUserGenerationQuotaChecker } from 'backend/src/modules/limits/services/user-generation-quota.service.ts';

type LogEntry = { level: string; stage: string; fields?: Record<string, unknown> };

describe('createUserGenerationQuotaChecker logging', () => {
  // F2: the database cause is logged for operators, the response stays generic.
  test('a failing count logs the user id and the database message, then answers 503', async () => {
    const logs: LogEntry[] = [];
    const assertUserCanStartAnotherGeneration = createUserGenerationQuotaChecker({
      activeGenerationsRepository: {
        countActiveGenerationsForUser: async () => {
          throw new Error('relation "turn" does not exist');
        },
      },
      maximumActiveGenerationsPerUser: 3,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
    });

    const error = await assertUserCanStartAnotherGeneration('user-7').catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as Error).message).toBe(
      'Could not check your running generations. Please try again.'
    );
    expect(logs).toEqual([
      {
        level: 'error',
        stage: 'backend.quota.count_failed',
        fields: { userId: 'user-7', error: 'relation "turn" does not exist' },
      },
    ]);
  });
});
