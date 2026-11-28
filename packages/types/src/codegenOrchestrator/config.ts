import type { CodeGenerationStreamTokenPayload } from '../index';

/** Auth context attached to each upgraded WebSocket, taken from the stream token. */
export type WebSocketData = Pick<
  CodeGenerationStreamTokenPayload,
  'jobId' | 'codeGenerationId' | 'planId' | 'userId'
>;
