/**
 * Queue and channel names for Redis messaging
 */

// Plan-related queues and channels
export const PLAN_REQUEST_QUEUE = 'plans:requests';
export const PLAN_WORKER_QUEUE = 'plans:workers';
export const PLAN_EVENTS_CHANNEL = 'plans:events';

// Codegen-related queues and channels
export const CODEGEN_REQUEST_QUEUE = 'codegen:requests';
export const CODEGEN_WORKER_QUEUE = 'codegen:workers';
export const CODEGEN_RESTORE_QUEUE = 'codegen:restore';
export const CODEGEN_EVENTS_CHANNEL = 'codegen:events';
