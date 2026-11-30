'use client';

import { useEffect, useRef, useState } from 'react';

import { HEARTBEAT_TICK_INTERVAL_MS } from '@repo/utils/constants/clients/web';

import {
  decideWhetherToSendHeartbeat,
  DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS,
  readNextHeartbeatDelay,
} from '../utils/preview-presence';

import type {
  EnsurePreviewResponseData,
  PreviewHeartbeatResponseData,
  PreviewSessionSummary,
} from '@repo/shared-types';
import type { UseProjectPreviewPresenceResult } from '@repo/shared-types/web/features/playground/hooks/use-project-preview-presence';

import { fetchBackend } from '@/shared/api/backend-api';

export function useProjectPreviewPresence(input: {
  projectId: string | null;
  onPreviewSummary: (summary: PreviewSessionSummary | null) => void;
}): UseProjectPreviewPresenceResult {
  const { projectId } = input;
  const [lastHeartbeat, setLastHeartbeat] = useState<PreviewHeartbeatResponseData | null>(null);
  const [heartbeatError, setHeartbeatError] = useState<string | null>(null);
  // Kept in a ref so a new callback on every render does not restart presence.
  const onPreviewSummaryRef = useRef(input.onPreviewSummary);

  useEffect(() => {
    onPreviewSummaryRef.current = input.onPreviewSummary;
  }, [input.onPreviewSummary]);

  useEffect(() => {
    if (!projectId) {
      return;
    }

    const previewPath = `/api/projects/${encodeURIComponent(projectId)}/preview`;
    let lastHeartbeatSentAtMs: number | null = null;
    let nextHeartbeatInMs = DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS;
    let stopped = false;

    // Opening the project asks the backend once to make sure its preview exists.
    void fetchBackend(previewPath, { method: 'POST' })
      .then(async (response) => {
        if (!response.ok) {
          if (!stopped) {
            setHeartbeatError(`Could not start the preview (HTTP ${response.status}).`);
          }
          return;
        }

        const body = (await response.json()) as { data?: EnsurePreviewResponseData };

        if (!stopped) {
          onPreviewSummaryRef.current(body.data?.preview ?? null);
        }
      })
      .catch(() => {
        if (!stopped) {
          setHeartbeatError('Could not start the preview (network error).');
        }
      });

    async function sendHeartbeat(): Promise<void> {
      try {
        const response = await fetchBackend(`${previewPath}/heartbeat`, { method: 'POST' });

        if (!response.ok) {
          if (!stopped) {
            setHeartbeatError(`Preview heartbeat failed (HTTP ${response.status}).`);
          }
          return;
        }

        const body = (await response.json()) as { data?: PreviewHeartbeatResponseData };
        const heartbeat = body.data ?? null;
        nextHeartbeatInMs = readNextHeartbeatDelay(heartbeat);

        if (!stopped) {
          setLastHeartbeat(heartbeat);
          setHeartbeatError(null);
          onPreviewSummaryRef.current(heartbeat?.preview ?? null);
        }
      } catch {
        if (!stopped) {
          setHeartbeatError('Preview heartbeat failed (network error).');
        }
      }
    }

    function tick(): void {
      const visibilityState = document.visibilityState === 'visible' ? 'visible' : 'hidden';
      const nowMs = Date.now();
      const shouldSend = decideWhetherToSendHeartbeat({
        visibilityState,
        lastHeartbeatSentAtMs,
        nowMs,
        nextHeartbeatInMs,
      });

      if (shouldSend) {
        lastHeartbeatSentAtMs = nowMs;
        void sendHeartbeat();
      }
    }

    // Coming back to the tab sends a heartbeat at once so a paused sandbox resumes.
    function handleVisibilityChange(): void {
      if (document.visibilityState === 'visible') {
        lastHeartbeatSentAtMs = null;
        tick();
      }
    }

    tick();
    const ticker = window.setInterval(tick, HEARTBEAT_TICK_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopped = true;
      window.clearInterval(ticker);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [projectId]);

  return { lastHeartbeat, heartbeatError };
}
