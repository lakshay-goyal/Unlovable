import { DEFAULT_CODEGEN_STREAM_SECRET, DEFAULT_STREAM_TOKEN_SECRET } from '../constants/index';

/** Secret that signs plan stream tokens: override → PLAN_STREAM_TOKEN_SECRET → BETTER_AUTH_SECRET → dev default. */
export function getPlanStreamTokenSecret(override?: string): string {
  return (
    override ??
    process.env.PLAN_STREAM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    DEFAULT_STREAM_TOKEN_SECRET
  );
}

/** Secret that signs codegen tokens: override → CODEGEN_ → PLAN_STREAM_TOKEN_SECRET → BETTER_AUTH_SECRET → dev default. */
export function getCodegenStreamTokenSecret(override?: string): string {
  return (
    override ??
    process.env.CODEGEN_STREAM_TOKEN_SECRET ??
    process.env.PLAN_STREAM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    DEFAULT_CODEGEN_STREAM_SECRET
  );
}
