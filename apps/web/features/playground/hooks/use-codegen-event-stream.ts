'use client';

import { useEffect, useRef } from 'react';

import { advanceCodegenStatus, shouldConnectCodegenStream } from '../utils/codegen-stream';
import { createDebugEventId, logCodegenClient } from '../utils/debug-events';
import { parseLiveBoltXml } from '../utils/live-bolt-xml';

import type {
  CodeGeneration,
  CodeGenerationSandboxStatus,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/shared-types';
import type { CodegenDebugEvent } from '@repo/shared-types/web/features/playground/components/code-playground';
import type { RefObject, Dispatch, SetStateAction } from 'react';

import { getBackendUrl } from '@/shared/api/backend-api';
import { parseCodeGenerationStreamMessage } from '@/shared/stream/parse-stream-message';
export function useCodegenEventStream({
  applyGenerationXmlFiles,
  codeGeneration,
  effectiveJobId,
  liveXmlRef,
  projectId,
  receivedRawChunkIndexesRef,
  replayMode,
  sandboxStatus,
  setActions,
  setActiveWorkspaceTab,
  setArtifactTitle,
  setCodeGeneration,
  setDebugEvents,
  setLiveXml,
  setSandboxError,
  setSandboxId,
  setSandboxPreviewUrl,
  setSandboxStatus,
  setSandboxTemplate,
  setStatus,
  setStreamError,
  setWorkerId,
  status,
}: {
  applyGenerationXmlFiles: (
    generatedFiles: GeneratedCodeFile[],
    activeFilePath?: string | null
  ) => void;
  codeGeneration: CodeGeneration | null;
  effectiveJobId: string | null;
  liveXmlRef: RefObject<string>;
  projectId: string | null;
  receivedRawChunkIndexesRef: RefObject<Set<number>>;
  replayMode: boolean;
  sandboxStatus: CodeGenerationSandboxStatus | null;
  setActions: Dispatch<SetStateAction<GeneratedCodeAction[]>>;
  setActiveWorkspaceTab: Dispatch<SetStateAction<'code' | 'preview'>>;
  setArtifactTitle: Dispatch<SetStateAction<string>>;
  setCodeGeneration: Dispatch<SetStateAction<CodeGeneration | null>>;
  setDebugEvents: Dispatch<SetStateAction<CodegenDebugEvent[]>>;
  setLiveXml: Dispatch<SetStateAction<string>>;
  setSandboxError: Dispatch<SetStateAction<string | null>>;
  setSandboxId: Dispatch<SetStateAction<string | null>>;
  setSandboxPreviewUrl: Dispatch<SetStateAction<string | null>>;
  setSandboxStatus: Dispatch<SetStateAction<CodeGenerationSandboxStatus | null>>;
  setSandboxTemplate: Dispatch<SetStateAction<string | null>>;
  setStatus: Dispatch<SetStateAction<string>>;
  setStreamError: Dispatch<SetStateAction<string | null>>;
  setWorkerId: Dispatch<SetStateAction<string | null>>;
  status: string;
}) {
  const codeGenerationId = codeGeneration?.id;
  // The stream is keyed on this boolean, not on the statuses behind it: reopening the
  // EventSource on every status change replayed the stream from its first event, and the
  // replayed `queued` changed the status again, so it reconnected in a loop.
  const shouldConnectStream = shouldConnectCodegenStream({
    codeGenerationId,
    status,
    replayMode,
    sandboxStatus,
    projectId,
  });
  // Values the handlers read but that must not reopen the stream when they change.
  const latestRef = useRef({ applyGenerationXmlFiles, effectiveJobId });
  useEffect(() => {
    latestRef.current = { applyGenerationXmlFiles, effectiveJobId };
  }, [applyGenerationXmlFiles, effectiveJobId]);

  useEffect(() => {
    if (!shouldConnectStream || !codeGenerationId) {
      return;
    }

    const streamUrl = getBackendUrl(
      `/api/code-generations/${encodeURIComponent(codeGenerationId)}/events`
    );
    const source = new EventSource(streamUrl, { withCredentials: true });
    let intentionalClose = false;

    source.onopen = () => {
      setStreamError(null);
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: createDebugEventId('web.stream.open'),
          level: 'info',
          stage: 'web.stream.open',
          message: 'Connected to the code generation live stream (SSE).',
          createdAt: new Date().toISOString(),
        },
      ]);
      logCodegenClient('web.stream.open', {
        jobId: latestRef.current.effectiveJobId,
        codeGenerationId,
      });
    };

    source.onmessage = (message) => {
      const event = parseCodeGenerationStreamMessage(message.data);

      if (!event) {
        console.warn('[code-generation] ignored an invalid code generation stream message');
        return;
      }

      if (event.type === 'heartbeat') {
        return;
      }

      if (event.type === 'queued') {
        setStatus((currentStatus) => advanceCodegenStatus(currentStatus, 'queued'));
        return;
      }

      if (event.type === 'claimed') {
        setStatus((currentStatus) => advanceCodegenStatus(currentStatus, 'running'));
        setWorkerId(event.workerId);
        return;
      }

      if (event.type === 'artifact_metadata') {
        setStatus((currentStatus) => advanceCodegenStatus(currentStatus, 'running'));
        setWorkerId(event.workerId);
        setArtifactTitle(event.title);
        return;
      }

      if (event.type === 'xml_chunk') {
        if (receivedRawChunkIndexesRef.current.has(event.chunkIndex)) {
          return;
        }

        receivedRawChunkIndexesRef.current.add(event.chunkIndex);
        const nextXml = liveXmlRef.current + event.delta;
        liveXmlRef.current = nextXml;
        setLiveXml(nextXml);

        const parsed = parseLiveBoltXml(nextXml);
        setActions(parsed.actions);
        latestRef.current.applyGenerationXmlFiles(parsed.files, parsed.activeFilePath);

        if (parsed.errors.length) {
          setDebugEvents((currentEvents) => [...currentEvents, ...parsed.errors]);
        }
        logCodegenClient('web.xml_chunk.received', {
          chunkIndex: event.chunkIndex,
          chunkLength: event.delta.length,
          files: parsed.files.length,
          actions: parsed.actions.length,
        });
        return;
      }

      if (event.type === 'stage_log') {
        const debugEvent: CodegenDebugEvent = {
          id: createDebugEventId(event.stage),
          level: event.level,
          stage: event.stage,
          message: event.message,
          metadata: event.metadata,
          createdAt: event.createdAt,
        };
        setDebugEvents((currentEvents) => [...currentEvents, debugEvent]);
        logCodegenClient(event.stage, event.metadata ?? {});
        return;
      }

      if (event.type === 'sandbox_status') {
        setSandboxStatus(event.status);
        setSandboxTemplate(event.template ?? null);
        setSandboxId(event.sandboxId ?? null);
        if (event.previewUrl) {
          setSandboxPreviewUrl(event.previewUrl);
        }
        setSandboxError(event.status === 'failed' ? event.message : null);
        setDebugEvents((currentEvents) => [
          ...currentEvents,
          {
            id: createDebugEventId(`sandbox.${event.status}`),
            level:
              event.status === 'failed'
                ? 'error'
                : event.status === 'unsupported'
                  ? 'warn'
                  : 'info',
            stage: `sandbox.${event.status}`,
            message: event.message,
            metadata: {
              template: event.template ?? null,
              sandboxId: event.sandboxId ?? null,
              port: event.port ?? null,
            },
            createdAt: event.createdAt,
          },
        ]);
        return;
      }

      if (event.type === 'sandbox_ready') {
        setSandboxStatus('ready');
        setSandboxTemplate(event.template);
        setSandboxId(event.sandboxId);
        setSandboxPreviewUrl(event.previewUrl);
        setSandboxError(null);
        setActiveWorkspaceTab('preview');
        setDebugEvents((currentEvents) => [
          ...currentEvents,
          {
            id: createDebugEventId('sandbox.ready'),
            level: 'info',
            stage: 'sandbox.ready',
            message: 'Generated app preview is ready.',
            metadata: {
              template: event.template,
              sandboxId: event.sandboxId,
              port: event.port,
            },
            createdAt: event.createdAt,
          },
        ]);
        return;
      }

      if (event.type === 'sandbox_error') {
        setSandboxStatus('failed');
        setSandboxTemplate(event.template ?? null);
        setSandboxId(event.sandboxId ?? null);
        setSandboxError(event.message);
        setDebugEvents((currentEvents) => [
          ...currentEvents,
          {
            id: createDebugEventId('sandbox.error'),
            level: 'error',
            stage: 'sandbox.error',
            message: event.message,
            metadata: {
              template: event.template ?? null,
              sandboxId: event.sandboxId ?? null,
            },
            createdAt: event.createdAt,
          },
        ]);
        return;
      }

      if (event.type === 'completed') {
        intentionalClose = true;
        setStatus('completed');
        setWorkerId(event.workerId);
        {
          const parsed = parseLiveBoltXml(liveXmlRef.current);
          latestRef.current.applyGenerationXmlFiles(parsed.files);
          setActions(parsed.actions);
        }
        setCodeGeneration((currentCodeGeneration) =>
          currentCodeGeneration
            ? {
                ...currentCodeGeneration,
                status: 'completed',
                artifactXml: liveXmlRef.current,
              }
            : currentCodeGeneration
        );
        setStreamError(null);
        source.close();
        return;
      }

      // Handle error event
      intentionalClose = true;
      setStatus('failed');
      setStreamError(event.message);
      source.close();
    };

    source.onerror = () => {
      if (intentionalClose) {
        return;
      }

      // EventSource reconnects automatically; surface it as a debug event
      // instead of a fatal stream error.
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: createDebugEventId('web.stream.reconnecting'),
          level: 'warn',
          stage: 'web.stream.reconnecting',
          message: 'Live stream interrupted; reconnecting...',
          createdAt: new Date().toISOString(),
        },
      ]);
    };

    return () => {
      intentionalClose = true;
      source.close();
    };
  }, [
    codeGenerationId,
    liveXmlRef,
    receivedRawChunkIndexesRef,
    setActions,
    setActiveWorkspaceTab,
    setArtifactTitle,
    setCodeGeneration,
    setDebugEvents,
    setLiveXml,
    setSandboxError,
    setSandboxId,
    setSandboxPreviewUrl,
    setSandboxStatus,
    setSandboxTemplate,
    setStatus,
    setStreamError,
    setWorkerId,
    shouldConnectStream,
  ]);
}
