export type PlanLogLevel = 'debug' | 'info' | 'warn' | 'error';

export type PlanLogFields = Record<string, string | number | boolean | null | undefined>;

export type PlanProcessLogger = (
  level: PlanLogLevel,
  stage: string,
  fields?: PlanLogFields
) => void;
