import { parseCodegenConfig } from '@repo/utils/env/services/codegen-worker';

export { parseCodegenConfig } from '@repo/utils/env/services/codegen-worker';

const codegenConfig = parseCodegenConfig(process.env);

export const sandboxControlPort = codegenConfig.sandboxControlPort;
export const sandboxControlAllowedOrigins = codegenConfig.sandboxControlAllowedOrigins;

/**
 * Read from the parsed environment: `bun build` replaces a literal `process.env.NODE_ENV` with
 * "development" at build time, which made production use the dev sandbox templates.
 */
export const nodeEnvironment = codegenConfig.nodeEnvironment;

/** E2B template overrides; unset means the alias from `@repo/utils/constants/codegen`. */
export const e2bViteTemplate = codegenConfig.e2bViteTemplate;
export const e2bNextTemplate = codegenConfig.e2bNextTemplate;

/**
 * The OpenRouter key, read when a request is made (not at import) so a secret
 * rotated into the environment after boot is picked up, as before this config existed.
 * `getOpenRouterHeaders` throws when it is unset.
 */
export function readOpenRouterApiKey(
  environment: Record<string, string | undefined> = process.env
): string | null {
  const value = environment.OPENROUTER_API_KEY?.trim();
  return value ? value : null;
}
