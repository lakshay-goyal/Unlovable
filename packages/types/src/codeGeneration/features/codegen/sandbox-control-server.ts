import type { ControlledCodeGenerationRow } from '../preview-presence/presence-session-repository';

export type LegacySandboxClient = {
  setTimeout(
    sandboxId: string,
    timeoutMs: number,
    options: { requestTimeoutMs: number }
  ): Promise<void>;
  kill(sandboxId: string, options: { requestTimeoutMs: number }): Promise<unknown>;
};

export type ProjectPreviewStatus = 'creating' | 'ready' | 'paused' | 'resuming' | 'none';

export type VerifiedControlRequest = { error: Response } | { record: ControlledCodeGenerationRow };
