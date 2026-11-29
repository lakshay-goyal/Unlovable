import type { CodeGenerationSandboxControlTokenPayload } from '../../index';

export type Environment = Record<string, string | undefined>;
export type VerifySandboxControlToken = (
  token: string,
  expected: Pick<CodeGenerationSandboxControlTokenPayload, 'codeGenerationId'>,
  options?: { now?: Date; secret?: string }
) => CodeGenerationSandboxControlTokenPayload | null;
