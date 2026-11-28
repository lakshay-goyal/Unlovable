/**
 * Codegen orchestrator entrypoint.
 *
 * Starts the three pieces in order: the Redis event subscriber (worker → clients),
 * the request→worker queue router, and the WebSocket server (clients → upgrade).
 */

import { assertRequiredSecretsArePresent } from '@repo/config/env';

import { eventSubscriber } from './event-subscriber';
import { queueRouter } from './queue-router';
import { startServer } from './server';

assertRequiredSecretsArePresent('codegen-orchestrator');

void eventSubscriber.start();
void queueRouter.start();
startServer();
