/**
 * Code generation service entrypoint.
 *
 * Boots the two long-running pieces: the HTTP sandbox control plane (heartbeat /
 * stop) and the Redis queue worker loop that processes generation + restore jobs.
 */

import { startSandboxControlServer } from './features/codegen/sandbox-control-server';
import { startWorker } from './features/codegen/worker';

startSandboxControlServer();
void startWorker();
