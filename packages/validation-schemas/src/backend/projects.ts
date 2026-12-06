import { z } from 'zod/v3';

export const ProjectIdParamsSchema = z.object({
  projectId: z.string().uuid('Invalid project ID format. Must be a valid UUID.'),
});

export const ProjectRevisionParamsSchema = ProjectIdParamsSchema.extend({
  revisionId: z.string().uuid('Invalid revision ID format. Must be a valid UUID.'),
});

export const CreateTurnBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(4000, 'Message must be 4000 characters or fewer.'),
  threadId: z.string().uuid().optional(),
});

export const ListTurnsQuerySchema = z.object({
  threadId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  before: z.string().datetime().optional(),
  /** Turns older than this turn: the `nextBeforeTurnId` of the previous page. */
  beforeTurnId: z.string().uuid().optional(),
});

export const ListRevisionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const ProjectEventsQuerySchema = z.object({
  lastEventId: z
    .string()
    .regex(/^\d+-\d+$/)
    .optional(),
});

export type ProjectIdParams = z.infer<typeof ProjectIdParamsSchema>;
export type ProjectRevisionParams = z.infer<typeof ProjectRevisionParamsSchema>;
export type CreateTurnBody = z.infer<typeof CreateTurnBodySchema>;
export type ListTurnsQuery = z.infer<typeof ListTurnsQuerySchema>;
export type ListRevisionsQuery = z.infer<typeof ListRevisionsQuerySchema>;
export type ProjectEventsQuery = z.infer<typeof ProjectEventsQuerySchema>;
