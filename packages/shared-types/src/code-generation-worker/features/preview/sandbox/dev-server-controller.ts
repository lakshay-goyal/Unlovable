import type { CodegenPreviewTemplate } from '../../../../service-integrations/constants/codegen';

export type DevServerProbeVerdict = 'healthy' | 'up' | 'down';

export type PublishPreviewStageLog = (input: {
  level: 'warn' | 'debug';
  stage: string;
  message: string;
}) => Promise<void>;

export interface DevServerControllerContract {
  restartDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    previewHost: string;
  }): Promise<void>;
  probeDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    timeoutMs: number;
  }): Promise<DevServerProbeVerdict>;
  readStderrTail(): string;
}
