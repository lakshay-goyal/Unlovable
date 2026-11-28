export type CodegenJobConsumerHandle = {
  start(): Promise<void>;
  stop(): Promise<void>;
};
