import { z } from 'zod';

/**
 * Validated configuration for the codeGeneration service (feature 001-architecture-revamp).
 * A bad value throws at boot with the variable name.
 */

const allowedRoles = ['codegen', 'preview', 'presence'] as const;
type ServiceRole = (typeof allowedRoles)[number];

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function positiveInteger(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(defaultValue));
}

function positiveNumber(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().positive().default(defaultValue));
}

function optionalText() {
  return z.preprocess(blankAsUnset, z.string().optional());
}

const strictBoolean = z.preprocess(
  blankAsUnset,
  z
    .enum(['true', 'false', '1', '0'], { message: 'must be one of true, false, 1, 0' })
    .default('true')
    .transform((value) => value === 'true' || value === '1')
);

const roleList = z.preprocess(
  blankAsUnset,
  z
    .string()
    .default(allowedRoles.join(','))
    .transform((value, context) => {
      const roles = value
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean);
      const allowedRoleList = allowedRoles.join(', ');
      if (roles.length === 0) {
        context.addIssue({
          code: 'custom',
          message: `must list at least one of ${allowedRoleList}`,
        });
        return z.NEVER;
      }
      const unknownRoles = roles.filter((role) => !allowedRoles.includes(role as ServiceRole));
      if (unknownRoles.length > 0) {
        context.addIssue({
          code: 'custom',
          message: `unknown role "${unknownRoles.join(', ')}"; allowed roles are ${allowedRoleList}`,
        });
        return z.NEVER;
      }
      return roles as ServiceRole[];
    })
);

const environmentSchema = z.object({
  REDIS_URL: z.preprocess(blankAsUnset, z.string().default('redis://localhost:6379')),
  CODEGENERATION_ROLES: roleList,
  CODEGEN_WORKER_CONCURRENCY: positiveInteger(4),
  PREVIEW_WORKER_CONCURRENCY: positiveInteger(3),
  JOB_MAX_ATTEMPTS: positiveInteger(3),
  JOB_LEASE_EXTEND_INTERVAL_MS: positiveInteger(30_000),
  JOB_RECLAIM_IDLE_MS: positiveInteger(120_000),
  JOB_BLOCK_TIMEOUT_MS: positiveInteger(5_000),
  OPENROUTER_API_KEY: optionalText(),
  OPENROUTER_CODEGEN_MODEL: z.preprocess(blankAsUnset, z.string().default('moonshotai/kimi-k2.5')),
  OPENROUTER_EDIT_MODEL: optionalText(),
  OPENROUTER_FALLBACK_MODEL: optionalText(),
  OPENROUTER_SITE_URL: z.preprocess(blankAsUnset, z.string().default('https://unlovable.local')),
  OPENROUTER_SITE_NAME: z.preprocess(blankAsUnset, z.string().default('Unlovable')),
  OPENROUTER_CODEGEN_TEMPERATURE: z.preprocess(
    blankAsUnset,
    z.coerce.number().min(0).max(2).default(0.2)
  ),
  LLM_IDLE_TIMEOUT_MS: positiveInteger(60_000),
  LLM_TOTAL_TIMEOUT_MS: positiveInteger(600_000),
  LLM_MAX_CONTINUATIONS: z.preprocess(blankAsUnset, z.coerce.number().int().min(0).default(2)),
  LLM_LEDGER_TIMEOUT_MS: positiveInteger(2_000),
  CODEGEN_COMPONENT_LIBRARY_MAX_CHARACTERS: positiveInteger(120_000),
  EDIT_CONTEXT_MAX_CHARACTERS: positiveInteger(60_000),
  EDIT_FUZZY_MINIMUM_SIMILARITY: z.preprocess(
    blankAsUnset,
    z.coerce.number().min(0).max(1).default(0.9)
  ),
  EDIT_THREAD_HISTORY_TURNS: z.preprocess(blankAsUnset, z.coerce.number().int().min(0).default(6)),
  PREVIEW_SANDBOX_IDLE_TIMEOUT_MS: positiveInteger(300_000),
  PREVIEW_KEEPALIVE_INTERVAL_MS: positiveInteger(30_000),
  PREVIEW_PRESENCE_WINDOW_MS: positiveInteger(90_000),
  PREVIEW_PAUSED_KILL_AFTER_MS: positiveInteger(86_400_000),
  PREVIEW_LOCK_TTL_MS: positiveInteger(180_000),
  PREVIEW_MAX_REPAIR_ATTEMPTS: z.preprocess(
    blankAsUnset,
    z.coerce.number().int().min(0).default(2)
  ),
  PREVIEW_INSTALL_TIMEOUT_MS: positiveInteger(180_000),
  PREVIEW_PROBE_TIMEOUT_MS: positiveInteger(120_000),
  E2B_SECURE: strictBoolean,
});

