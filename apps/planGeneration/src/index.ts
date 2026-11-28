/**
 * Plan generation service entrypoint: checks secrets, then starts the plan job consumer.
 */
import { assertRequiredSecretsArePresent } from '@repo/config/env';
import { logPlanProcess } from '@repo/config/plans';
import { stopAllLoops } from '@repo/pipeline-runtime';

import {
  startPlanJobConsumer,
  stopPlanJobConsumer,
} from './features/plans/worker/plan-job-consumer';

assertRequiredSecretsArePresent('plangeneration');
void startPlanJobConsumer();

async function shutDown(signal: string) {
  logPlanProcess('info', 'plans.service.shutdown', { signal });
  try {
    await stopAllLoops([{ name: 'plans', stop: stopPlanJobConsumer }], (loop, error) =>
      logPlanProcess('error', 'plans.service.shutdown.failed', {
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
