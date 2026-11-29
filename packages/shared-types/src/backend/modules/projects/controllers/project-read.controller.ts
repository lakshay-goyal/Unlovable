import type { Request } from 'express';

export type ReadSessionUserId = (request: Request) => Promise<string>;
