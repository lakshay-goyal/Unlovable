// Built by spec 14 of feature 001-architecture-revamp; today every request passes.
import type { RequestHandler } from 'express';

export type RateLimitRuleName =
  | 'plans.create'
  | 'plans.approve'
  | 'turns.create'
  | 'revisions.revert'
  | 'preview.ensure'
  | 'preview.heartbeat'
  | 'codegen.restore';

export function rateLimitRequests(_ruleName: RateLimitRuleName): RequestHandler {
  return (_request, _response, next) => next();
}
