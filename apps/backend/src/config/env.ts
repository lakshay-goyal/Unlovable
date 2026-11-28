import {
  DEFAULT_BACKEND_PORT,
  DEFAULT_REDIS_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
  PREVIEW_HEARTBEAT_INTERVAL_MS,
  PREVIEW_PRESENCE_WINDOW_MS,
} from '@repo/config';
import { z } from 'zod';

const DEFAULT_MAX_ACTIVE_GENERATIONS_PER_USER = 2;

/** A positive whole number; a blank value means "use the default". */
function positiveIntegerFromEnvironment(variableName: string, defaultValue: number): number {
  const raw = process.env[variableName]?.trim();
  if (!raw) return defaultValue;

  const result = z.coerce.number().int().min(1).safeParse(raw);
  if (!result.success) {
    throw new Error(
      `Invalid environment variable ${variableName}="${raw}": expected a whole number of at least 1.`
    );
  }
  return result.data;
}

export const env = {
  port: Number(process.env.PORT ?? DEFAULT_BACKEND_PORT),
  redisUrl: process.env.REDIS_URL ?? DEFAULT_REDIS_URL,
  planOrchestratorUrl: process.env.PLAN_ORCHESTRATOR_URL ?? DEFAULT_PLAN_ORCHESTRATOR_URL,
  planOrchestratorWsUrl: process.env.PLAN_ORCHESTRATOR_WS_URL,
  codegenOrchestratorUrl: process.env.CODEGEN_ORCHESTRATOR_URL ?? DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  codegenOrchestratorWsUrl: process.env.CODEGEN_ORCHESTRATOR_WS_URL,
  codegenerationControlUrl:
    process.env.CODEGENERATION_CONTROL_URL ?? DEFAULT_CODEGENERATION_CONTROL_URL,
  codegenerationControlPublicUrl:
    process.env.CODEGENERATION_CONTROL_PUBLIC_URL ??
    process.env.CODEGENERATION_CONTROL_URL ??
    DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
  codegenerationSandboxHeartbeatIntervalMs: Number(
    process.env.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS ??
      CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS
  ),
  allowedOrigins: (process.env.BACKEND_ALLOWED_ORIGINS ?? DEFAULT_BACKEND_ALLOWED_ORIGINS.join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  previewHeartbeatIntervalMs: positiveIntegerFromEnvironment(
    'PREVIEW_HEARTBEAT_INTERVAL_MS',
    PREVIEW_HEARTBEAT_INTERVAL_MS
  ),
  previewPresenceWindowMs: positiveIntegerFromEnvironment(
    'PREVIEW_PRESENCE_WINDOW_MS',
    PREVIEW_PRESENCE_WINDOW_MS
  ),
  maxActiveGenerationsPerUser: positiveIntegerFromEnvironment(
    'MAX_ACTIVE_GENERATIONS_PER_USER',
    DEFAULT_MAX_ACTIVE_GENERATIONS_PER_USER
  ),
};