/** Reads and validates the service environment; throws naming every invalid variable. */
export function readServiceConfiguration(
  environment: Record<string, string | undefined> = process.env
) {
  const result = environmentSchema.safeParse(environment);

  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid codeGeneration configuration. ${problems}`);
  }

  const values = result.data;
  return {
    redisUrl: values.REDIS_URL,
    roles: values.CODEGENERATION_ROLES,
    codegenWorkerConcurrency: values.CODEGEN_WORKER_CONCURRENCY,
    previewWorkerConcurrency: values.PREVIEW_WORKER_CONCURRENCY,
    jobMaxAttempts: values.JOB_MAX_ATTEMPTS,
    jobLeaseExtendIntervalMs: values.JOB_LEASE_EXTEND_INTERVAL_MS,
    jobReclaimIdleMs: values.JOB_RECLAIM_IDLE_MS,
    jobBlockTimeoutMs: values.JOB_BLOCK_TIMEOUT_MS,
    openRouterApiKey: values.OPENROUTER_API_KEY ?? null,
    codegenModel: values.OPENROUTER_CODEGEN_MODEL,
    editModel: values.OPENROUTER_EDIT_MODEL ?? values.OPENROUTER_CODEGEN_MODEL,
    fallbackModel: values.OPENROUTER_FALLBACK_MODEL ?? null,
    codegenTemperature: values.OPENROUTER_CODEGEN_TEMPERATURE,
    openRouterSiteUrl: values.OPENROUTER_SITE_URL,
    openRouterSiteName: values.OPENROUTER_SITE_NAME,
    llmIdleTimeoutMs: values.LLM_IDLE_TIMEOUT_MS,
    llmTotalTimeoutMs: values.LLM_TOTAL_TIMEOUT_MS,
    llmMaxContinuations: values.LLM_MAX_CONTINUATIONS,
    llmLedgerTimeoutMs: values.LLM_LEDGER_TIMEOUT_MS,
    codegenComponentLibraryMaxCharacters: values.CODEGEN_COMPONENT_LIBRARY_MAX_CHARACTERS,
    editContextMaxCharacters: values.EDIT_CONTEXT_MAX_CHARACTERS,
    editFuzzyMinimumSimilarity: values.EDIT_FUZZY_MINIMUM_SIMILARITY,
    editThreadHistoryTurns: values.EDIT_THREAD_HISTORY_TURNS,
    previewSandboxIdleTimeoutMs: values.PREVIEW_SANDBOX_IDLE_TIMEOUT_MS,
    previewKeepAliveIntervalMs: values.PREVIEW_KEEPALIVE_INTERVAL_MS,
    previewPresenceWindowMs: values.PREVIEW_PRESENCE_WINDOW_MS,
    previewPausedKillAfterMs: values.PREVIEW_PAUSED_KILL_AFTER_MS,
    previewLockTtlMs: values.PREVIEW_LOCK_TTL_MS,
    previewMaxRepairAttempts: values.PREVIEW_MAX_REPAIR_ATTEMPTS,
    previewInstallTimeoutMs: values.PREVIEW_INSTALL_TIMEOUT_MS,
    previewProbeTimeoutMs: values.PREVIEW_PROBE_TIMEOUT_MS,
    e2bSecure: values.E2B_SECURE,
  };
}

export type ServiceConfiguration = ReturnType<typeof readServiceConfiguration>;

export const serviceConfiguration: ServiceConfiguration = readServiceConfiguration();
