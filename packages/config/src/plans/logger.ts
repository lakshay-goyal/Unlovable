export type PlanLogLevel = "debug" | "info" | "warn" | "error";

export type PlanLogFields = Record<
  string,
  string | number | boolean | null | undefined
>;

const loggers = {
  debug: console.debug,
  info: console.info,
  warn: console.warn,
  error: console.error,
} satisfies Record<PlanLogLevel, typeof console.info>;

export function logPlanProcess(
  level: PlanLogLevel,
  stage: string,
  fields: PlanLogFields = {},
) {
  const cleanFields = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );

  loggers[level](
    JSON.stringify({
      scope: "plan-generation",
      stage,
      timestamp: new Date().toISOString(),
      ...cleanFields,
    }),
  );
}
