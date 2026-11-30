'use client';
import { useEffect } from 'react';

import { mergeTemplateAndGeneratedFiles } from '../utils/generated-files';

import type {
  CodeGeneration,
  CodeGenerationResponse,
  CodeGenerationSandboxStatus,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/shared-types';
import type { ReadonlyURLSearchParams } from 'next/navigation';
import type { RefObject, Dispatch, SetStateAction } from 'react';

import { fetchBackend } from '@/shared/api/backend-api';
export function usePlaygroundHydration({
  initialCodeGeneration,
  liveXmlRef,
  loadAttempt,
  replayMode,
  sandboxStatusRef,
  searchParams,
  setActions,
  setActiveWorkspaceTab,
  setCodeGeneration,
  setFiles,
  setIsLoadingProject,
  setLiveXml,
  setLoadError,
  setSandboxError,
  setSandboxId,
  setSandboxPreviewUrl,
  setSandboxStatus,
  setSandboxTemplate,
  setSelectedFilePath,
  setStatus,
  setStreamError,
  setWorkerId,
  starterFiles,
}: {
  initialCodeGeneration: CodeGeneration | null;
  liveXmlRef: RefObject<string>;
  loadAttempt: number;
  replayMode: boolean;
  sandboxStatusRef: RefObject<CodeGenerationSandboxStatus | null>;
  searchParams: ReadonlyURLSearchParams;
  setActions: Dispatch<SetStateAction<GeneratedCodeAction[]>>;
  setActiveWorkspaceTab: Dispatch<SetStateAction<'code' | 'preview'>>;
  setCodeGeneration: Dispatch<SetStateAction<CodeGeneration | null>>;
  setFiles: Dispatch<SetStateAction<GeneratedCodeFile[]>>;
  setIsLoadingProject: Dispatch<SetStateAction<boolean>>;
  setLiveXml: Dispatch<SetStateAction<string>>;
  setLoadError: Dispatch<SetStateAction<string | null>>;
  setSandboxError: Dispatch<SetStateAction<string | null>>;
  setSandboxId: Dispatch<SetStateAction<string | null>>;
  setSandboxPreviewUrl: Dispatch<SetStateAction<string | null>>;
  setSandboxStatus: Dispatch<SetStateAction<CodeGenerationSandboxStatus | null>>;
  setSandboxTemplate: Dispatch<SetStateAction<string | null>>;
  setSelectedFilePath: Dispatch<SetStateAction<string>>;
  setStatus: Dispatch<SetStateAction<string>>;
  setStreamError: Dispatch<SetStateAction<string | null>>;
  setWorkerId: Dispatch<SetStateAction<string | null>>;
  starterFiles: GeneratedCodeFile[];
}) {
  useEffect(() => {
    if (initialCodeGeneration || replayMode) {
      return;
    }

    const id = searchParams.get('id');
    if (!id) {
      return;
    }

    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetchBackend(`/api/code-generations/${encodeURIComponent(id)}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        });
        const payload = (await response.json().catch(() => null)) as CodeGenerationResponse | null;
        // Error envelopes omit `data`; the success type marks it required, so the
        // chain trips no-unnecessary-condition despite being needed at runtime.

        const hydrated = payload?.data?.codeGeneration ?? null;

        if (controller.signal.aborted) {
          return;
        }

        if (!response.ok || !hydrated) {
          throw new Error('Unable to load your project. Check the link or try again.');
        }

        setCodeGeneration(hydrated);
        setStatus(hydrated.status);
        setWorkerId(hydrated.workerId ?? null);
        setFiles(mergeTemplateAndGeneratedFiles(starterFiles, hydrated.files ?? []));
        setActions(hydrated.actions ?? []);
        setLiveXml(hydrated.artifactXml ?? '');
        liveXmlRef.current = hydrated.artifactXml ?? '';
        setSelectedFilePath(
          (current) => current || hydrated.files?.[0]?.path || starterFiles[0]?.path || ''
        );
        setStreamError(hydrated.errorMessage ?? null);
        setSandboxStatus(hydrated.sandboxStatus ?? null);
        sandboxStatusRef.current = hydrated.sandboxStatus ?? null;
        setSandboxPreviewUrl(hydrated.sandboxPreviewUrl ?? null);
        setSandboxError(hydrated.sandboxErrorMessage ?? null);
        setSandboxTemplate(hydrated.sandboxTemplate ?? null);
        setSandboxId(hydrated.sandboxId ?? null);
        if (hydrated.sandboxStatus === 'ready' && hydrated.sandboxPreviewUrl) {
          setActiveWorkspaceTab('preview');
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load your project.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingProject(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [
    initialCodeGeneration,
    replayMode,
    searchParams,
    starterFiles,
    loadAttempt,
    setCodeGeneration,
    setStatus,
    setWorkerId,
    setFiles,
    setActions,
    setLiveXml,
    liveXmlRef,
    setSelectedFilePath,
    setStreamError,
    setSandboxStatus,
    sandboxStatusRef,
    setSandboxPreviewUrl,
    setSandboxError,
    setSandboxTemplate,
    setSandboxId,
    setActiveWorkspaceTab,
    setLoadError,
    setIsLoadingProject,
  ]);
}
