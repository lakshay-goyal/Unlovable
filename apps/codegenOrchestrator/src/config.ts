/**
 * Orchestrator configuration + shared types.
 *
 * The orchestrator is a thin relay between the code generation worker and the
 * browser: it routes request jobs onto the worker queue and fans Redis stream
 * events out over WebSocket. Everything env-driven (port, Redis endpoint, retry
 * cadence) and the per-socket auth payload shape are defined here.
 */

import {
  type CodeGenerationStreamTokenPayload,
} from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';

/** Auth context attached to each upgraded WebSocket, taken from the stream token. */
export type WebSocketData = Pick<
  CodeGenerationStreamTokenPayload,
  'jobId' | 'codeGenerationId' | 'planId' | 'userId'
>;

export const port = Number(process.env.CODEGEN_ORCHESTRATOR_PORT ?? 3004);
export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
export const createRedisClient = () => redisJsonClient(redisUrl);
