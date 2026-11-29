import type { CodeGenerationSandboxControlTokenPayload } from '../../index';

export type VerifySandboxControlToken = (
  token: string,
  expected: Pick<CodeGenerationSandboxControlTokenPayload, 'codeGenerationId'>,
  options?: { now?: Date; secret?: string }
) => CodeGenerationSandboxControlTokenPayload | null;
