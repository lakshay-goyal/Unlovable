import type { ZodError } from 'zod/v3';

export type ValidationSource = 'body' | 'query' | 'params';

export type ValidationIssue = ZodError['issues'][number];
