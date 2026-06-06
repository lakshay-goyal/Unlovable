export const env = {
  port: Number(process.env.PORT ?? 3002),
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  planOrchestratorUrl:
    process.env.PLAN_ORCHESTRATOR_URL ?? "http://localhost:3003",
  planOrchestratorWsUrl: process.env.PLAN_ORCHESTRATOR_WS_URL,
  codegenOrchestratorUrl:
    process.env.CODEGEN_ORCHESTRATOR_URL ?? "http://localhost:3004",
  codegenOrchestratorWsUrl: process.env.CODEGEN_ORCHESTRATOR_WS_URL,
  allowedOrigins: (
    process.env.BACKEND_ALLOWED_ORIGINS ??
    "http://localhost:3001,http://127.0.0.1:3001"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
