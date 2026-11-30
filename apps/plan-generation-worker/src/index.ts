/**
 * Plan generation service entrypoint: checks secrets, then starts the plan job consumer.
 */
/**
 * Plan generation service entrypoint: checks secrets, then starts the plan job consumer.
 */
import { stopAllLoops } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { assertRequiredSecretsArePresent } from '@repo/utils/env/secrets/required-secrets';

import {
  startPlanJobConsumer,
  stopPlanJobConsumer,
} from './features/plans/worker/plan-job-consumer';

assertRequiredSecretsArePresent('plangeneration');
void startPlanJobConsumer();

async function shutDown(signal: string) {
  logGenerationPipelineEvent('info', 'plans.service.shutdown', { signal });
  try {
    await stopAllLoops([{ name: 'plans', stop: stopPlanJobConsumer }], (loop, error) =>
      logGenerationPipelineEvent('error', 'plans.service.shutdown.failed', {
        signal,
        loop,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  } finally {
    process.exit(0);
  }
}

process.once('SIGTERM', () => void shutDown('SIGTERM'));
process.once('SIGINT', () => void shutDown('SIGINT'));
