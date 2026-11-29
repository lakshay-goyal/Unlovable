/**
 * Codegen orchestrator entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the maintenance work
 * (legacy list drain, stale-row reaper, dead-letter monitor) and the WebSocket
 * server (clients → upgrade). Jobs are no longer routed here: the backend writes
 * durable jobs straight to the job streams.
 */

import { assertRequiredSecretsArePresent } from '@repo/config/env';
import { logPlanProcess } from '@repo/config/plans';

import { eventSubscriber } from './event-subscriber';
import { startCodegenMaintenance } from './maintenance/start-maintenance';
import { startServer } from './server';

import type { RunningMaintenance } from '@repo/types/codegenOrchestrator/maintenance/start-maintenance';

assertRequiredSecretsArePresent('codegen-orchestrator');

// Null until the boot drain has finished; /health answers empty counts meanwhile.
let maintenance: RunningMaintenance | null = null;

void eventSubscriber.start();
startServer({ getDeadLetterCounts: () => maintenance?.getDeadLetterCounts() ?? {} });
maintenance = await startCodegenMaintenance();

async function shutDown(signal: string): Promise<void> {
  logPlanProcess('info', 'codegen.orchestrator.shutdown', { signal });
  await maintenance?.stop();
  process.exit(0);
}

process.on('SIGTERM', () => void shutDown('SIGTERM'));
process.on('SIGINT', () => void shutDown('SIGINT'));
