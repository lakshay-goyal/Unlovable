/**
 * Plan events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the WebSocket server
 * (clients → upgrade) and the maintenance work (legacy list drain, stale-plan
 * reaper, dead-letter monitor). Jobs are no longer routed here: the backend
 * writes durable plan jobs straight to the plan job stream.
 */

/**
 * Plan events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the WebSocket server
 * (clients → upgrade) and the maintenance work (legacy list drain, stale-plan
 * reaper, dead-letter monitor). Jobs are no longer routed here: the backend
 * writes durable plan jobs straight to the plan job stream.
 */
/**
 * Plan events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the WebSocket server
 * (clients → upgrade) and the maintenance work (legacy list drain, stale-plan
 * reaper, dead-letter monitor). Jobs are no longer routed here: the backend
 * writes durable plan jobs straight to the plan job stream.
 */
/**
 * Plan events gateway entrypoint.
 *
 * Starts the Redis event subscriber (worker → clients), the WebSocket server
 * (clients → upgrade) and the maintenance work (legacy list drain, stale-plan
 * reaper, dead-letter monitor). Jobs are no longer routed here: the backend
 * writes durable plan jobs straight to the plan job stream.
 */
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { assertRequiredSecretsArePresent } from '@repo/utils/env/secrets/required-secrets';

import { startPlanEventsWebSocketServer } from './generation-events-websocket-server';
import { startPlanGatewayMaintenance } from './maintenance/start-gateway-maintenance';
import { planWorkerEventSubscriber } from './worker-events-redis-subscriber';

import type { RunningMaintenance } from '@repo/shared-types/plan-events-gateway/maintenance/start-gateway-maintenance';

assertRequiredSecretsArePresent('plan-orchestrator');

// Null until the boot drain has finished; /health answers empty counts meanwhile.
let maintenance: RunningMaintenance | null = null;

void planWorkerEventSubscriber.start();
startPlanEventsWebSocketServer({
  getDeadLetterCounts: () => maintenance?.getDeadLetterCounts() ?? {},
});
maintenance = await startPlanGatewayMaintenance();

async function shutDown(signal: string): Promise<void> {
  logGenerationPipelineEvent('info', 'orchestrator.shutdown', { signal });
  await maintenance?.stop();
  process.exit(0);
}

process.on('SIGTERM', () => void shutDown('SIGTERM'));
process.on('SIGINT', () => void shutDown('SIGINT'));
