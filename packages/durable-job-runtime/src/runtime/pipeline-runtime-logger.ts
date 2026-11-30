// The package-level logger used by the queue producer, the event stream and the lock.
//
// `@repo/service-integrations` depends on this package, so `logGenerationPipelineEvent` cannot be imported here. This
// function writes the same one-line JSON shape. The consumer does not use it: it logs through
// the `log` option its caller passes in. Fields are ids, counts and error messages only.

// The package-level logger used by the queue producer, the event stream and the lock.
//
// `@repo/service-integrations` depends on this package, so `logGenerationPipelineEvent` cannot be imported here. This
// function writes the same one-line JSON shape. The consumer does not use it: it logs through
// the `log` option its caller passes in. Fields are ids, counts and error messages only.
// The package-level logger used by the queue producer, the event stream and the lock.
//
// `@repo/service-integrations` depends on this package, so `logGenerationPipelineEvent` cannot be imported here. This
// function writes the same one-line JSON shape. The consumer does not use it: it logs through
// the `log` option its caller passes in. Fields are ids, counts and error messages only.
// The package-level logger used by the queue producer, the event stream and the lock.
//
// `@repo/service-integrations` depends on this package, so `logGenerationPipelineEvent` cannot be imported here. This
// function writes the same one-line JSON shape. The consumer does not use it: it logs through
// the `log` option its caller passes in. Fields are ids, counts and error messages only.
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

const consoleMethodForLevel = {
  debug: console.debug,
  info: console.info,
  warn: console.warn,
  error: console.error,
};

export const logPipelineRuntime: PipelineLogger = (level, stage, fields = {}) => {
  const fieldsWithValues: Record<string, string | number | boolean | null> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) fieldsWithValues[name] = value;
  }

  consoleMethodForLevel[level](
    JSON.stringify({
      scope: 'pipeline-runtime',
      stage,
      timestamp: new Date().toISOString(),
      ...fieldsWithValues,
    })
  );
};

/** The message of anything that was thrown, as a plain string for a log field. */
export function readErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
