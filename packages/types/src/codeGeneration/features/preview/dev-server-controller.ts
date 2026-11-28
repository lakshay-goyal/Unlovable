export type DevServerProbeVerdict = 'healthy' | 'up' | 'down';

export type PublishPreviewStageLog = (input: {
  level: 'warn' | 'debug';
  stage: string;
  message: string;
}) => Promise<void>;
