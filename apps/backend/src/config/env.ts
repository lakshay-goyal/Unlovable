export const env = {
  port: Number(process.env.PORT ?? 3002),
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  planOrchestratorUrl:
    process.env.PLAN_ORCHESTRATOR_URL ?? "http://localhost:3003",
  planOrchestratorWsUrl: process.env.PLAN_ORCHESTRATOR_WS_URL,
  codegenOrchestratorUrl:
    process.env.CODEGEN_ORCHESTRATOR_URL ?? "http://localhost:3004",
  codegenOrchestratorWsUrl: process.env.CODEGEN_ORCHESTRATOR_WS_URL,
  codegenerationControlUrl:
    process.env.CODEGENERATION_CONTROL_URL ?? "http://localhost:3005",
  codegenerationSandboxHeartbeatIntervalMs: Number(
    process.env.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS ?? 60_000,
  ),
  allowedOrigins: (
    process.env.BACKEND_ALLOWED_ORIGINS ??
    "http://localhost:3001,http://127.0.0.1:3001"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
