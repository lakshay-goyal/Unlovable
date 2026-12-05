import { z } from 'zod/v3';

import { PLAN_PROMPT_MAX_CHARACTERS, buildModes, techStacks } from '@repo/shared-types';

const TechStackSchema = z.enum(techStacks, {
  errorMap: () => ({
    message: 'Invalid tech stack. Must be one of: nextjs, reactjs, react-native',
  }),
});

const BuildModeSchema = z.enum(buildModes, {
  errorMap: () => ({ message: 'Invalid mode. Must be one of: plan, build' }),
});

export const CreatePlanSchema = z.object({
  prompt: z
    .string({
      required_error: 'Prompt is required.',
      invalid_type_error: 'Prompt must be a string.',
    })
    .min(1, 'Prompt cannot be empty.')
    .max(
      PLAN_PROMPT_MAX_CHARACTERS,
      `Prompt must be at most ${PLAN_PROMPT_MAX_CHARACTERS} characters.`
    ),
  techStack: TechStackSchema,
  mode: BuildModeSchema,
});

export const PlanIdParamSchema = z.object({
  id: z
    .string({
      required_error: 'Plan ID is required.',
      invalid_type_error: 'Plan ID must be a string.',
    })
    .uuid('Invalid Plan ID format. Must be a valid UUID.'),
});

export const CodeGenerationIdParamSchema = z.object({
  id: z
    .string({
      required_error: 'Code generation ID is required.',
      invalid_type_error: 'Code generation ID must be a string.',
    })
    .uuid('Invalid Code Generation ID format. Must be a valid UUID.'),
});

/** `?lastEventId=` resumes the SSE stream after that Redis stream entry id (`<ms>-<seq>`). */
export const CodeGenerationEventsQuerySchema = z.object({
  lastEventId: z
    .string()
    .regex(/^\d+-\d+$/, 'lastEventId must be a stream entry id like 1700000000000-0.')
    .optional(),
});

export type CreatePlanInput = z.infer<typeof CreatePlanSchema>;
export type PlanIdParam = z.infer<typeof PlanIdParamSchema>;
export type CodeGenerationIdParam = z.infer<typeof CodeGenerationIdParamSchema>;
