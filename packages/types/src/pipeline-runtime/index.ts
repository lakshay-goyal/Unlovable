export type PipelineLogLevel = 'debug' | 'info' | 'warn' | 'error';

export type PipelineLogger = (
  level: PipelineLogLevel,
  stage: string,
  fields?: Record<string, string | number | boolean | null | undefined>
) => void;

export type JsonQueueClient = {
  blockingPopJson<TValue>(queue: string, timeoutSeconds?: number): Promise<TValue | null>;
  pushJson<TValue>(queue: string, value: TValue): Promise<unknown>;
  publishJson<TValue>(channel: string, value: TValue): Promise<unknown>;
  subscribeJson<TValue>(
    channel: string,
    listener: (value: TValue, channel: string) => void | Promise<void>
  ): Promise<unknown>;
  disconnect(): unknown;
};
