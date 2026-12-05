import type { CodeGenerationSandboxStatus } from './sandbox.js';

export type CodeGenerationStreamEvent =
  | {
      type: 'queued';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'claimed';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'artifact_metadata';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      artifactId: string;
      title: string;
      createdAt: string;
    }
  | {
      type: 'xml_chunk';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'stage_log';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      stage: string;
      level: 'debug' | 'info' | 'warn' | 'error';
      message: string;
      metadata?: Record<string, string | number | boolean | null>;
      createdAt: string;
    }
  | {
      type: 'sandbox_status';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      status: CodeGenerationSandboxStatus;
      sandboxId?: string;
      template?: string;
      previewUrl?: string;
      port?: number;
      message: string;
      createdAt: string;
    }
  | {
      type: 'sandbox_ready';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      sandboxId: string;
      template: string;
      previewUrl: string;
      port: number;
      createdAt: string;
    }
  | {
      type: 'sandbox_error';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      sandboxId?: string;
      template?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'completed';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      filesCount: number;
      actionsCount: number;
      createdAt: string;
    }
  | {
      type: 'error';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'heartbeat';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      createdAt: string;
    };

export type CodeGenerationStreamTokenPayload = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
  /** Token kind; optional only so tokens minted before it existed verify until they expire. */
  typ?: 'codegen_stream';
};
