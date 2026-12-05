export type CodeGenerationSandboxStatus =
  | 'unsupported'
  | 'creating'
  | 'syncing'
  | 'installing'
  | 'building'
  | 'starting'
  | 'ready'
  | 'stopped'
  | 'failed';

export type CodeGenerationSandboxControl = {
  url: string;
  token: string;
  expiresAt: string;
  heartbeatIntervalMs: number;
};

export type CodeGenerationSandboxControlTokenPayload = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
  /** Token kind; optional only so tokens minted before it existed verify until they expire. */
  typ?: 'sandbox_control';
};
