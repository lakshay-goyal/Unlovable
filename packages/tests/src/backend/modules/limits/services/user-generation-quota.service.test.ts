import { ServiceUnavailableError, TooManyRequestsError } from 'backend/src/errors/api-error.ts';
import { createUserGenerationQuotaChecker } from 'backend/src/modules/limits/services/user-generation-quota.service.ts';
import { describe, expect, test } from 'bun:test';

import type { ActiveGenerationsRepository } from '@repo/shared-types/backend/modules/limits/repositories/active-generations.repository';

function repositoryReporting(activeGenerations: number): ActiveGenerationsRepository {
  return { countActiveGenerationsForUser: async () => activeGenerations };
}

describe('assertUserCanStartAnotherGeneration', () => {
  // TP14 (R9, E14)
  test('TP14 a user one below the maximum may start another generation', async () => {
    const assertUserCanStartAnotherGeneration = createUserGenerationQuotaChecker({
      activeGenerationsRepository: repositoryReporting(2),
      maximumActiveGenerationsPerUser: 3,
    });

    await expect(assertUserCanStartAnotherGeneration('user-1')).resolves.toBeUndefined();
  });

  test('TP14 a user at the maximum gets a 429 with the exact message and a 30 second retry', async () => {
    const assertUserCanStartAnotherGeneration = createUserGenerationQuotaChecker({
      activeGenerationsRepository: repositoryReporting(3),
      maximumActiveGenerationsPerUser: 3,
    });

    const error = await assertUserCanStartAnotherGeneration('user-1').catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(TooManyRequestsError);
    expect((error as TooManyRequestsError).message).toBe(
      'You already have 3 generations running. Wait for one to finish.'
    );
    expect((error as TooManyRequestsError).retryAfterSeconds).toBe(30);
  });

  // TP23 (R9) — a database failure becomes a typed 503 without leaking the raw pg message.
  test('TP23 a failing repository becomes a ServiceUnavailableError with the spec message', async () => {
    const assertUserCanStartAnotherGeneration = createUserGenerationQuotaChecker({
      activeGenerationsRepository: {
        countActiveGenerationsForUser: async () => {
          throw new Error('relation "turn" does not exist');
        },
      },
      maximumActiveGenerationsPerUser: 3,
    });

    const error = await assertUserCanStartAnotherGeneration('user-1').catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as ServiceUnavailableError).statusCode).toBe(503);
    expect((error as ServiceUnavailableError).message).toBe(
      'Could not check your running generations. Please try again.'
    );
  });
});
