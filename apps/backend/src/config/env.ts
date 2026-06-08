import {
  DEFAULT_BACKEND_PORT,
  DEFAULT_REDIS_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
} from '@repo/config';

export const env = {
  port: Number(process.env.PORT ?? DEFAULT_BACKEND_PORT),
  redisUrl: process.env.REDIS_URL ?? DEFAULT_REDIS_URL,
  planOrchestratorUrl:
    process.env.PLAN_ORCHESTRATOR_URL ?? DEFAULT_PLAN_ORCHESTRATOR_URL,
  planOrchestratorWsUrl: process.env.PLAN_ORCHESTRATOR_WS_URL,
  codegenOrchestratorUrl:
    process.env.CODEGEN_ORCHESTRATOR_URL ?? DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  codegenOrchestratorWsUrl: process.env.CODEGEN_ORCHESTRATOR_WS_URL,
  codegenerationControlUrl:
    process.env.CODEGENERATION_CONTROL_URL ?? DEFAULT_CODEGENERATION_CONTROL_URL,
  codegenerationSandboxHeartbeatIntervalMs: Number(
    process.env.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS ??
      CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS
  ),
  allowedOrigins: (
    process.env.BACKEND_ALLOWED_ORIGINS ??
    DEFAULT_BACKEND_ALLOWED_ORIGINS.join(',')
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};
