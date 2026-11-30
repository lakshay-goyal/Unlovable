'use client';
import { useEffect } from 'react';

import { CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS as DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS } from '@repo/utils/constants/network/timeouts';

import type {
  CodeGeneration,
  CodeGenerationSandboxControl,
  CodeGenerationSandboxStatus,
} from '@repo/shared-types';
import type { RefObject } from 'react';
export function useLegacySandboxHeartbeat({
  codeGeneration,
  projectId,
  sandboxControl,
  sandboxId,
  sandboxStatusRef,
}: {
  codeGeneration: CodeGeneration | null;
  projectId: string | null;
  sandboxControl: CodeGenerationSandboxControl | null;
  sandboxId: string | null;
  sandboxStatusRef: RefObject<CodeGenerationSandboxStatus | null>;
}) {
  const codeGenerationId = codeGeneration?.id;

  useEffect(() => {
    // Project generations heartbeat the backend through useProjectPreviewPresence.
    if (!codeGenerationId || !sandboxId || !sandboxControl?.url || projectId) {
      return;
    }

    const heartbeatUrl = new URL('/sandbox/heartbeat', sandboxControl.url);
    heartbeatUrl.searchParams.set('codeGenerationId', codeGenerationId);
    const heartbeatIntervalMs =
      sandboxControl.heartbeatIntervalMs || DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS;

    async function sendHeartbeat() {
      if (sandboxStatusRef.current === 'stopped') {
        return;
      }

      await fetch(heartbeatUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sandboxControl?.token ?? ''}`,
        },
        keepalive: true,
      }).catch(() => null);
    }

    // The sandbox is intentionally not stopped on unmount or pagehide: in-app
    // navigation and refreshes keep the session window alive. Once heartbeats
    // stop, E2B reaps the sandbox after its heartbeat timeout.
    void sendHeartbeat();
    const interval = window.setInterval(() => void sendHeartbeat(), heartbeatIntervalMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [codeGenerationId, projectId, sandboxControl, sandboxId, sandboxStatusRef]);
}
