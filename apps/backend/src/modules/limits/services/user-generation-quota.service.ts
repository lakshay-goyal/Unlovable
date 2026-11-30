import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { env } from '@repo/utils/config/backend';
import { QUOTA_RETRY_AFTER_SECONDS } from '@repo/utils/constants/services/backend';

import { ServiceUnavailableError, TooManyRequestsError } from '../../../errors/api-error';
import { PostgresActiveGenerationsRepository } from '../repositories/active-generations.repository';

import type { ActiveGenerationsRepository } from '@repo/shared-types/backend/modules/limits/repositories/active-generations.repository';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

export function createUserGenerationQuotaChecker(dependencies: {
  activeGenerationsRepository: ActiveGenerationsRepository;
  maximumActiveGenerationsPerUser: number;
  /** Tests pass a recording logger; production leaves it out (logGenerationPipelineEvent). */
  log?: PipelineLogger;
}): (userId: string) => Promise<void> {
  const log = dependencies.log ?? logGenerationPipelineEvent;
  return async (userId) => {
    let activeGenerations: number;
    try {
      activeGenerations =
        await dependencies.activeGenerationsRepository.countActiveGenerationsForUser(userId);
    } catch (error) {
      // The raw database message is logged for operators and stays out of the response.
      log('error', 'backend.quota.count_failed', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      throw new ServiceUnavailableError(
        'Could not check your running generations. Please try again.'
      );
    }

    if (activeGenerations >= dependencies.maximumActiveGenerationsPerUser) {
      throw new TooManyRequestsError(
        `You already have ${activeGenerations} generations running. Wait for one to finish.`,
        QUOTA_RETRY_AFTER_SECONDS
      );
    }
  };
}

const productionQuotaChecker = createUserGenerationQuotaChecker({
  activeGenerationsRepository: new PostgresActiveGenerationsRepository(),
  maximumActiveGenerationsPerUser: env.maxActiveGenerationsPerUser,
});

export async function assertUserCanStartAnotherGeneration(userId: string): Promise<void> {
  return productionQuotaChecker(userId);
}
