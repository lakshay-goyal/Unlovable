/**
 * Worker entrypoint: boots the queue-processing loop. Importing this module for
 * its side effect starts the worker.
 */
import { startWorker } from './runtime';

export { startWorker } from './runtime';

void startWorker();
