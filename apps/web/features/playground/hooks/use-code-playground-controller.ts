'use client';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { isSandboxPreparingPreview } from '@repo/generation-display-formatters';
import { SANDBOX_BOOT_STAGES as SANDBOX_STAGES } from '@repo/utils/constants/clients/web';

import { isCodegenBusy, isTurnBusy } from '../utils/builder-chat-copy';
import { addPendingTurn, rejectPendingTurn } from '../utils/builder-chat-timeline';
import { shouldApplyGenerationXmlFiles } from '../utils/codegen-stream';
import { clearComposerIfUnchanged } from '../utils/composer';
import { createDebugEventId } from '../utils/debug-events';
import { mergeTemplateAndGeneratedFiles } from '../utils/generated-files';
import { parseLiveBoltXml } from '../utils/live-bolt-xml';
import { previewPatchFromSummary } from '../utils/project-preview-state';
import {
  LEGACY_PROJECT_CHANGE_MESSAGE,
  selectPlaygroundBackendMode,
} from '../utils/project-turn-chat';

import { useArtifactReplay } from './use-artifact-replay';
import { useCodegenEventStream } from './use-codegen-event-stream';
import { useLegacySandboxHeartbeat } from './use-legacy-sandbox-heartbeat';
import { usePlaygroundHydration } from './use-playground-hydration';
import { usePlaygroundState } from './use-playground-state';
import { useProjectEditTurns } from './use-project-edit-turns';
import { useProjectPreviewPresence } from './use-project-preview-presence';

import type { OnMount } from '@monaco-editor/react';
import type {
  CodeGeneration,
  CodeGenerationSandboxControl,
  GeneratedCodeFile,
  PreviewSessionSummary,
} from '@repo/shared-types';
import type { ProjectPreviewPatch } from '@repo/shared-types/web/features/playground/utils/project-preview-state';

