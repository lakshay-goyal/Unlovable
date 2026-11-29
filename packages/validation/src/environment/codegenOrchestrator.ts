import { z } from 'zod';

/**
 * Zod-validated environment of the codegen orchestrator. Side-effect free so tests can parse
 * any environment; `config.ts` applies it to `process.env` at boot.
 */

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

const orchestratorEnvironmentSchema = z.object({
  CODEGEN_ORCHESTRATOR_PORT: z.preprocess(
    blankAsUnset,
    z.coerce.number().int().min(1).max(65_535).default(3004)
  ),
  REDIS_URL: z.preprocess(blankAsUnset, z.string().url().default('redis://localhost:6379')),
  REDIS_RETRY_MS: z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(2_000)),
});

/** Reads and validates the orchestrator environment; throws naming every invalid variable. */
export function parseCodegenOrchestratorConfig(environment: Record<string, string | undefined>) {
  const result = orchestratorEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid codegenOrchestrator configuration. ${problems}`);
  }
  const values = result.data;
  return {
    port: values.CODEGEN_ORCHESTRATOR_PORT,
    redisUrl: values.REDIS_URL,
    redisRetryMs: values.REDIS_RETRY_MS,
  };
}
