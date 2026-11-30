/**
 * Build-failure classification helpers. The preview build runs in an E2B sandbox
 * where a failure can be either a fixable code error (compile/type/import) or an
 * unfixable infra/resource problem (OOM, SIGKILL, lost sandbox). The repair loop
 * in `SandboxPreviewRunner` uses these to decide whether to re-prompt codegen.
 */

/**
 * Build-failure classification helpers. The preview build runs in an E2B sandbox
 * where a failure can be either a fixable code error (compile/type/import) or an
 * unfixable infra/resource problem (OOM, SIGKILL, lost sandbox). The repair loop
 * in `SandboxPreviewRunner` uses these to decide whether to re-prompt codegen.
 */
/**
 * Build-failure classification helpers. The preview build runs in an E2B sandbox
 * where a failure can be either a fixable code error (compile/type/import) or an
 * unfixable infra/resource problem (OOM, SIGKILL, lost sandbox). The repair loop
 * in `SandboxPreviewRunner` uses these to decide whether to re-prompt codegen.
 */
/**
 * Build-failure classification helpers. The preview build runs in an E2B sandbox
 * where a failure can be either a fixable code error (compile/type/import) or an
 * unfixable infra/resource problem (OOM, SIGKILL, lost sandbox). The repair loop
 * in `SandboxPreviewRunner` uses these to decide whether to re-prompt codegen.
 */
import { buildRepairErrorChars } from '@repo/utils/config/code-generation';

/** Flatten an e2b command failure (message + stderr/stdout) into one string. */
export function buildErrorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { message?: string; stderr?: string; stdout?: string };
    const text = [e.message, e.stderr, e.stdout].filter(Boolean).join('\n').trim();
    if (text) {
      return text.slice(-buildRepairErrorChars);
    }
  }
  return error instanceof Error ? error.message : 'Build failed.';
}

/**
 * True when a build failure is an infra/resource problem (OOM, SIGKILL, lost
 * sandbox), not a code error — re-prompting codegen cannot fix these.
 */
export function isUnfixableBuildError(message: string): boolean {
  return /signal:\s*killed|SIGKILL|Forced quit|out of memory|heap out of memory|JavaScript heap|\bKilled\b|Sandbox\s+\S+\s+not found/i.test(
    message
  );
}
