/**
 * Code generation events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the maintenance work
 * (legacy list drain, stale-row reaper, dead-letter monitor) and the WebSocket
 * server (clients → upgrade). Jobs are no longer routed here: the backend writes
 * durable jobs straight to the job streams.
 */

/**
 * Code generation events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the maintenance work
 * (legacy list drain, stale-row reaper, dead-letter monitor) and the WebSocket
 * server (clients → upgrade). Jobs are no longer routed here: the backend writes
 * durable jobs straight to the job streams.
 */
/**
 * Code generation events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the maintenance work
 * (legacy list drain, stale-row reaper, dead-letter monitor) and the WebSocket
 * server (clients → upgrade). Jobs are no longer routed here: the backend writes
 * durable jobs straight to the job streams.
 */
/**
 * Code generation events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the maintenance work
 * (legacy list drain, stale-row reaper, dead-letter monitor) and the WebSocket
 * server (clients → upgrade). Jobs are no longer routed here: the backend writes
 * durable jobs straight to the job streams.
 */
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { assertRequiredSecretsArePresent } from '@repo/utils/env/secrets/required-secrets';

import { startCodeGenerationEventsWebSocketServer } from './generation-events-websocket-server';
import { startCodeGenerationGatewayMaintenance } from './maintenance/start-gateway-maintenance';
import { codeGenerationWorkerEventSubscriber } from './worker-events-redis-subscriber';

import type { RunningMaintenance } from '@repo/shared-types/code-generation-events-gateway/maintenance/start-gateway-maintenance';

assertRequiredSecretsArePresent('codegen-orchestrator');

// Null until the boot drain has finished; /health answers empty counts meanwhile.
let maintenance: RunningMaintenance | null = null;

void codeGenerationWorkerEventSubscriber.start();
startCodeGenerationEventsWebSocketServer({
  getDeadLetterCounts: () => maintenance?.getDeadLetterCounts() ?? {},
});
maintenance = await startCodeGenerationGatewayMaintenance();

async function shutDown(signal: string): Promise<void> {
  logGenerationPipelineEvent('info', 'codegen.orchestrator.shutdown', { signal });
  await maintenance?.stop();
  process.exit(0);
}

process.on('SIGTERM', () => void shutDown('SIGTERM'));
process.on('SIGINT', () => void shutDown('SIGINT'));
