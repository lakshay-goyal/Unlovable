import { useCallback } from 'react';

import { parseGeneratedFileProgressFromXml } from '@repo/generation-display-formatters';

import type {
  CodeGeneration,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
} from '@repo/backend-api-client';
import type { CodegenFileProgress } from '@repo/shared-types/generation-display-formatters/index';
import type { StageCard } from '@repo/shared-types/mobile/shared/progress/progress-card';
import type { RefObject, Dispatch, SetStateAction } from 'react';

import { removeStoredStream } from '@/shared/storage/stream-storage';
export function useCodegenProgressEvents({
  addCard,
  codegenSocketRef,
  lastChunkIndexRef,
  refreshCodeGeneration,
  setCodegenStatus,
  setErrorMessage,
  setFileProgress,
  setSandboxPreviewUrl,
  setSandboxStatus,
  xmlBufferRef,
}: {
  addCard: (card: StageCard) => void;
  codegenSocketRef: RefObject<WebSocket | null>;
  lastChunkIndexRef: RefObject<number>;
  refreshCodeGeneration: () => Promise<CodeGeneration | null>;
  setCodegenStatus: Dispatch<SetStateAction<string>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
  setFileProgress: Dispatch<SetStateAction<CodegenFileProgress>>;
  setSandboxPreviewUrl: Dispatch<SetStateAction<string | null>>;
  setSandboxStatus: Dispatch<SetStateAction<CodeGenerationSandboxStatus | null>>;
  xmlBufferRef: RefObject<string>;
}) {
  const handleCodegenEvent = useCallback(
    (event: CodeGenerationStreamEvent) => {
      if (event.type === 'heartbeat') {
        return;
      }

      if (event.type === 'queued') {
        setCodegenStatus('queued');
        addCard({
          id: 'build-queued',
          title: 'Build queued',
          description: event.message ?? 'Waiting for an implementation worker.',
          state: 'running',
          icon: {
            ios: 'tray.full.fill',
            android: 'inventory_2',
            web: 'inventory_2',
          },
        });
        return;
      }

      if (event.type === 'claimed') {
        setCodegenStatus('running');
        addCard({
          id: 'build-claimed',
          title: 'Builder assigned',
          description: event.message,
          state: 'running',
          icon: {
            ios: 'person.crop.circle.badge.checkmark',
            android: 'person_check',
            web: 'person_check',
          },
        });
        return;
      }

      if (event.type === 'artifact_metadata') {
        setCodegenStatus('running');
        addCard({
          id: 'artifact',
          title: event.title,
          description: 'Project implementation has started.',
          state: 'running',
          icon: {
            ios: 'wand.and.stars',
            android: 'auto_fix_high',
            web: 'auto_fix_high',
          },
        });
        return;
      }

      if (event.type === 'xml_chunk') {
        setCodegenStatus('running');

        // The orchestrator replays buffered chunks on connect; skip any chunk
        // we already appended so the XML buffer never doubles up.
        if (event.chunkIndex <= lastChunkIndexRef.current) {
          return;
        }

        lastChunkIndexRef.current = event.chunkIndex;
        xmlBufferRef.current += event.delta;

        const progress = parseGeneratedFileProgressFromXml(xmlBufferRef.current);
        setFileProgress(progress);

        const completedCount = progress.completedFilePaths.length;
        addCard({
          id: 'implementation',
          title: 'Generating implementation',
          description: progress.activeFilePath
            ? `Writing ${progress.activeFilePath}`
            : `${completedCount} file${completedCount === 1 ? '' : 's'} generated.`,
          state: 'running',
          icon: {
            ios: 'shippingbox.fill',
            android: 'deployed_code',
            web: 'deployed_code',
          },
        });
        return;
      }

      if (event.type === 'stage_log') {
        if (event.level === 'error') {
          setErrorMessage('A backend build stage reported an error.');
        }
        addCard({
          id: `stage-${event.stage}`,
          title: event.stage,
          description: event.message,
          state: event.level === 'error' ? 'error' : 'running',
          icon: { ios: 'terminal.fill', android: 'terminal', web: 'terminal' },
        });
        return;
      }

      if (event.type === 'sandbox_status') {
        setSandboxStatus(event.status);
        if (event.previewUrl) {
          setSandboxPreviewUrl(event.previewUrl);
        }
        if (event.status === 'failed') {
          setErrorMessage(event.message);
        } else {
          setErrorMessage(null);
        }
        addCard({
          id: `sandbox-${event.status}`,
          title: event.status,
          description: event.message,
          state: event.status === 'failed' ? 'error' : 'running',
          icon: {
            ios: 'iphone.gen3.radiowaves.left.and.right',
            android: 'deployed_code',
            web: 'deployed_code',
          },
        });
        return;
      }

      if (event.type === 'sandbox_ready') {
        setSandboxStatus('ready');
        setSandboxPreviewUrl(event.previewUrl);
        setErrorMessage(null);
        addCard({
          id: 'sandbox-ready',
          title: 'Preview ready',
          description: 'Opening the generated app inside mobile preview.',
          state: 'done',
          icon: {
            ios: 'rectangle.on.rectangle',
            android: 'web_asset',
            web: 'web_asset',
          },
        });
        return;
      }

      if (event.type === 'sandbox_error') {
        setSandboxStatus('failed');
        setErrorMessage(event.message);
        addCard({
          id: 'sandbox-error',
          title: 'Preview reported an error',
          description: 'Waiting for the backend worker to repair the generated app.',
          state: 'error',
          icon: { ios: 'xmark.octagon.fill', android: 'error', web: 'error' },
        });
        return;
      }

      if (event.type === 'completed') {
        setCodegenStatus('completed');
        setFileProgress((progress) => ({
          completedFilePaths:
            progress.activeFilePath &&
            !progress.completedFilePaths.includes(progress.activeFilePath)
              ? [...progress.completedFilePaths, progress.activeFilePath]
              : progress.completedFilePaths,
          activeFilePath: null,
        }));
        addCard({
          id: 'build-completed',
          title: 'Implementation complete',
          description: 'Generated files were saved and preview setup has finished.',
          state: 'done',
          icon: {
            ios: 'checkmark.seal.fill',
            android: 'task_alt',
            web: 'task_alt',
          },
        });
        void removeStoredStream('codegen', event.jobId);
        void refreshCodeGeneration();
        return;
      }

      if (event.type === 'error') {
        setCodegenStatus('failed');
        setErrorMessage(event.message);
        addCard({
          id: 'build-error',
          title: 'Build failed',
          description: event.message,
          state: 'error',
          icon: { ios: 'xmark.octagon.fill', android: 'error', web: 'error' },
        });
        void removeStoredStream('codegen', event.jobId);
        codegenSocketRef.current?.close();
      }
    },
    [
      addCard,
      codegenSocketRef,
      lastChunkIndexRef,
      refreshCodeGeneration,
      setCodegenStatus,
      setErrorMessage,
      setFileProgress,
      setSandboxPreviewUrl,
      setSandboxStatus,
      xmlBufferRef,
    ]
  );
  return handleCodegenEvent;
}
