import type {
  PlanLogFields,
  PlanLogLevel,
} from '@repo/shared-types/service-integrations/plans/logger';

const loggers = {
  debug: console.debug,
  info: console.info,
  warn: console.warn,
  error: console.error,
} satisfies Record<PlanLogLevel, typeof console.info>;

/** Writes structured generation logs, omitting undefined fields and preserving the established log scope. */
export function logGenerationPipelineEvent(
  level: PlanLogLevel,
  stage: string,
  fields: PlanLogFields = {}
) {
  const cleanFields = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  );

  loggers[level](
    JSON.stringify({
      scope: 'plan-generation',
      stage,
      timestamp: new Date().toISOString(),
      ...cleanFields,
    })
  );
}
