import type { CodegenJobPayload, PlanGenerateJobPayload, PreviewJobPayload } from '@repo/types';
import { z } from 'zod';

/** A job payload read from Redis does not match its contract; retrying cannot fix it. */
export class InvalidJobPayloadError extends Error {
  constructor(
    public readonly path: string,
    detail: string
  ) {
    super(`Job payload is invalid at "${path}": ${detail}`);
    this.name = 'InvalidJobPayloadError';
  }
}

const nonEmptyId = z.string().min(1);
const nullableId = z.string().min(1).nullable();
const techStack = z.enum(['nextjs', 'reactjs', 'react-native']);
const planMode = z.enum(['plan', 'build']);
const generatedPlan = z.object({
  title: z.string(),
  summary: z.string(),
  sections: z.array(z.unknown()),
});

const planGenerateJobSchema = z.object({
  kind: z.literal('plan.generate'),
  planId: nonEmptyId,
  userId: nonEmptyId,
  prompt: z.string(),
  techStack,
  mode: planMode,
  createdAt: z.string(),
});

const codegenCreateJobSchema = z.object({
  kind: z.literal('codegen.create'),
  projectId: nonEmptyId,
  threadId: nonEmptyId,
  turnId: nonEmptyId,
  codeGenerationId: nonEmptyId,
  planId: nonEmptyId,
  userId: nonEmptyId,
  prompt: z.string(),
  techStack,
  mode: planMode,
  generatedPlan,
  queryMeaning: z.object({}).nullable(),
});

const codegenEditJobSchema = z.object({
  kind: z.literal('codegen.edit'),
  projectId: nonEmptyId,
  threadId: nonEmptyId,
  turnId: nonEmptyId,
  userId: nonEmptyId,
  baseRevisionId: nonEmptyId,
  userMessage: z.string(),
  techStack,
});

const codegenRepairJobSchema = z.object({
  kind: z.literal('codegen.repair'),
  projectId: nonEmptyId,
  threadId: nonEmptyId,
  turnId: nonEmptyId,
  parentTurnId: nonEmptyId,
  userId: nonEmptyId,
  baseRevisionId: nonEmptyId,
  repairAttempt: z.number().int().min(1),
  errorText: z.string(),
  techStack,
});

const previewEnsureJobSchema = z.object({
  kind: z.literal('preview.ensure'),
  projectId: nonEmptyId,
  userId: nonEmptyId,
  revisionId: nullableId,
  triggeredByTurnId: nullableId,
  reason: z.enum([
    'warm_for_create',
    'revision_committed',
    'user_opened_project',
    'heartbeat_resume',
    'legacy_restore',
  ]),
});

const previewStopJobSchema = z.object({
  kind: z.literal('preview.stop'),
  projectId: nonEmptyId,
  userId: nonEmptyId,
  reason: z.enum(['user_requested', 'project_archived']),
});

const codegenJobSchema = z.discriminatedUnion('kind', [
  codegenCreateJobSchema,
  codegenEditJobSchema,
  codegenRepairJobSchema,
]);
const previewJobSchema = z.discriminatedUnion('kind', [
  previewEnsureJobSchema,
  previewStopJobSchema,
]);

/** Validates `raw` and returns it unchanged, so keys the schema does not list are kept. */
function parseJobPayload<TPayload>(schema: z.ZodType, raw: unknown): TPayload {
  const result = schema.safeParse(raw);

  if (!result.success) {
    const issue = result.error.issues[0];
    const issuePath = issue?.path.map(String).join('.') ?? '';
    // A discriminated union reports an unknown or missing "kind" at the root.
    const isKindProblem =
      issuePath === '' &&
      issue?.code === 'invalid_union' &&
      typeof raw === 'object' &&
      raw !== null;
    const path = issuePath || (isKindProblem ? 'kind' : '(payload)');
    throw new InvalidJobPayloadError(path, issue?.message ?? 'invalid value');
  }

  return raw as TPayload;
}

export function parsePlanJobPayload(raw: unknown): PlanGenerateJobPayload {
  return parseJobPayload<PlanGenerateJobPayload>(planGenerateJobSchema, raw);
}

export function parseCodegenJobPayload(raw: unknown): CodegenJobPayload {
  return parseJobPayload<CodegenJobPayload>(codegenJobSchema, raw);
}

export function parsePreviewJobPayload(raw: unknown): PreviewJobPayload {
  return parseJobPayload<PreviewJobPayload>(previewJobSchema, raw);
}
