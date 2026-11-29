import type { Request } from 'express';
import type { ZodError, infer as zodInfer, ZodType } from 'zod/v3';

export type ValidationSource = 'body' | 'query' | 'params';

export type ValidationIssue = ZodError['issues'][number];

export type ValidatedRequest<T extends ZodType> = Request<zodInfer<T>, unknown, zodInfer<T>>;