import { fetchBackend } from '@/shared/api/backend-api';
export function useCodePlaygroundController({
  initialCodeGeneration,
  initialSandboxControl,
  initialStarterFiles,
  jobId,
  replayMode = false,
}: {
  initialCodeGeneration: CodeGeneration | null;
  initialSandboxControl: CodeGenerationSandboxControl | null;
  initialStarterFiles: GeneratedCodeFile[];
  jobId: string | null;
  replayMode?: boolean;
}) {
  const {
    starterFiles,
    starterPaths,
    codeGeneration,
    setCodeGeneration,
    isLoadingProject,
    setIsLoadingProject,
    loadError,
    setLoadError,
    loadAttempt,
    handleRetryLoad,
    status,
    setStatus,
    setWorkerId,
    files,
    setFiles,
    actions,
    setActions,
    artifactTitle,
    setArtifactTitle,
    liveXml,
    setLiveXml,
    selectedFilePath,
    setSelectedFilePath,
    streamError,
    setStreamError,
    sandboxStatus,
    setSandboxStatus,
    sandboxPreviewUrl,
    setSandboxPreviewUrl,
    sandboxError,
    setSandboxError,
    sandboxTemplate,
    setSandboxTemplate,
    sandboxId,
    setSandboxId,
    sandboxControl,
    previewFrameKey,
    setPreviewFrameKey,
    activeWorkspaceTab,
    setActiveWorkspaceTab,
    chatTimeline,
    setChatTimeline,
    composerValue,
    setComposerValue,
    mobilePane,
    setMobilePane,
    debugEvents,
    setDebugEvents,
    chatEndRef,
    monacoEditorRef,
    liveXmlRef,
    sandboxStatusRef,
    receivedRawChunkIndexesRef,
    effectiveJobId,
    searchParams,
  } = usePlaygroundState({
    initialCodeGeneration,
    initialSandboxControl,
    initialStarterFiles,
    jobId,
    replayMode,
  });

  // Generations with a project use the project APIs (edit turns, preview
  // presence); older generations keep the legacy restore + control server path.
  const projectId =
    selectPlaygroundBackendMode(codeGeneration) === 'project'
      ? (codeGeneration?.projectId ?? null)
      : null;
  // Once a committed revision is shown, files parsed from the first
  // generation's XML (replay or legacy stream) must not overwrite it.
  const appliedRevisionNumberRef = useRef<number | null>(null);
  const replaceFilesWithRevisionFiles = useCallback(
    (revisionFiles: GeneratedCodeFile[], revisionNumber: number) => {
      appliedRevisionNumberRef.current = revisionNumber;
      setFiles(mergeTemplateAndGeneratedFiles(starterFiles, revisionFiles));
    },
    [setFiles, starterFiles]
  );
  const applyGenerationXmlFiles = useCallback(
    (generatedFiles: GeneratedCodeFile[], activeFilePath?: string | null) => {
      if (
        !shouldApplyGenerationXmlFiles({
          appliedRevisionNumber: appliedRevisionNumberRef.current,
        })
      ) {
        return;
      }

      setFiles(mergeTemplateAndGeneratedFiles(starterFiles, generatedFiles));

      if (activeFilePath) {
        setSelectedFilePath(activeFilePath);
      }
    },
    [setFiles, setSelectedFilePath, starterFiles]
  );
  // Project previews reuse the same preview pane state as legacy sandboxes.
  const applyPreviewPatch = useCallback(
    (patch: ProjectPreviewPatch) => {
      setSandboxStatus(patch.status);
      setSandboxError(patch.errorMessage);

      if (patch.previewUrl) {
        setSandboxPreviewUrl(patch.previewUrl);
      }
    },
    [setSandboxError, setSandboxPreviewUrl, setSandboxStatus]
  );
  const applyPreviewSummary = useCallback(
    (summary: PreviewSessionSummary | null) => {
      const patch = previewPatchFromSummary(summary);

      if (patch) {
        applyPreviewPatch(patch);
      }
    },
    [applyPreviewPatch]
  );
  const { submitChange, isSubmitting } = useProjectEditTurns({
    projectId,
    onTimelineChange: setChatTimeline,
    onFilesReplaced: replaceFilesWithRevisionFiles,
    onPreviewPatch: applyPreviewPatch,
  });
  const { heartbeatError } = useProjectPreviewPresence({
    projectId,
    onPreviewSummary: applyPreviewSummary,
  });

  useEffect(() => {
    if (!heartbeatError) {
      return;
    }

    setDebugEvents((currentEvents) => [
      ...currentEvents,
      {
        id: createDebugEventId('web.preview.heartbeat'),
        level: 'warn',
        stage: 'web.preview.heartbeat',
        message: heartbeatError,
        createdAt: new Date().toISOString(),
      },
    ]);
  }, [heartbeatError, setDebugEvents]);

  // In prod the session cookie is cross-site/Partitioned and invisible to the
  // web-origin SSR fetch, so `initialCodeGeneration` arrives null even for
  // authenticated users. Recover by loading the record client-side (with
  // credentials) from the URL `id` so the events stream and preview can attach.
  usePlaygroundHydration({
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
  });

  const selectedFile = useMemo(
    () => files.find((file) => file.path === selectedFilePath) ?? files[0] ?? null,
    [files, selectedFilePath]
  );

  useEffect(() => {
    if (!selectedFilePath && files[0]?.path) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath, setSelectedFilePath]);

  useEffect(() => {
    if (replayMode || !initialCodeGeneration?.artifactXml || initialCodeGeneration.files?.length) {
      return;
    }

    const parsed = parseLiveBoltXml(initialCodeGeneration.artifactXml);
    setFiles(mergeTemplateAndGeneratedFiles(starterFiles, parsed.files));
    setActions(parsed.actions);

    if (parsed.activeFilePath) {
      setSelectedFilePath(parsed.activeFilePath);
    }
  }, [initialCodeGeneration, replayMode, setActions, setFiles, setSelectedFilePath, starterFiles]);

  useArtifactReplay({
    applyGenerationXmlFiles,
    initialCodeGeneration,
    liveXmlRef,
    replayMode,
    setActions,
    setLiveXml,
    setStatus,
  });

  useEffect(() => {
    // Project generations ensure their preview through useProjectPreviewPresence.
    if (!replayMode || !codeGeneration?.id || projectId) {
      return;
    }

    void fetchBackend(
      `/api/code-generations/${encodeURIComponent(codeGeneration.id)}/restore-preview`,
      {
        method: 'POST',
      }
    ).catch(() => null);
  }, [codeGeneration?.id, projectId, replayMode]);

  useEffect(() => {
    if (sandboxStatus === 'ready' && sandboxPreviewUrl) {
      setActiveWorkspaceTab('preview');
    }
    sandboxStatusRef.current = sandboxStatus;
  }, [sandboxPreviewUrl, sandboxStatus, sandboxStatusRef, setActiveWorkspaceTab]);

  useLegacySandboxHeartbeat({
    codeGeneration,
    projectId,
    sandboxControl,
    sandboxId,
    sandboxStatusRef,
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [actions, chatEndRef, chatTimeline, status, streamError]);

  useEffect(() => {
    const editor = monacoEditorRef.current;

    if (!editor || !selectedFile) {
      return;
    }

    const lineCount = editor.getModel()?.getLineCount() ?? 1;
    editor.revealLine(lineCount);
  }, [monacoEditorRef, selectedFile]);

  useCodegenEventStream({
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
  });

  const editorPath = selectedFile?.path ?? 'No file selected';

  // A new request while the first build or a change runs would be refused (409).
  const isChatBusy =
    isCodegenBusy(status) ||
    chatTimeline.turns.some((turn) => turn.kind !== 'create' && isTurnBusy(turn));

  const handleComposerChange = useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => {
      setComposerValue(event.target.value);
    },
    [setComposerValue]
  );

  const handleComposerKeyDown = useCallback((event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }, []);

  const handleSubmitChatMessage = useCallback(
    (event: React.SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      const value = composerValue.trim();

      if (!value || isSubmitting || isChatBusy) {
        return;
      }

      if (projectId) {
        void submitChange(value).then((result) => {
          if (result === 'started') {
            setComposerValue((current) => clearComposerIfUnchanged(current, value));
          }
        });
        return;
      }

      // Generations without a project cannot take follow-up changes.
      const now = new Date();
      const key = `legacy-${now.getTime()}`;
      setChatTimeline((timeline) =>
        rejectPendingTurn(
          addPendingTurn(timeline, { key, message: value, createdAt: now.toISOString() }),
          key,
          LEGACY_PROJECT_CHANGE_MESSAGE
        )
      );
      setComposerValue('');
    },
    [
      composerValue,
      isChatBusy,
      isSubmitting,
      projectId,
      setChatTimeline,
      setComposerValue,
      submitChange,
    ]
  );

  const handleTabChange = useCallback(
    (value: string) => {
      setActiveWorkspaceTab(value === 'preview' ? 'preview' : 'code');
    },
    [setActiveWorkspaceTab]
  );

  const handleFileSelect = useCallback(
    (file: GeneratedCodeFile) => {
      setSelectedFilePath(file.path);
    },
    [setSelectedFilePath]
  );

  const handleEditorMount: OnMount = useCallback(
    (editor) => {
      monacoEditorRef.current = editor;
    },
    [monacoEditorRef]
  );

  const handleRefreshClick = useCallback(() => {
    setPreviewFrameKey((key) => key + 1);
  }, [setPreviewFrameKey]);

  const handleShowChat = useCallback(() => {
    setMobilePane('chat');
  }, [setMobilePane]);

  const handleShowWorkspace = useCallback(() => {
    setMobilePane('workspace');
  }, [setMobilePane]);

  const generatedFileCount = actions.filter((action) => action.type === 'file').length;
  const isPreviewReady = Boolean(sandboxPreviewUrl && sandboxStatus === 'ready');
  const sandboxStageIndex = SANDBOX_STAGES.findIndex((stage) => stage.status === sandboxStatus);
  const showSandboxStages = !sandboxStatus || isSandboxPreparingPreview(sandboxStatus);
  return {
    actions,
    activeWorkspaceTab,
    artifactTitle,
    chatEndRef,
    chatTimeline,
    codeGeneration,
    composerValue,
    debugEvents,
    editorPath,
    files,
    generatedFileCount,
    handleComposerChange,
    handleComposerKeyDown,
    handleEditorMount,
    handleFileSelect,
    handleRefreshClick,
    handleRetryLoad,
    handleShowChat,
    handleShowWorkspace,
    handleSubmitChatMessage,
    handleTabChange,
    isLoadingProject,
    isPreviewReady,
    isChatBusy,
    isSubmitting,
    liveXml,
    loadError,
    mobilePane,
    previewFrameKey,
    receivedRawChunkIndexesRef,
    sandboxError,
    sandboxPreviewUrl,
    sandboxStageIndex,
    sandboxStatus,
    sandboxTemplate,
    selectedFile,
    showSandboxStages,
    starterPaths,
    status,
    streamError,
  };
}
