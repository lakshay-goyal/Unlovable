import type { PreviewHeartbeatResponseData } from '../../../../projects';

export interface UseProjectPreviewPresenceResult {
  lastHeartbeat: PreviewHeartbeatResponseData | null;
  heartbeatError: string | null;
}
