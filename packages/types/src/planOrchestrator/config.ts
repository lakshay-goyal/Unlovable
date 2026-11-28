import type { PlanStreamTokenPayload } from '../index';

/** Auth context attached to each upgraded WebSocket, taken from the stream token. */
export type WebSocketData = Pick<PlanStreamTokenPayload, 'jobId' | 'planId' | 'userId'>;
