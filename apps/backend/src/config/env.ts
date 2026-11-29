import {
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
  DEFAULT_BACKEND_PORT,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_REDIS_URL,
  PREVIEW_HEARTBEAT_INTERVAL_MS,
  PREVIEW_PRESENCE_WINDOW_MS,
} from '@repo/service-integrations';
import { createBackendEnvironmentSchema } from '@repo/validation-schemas/environment/backend';

/**
 * Validated backend environment. A bad value throws at boot naming the variable;
 * a blank value counts as unset and uses the default.
 */

const backendEnvironmentSchema = createBackendEnvironmentSchema({
  DEFAULT_BACKEND_PORT,
  DEFAULT_REDIS_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
  PREVIEW_HEARTBEAT_INTERVAL_MS,
  PREVIEW_PRESENCE_WINDOW_MS,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
});

/** Reads and validates the backend environment; throws naming every invalid variable. */
export function parseBackendEnv(environment: Record<string, string | undefined>) {
  const result = backendEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => {
        const name = issue.path.join('.');
        return `${name}="${environment[name] ?? ''}": ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid backend environment. ${problems}`);
  }

  const values = result.data;
  return {
    port: values.PORT,
    redisUrl: values.REDIS_URL,
    planOrchestratorUrl: values.PLAN_ORCHESTRATOR_URL,
    planOrchestratorWsUrl: values.PLAN_ORCHESTRATOR_WS_URL,
    codegenOrchestratorUrl: values.CODEGEN_ORCHESTRATOR_URL,
    codegenOrchestratorWsUrl: values.CODEGEN_ORCHESTRATOR_WS_URL,
    codegenerationControlUrl:
      values.CODEGENERATION_CONTROL_URL ?? DEFAULT_CODEGENERATION_CONTROL_URL,
    codegenerationControlPublicUrl:
      values.CODEGENERATION_CONTROL_PUBLIC_URL ??
      values.CODEGENERATION_CONTROL_URL ??
      DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
    codegenerationSandboxHeartbeatIntervalMs: values.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
    allowedOrigins: values.BACKEND_ALLOWED_ORIGINS,
    previewHeartbeatIntervalMs: values.PREVIEW_HEARTBEAT_INTERVAL_MS,
    previewPresenceWindowMs: values.PREVIEW_PRESENCE_WINDOW_MS,
    maxActiveGenerationsPerUser: values.MAX_ACTIVE_GENERATIONS_PER_USER,
  };
}

export const env = parseBackendEnv(process.env);
