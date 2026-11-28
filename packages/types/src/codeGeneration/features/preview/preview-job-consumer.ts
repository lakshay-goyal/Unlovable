/** What `startPreviewJobConsumer` needs from a consumer; tests pass a fake. */
export type PreviewJobConsumerHandle = { start(): Promise<void>; stop(): Promise<void> };
