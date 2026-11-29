/**
 * Plan orchestrator entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the WebSocket server
 * (clients → upgrade) and the maintenance work (legacy list drain, stale-plan
 * reaper, dead-letter monitor). Jobs are no longer routed here: the backend
 * writes durable plan jobs straight to the plan job stream.
 */

import { assertRequiredSecretsArePresent } from '@repo/config/env';
import { logPlanProcess } from '@repo/config/plans';

import { eventSubscriber } from './event-subscriber';
import { startPlanMaintenance } from './maintenance/start-maintenance';
import { startServer } from './server';

import type { RunningMaintenance } from '@repo/types/planOrchestrator/maintenance/start-maintenance';

assertRequiredSecretsArePresent('plan-orchestrator');

// Null until the boot drain has finished; /health answers empty counts meanwhile.
let maintenance: RunningMaintenance | null = null;

void eventSubscriber.start();
startServer({ getDeadLetterCounts: () => maintenance?.getDeadLetterCounts() ?? {} });
maintenance = await startPlanMaintenance();

async function shutDown(signal: string): Promise<void> {
  logPlanProcess('info', 'orchestrator.shutdown', { signal });
  await maintenance?.stop();
  process.exit(0);
}

process.on('SIGTERM', () => void shutDown('SIGTERM'));
process.on('SIGINT', () => void shutDown('SIGINT'));
