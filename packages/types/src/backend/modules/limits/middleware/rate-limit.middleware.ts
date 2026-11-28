import type { Request } from 'express';

export type RateLimitRuleName =
  | 'plans.create'
  | 'plans.approve'
  | 'turns.create'
  | 'revisions.revert'
  | 'preview.ensure'
  | 'preview.heartbeat'
  | 'codegen.restore';

export type GetAuthSession = (request: Request) => Promise<unknown>;
