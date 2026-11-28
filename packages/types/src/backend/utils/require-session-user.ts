import type { Request } from 'express';

export type SessionReader = (request: Request) => Promise<unknown>;
