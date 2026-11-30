'use client';
import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';

import { mergeTemplateAndGeneratedFiles } from '../utils/generated-files';

import type { OnMount } from '@monaco-editor/react';
import type {
  CodeGeneration,
  CodeGenerationSandboxControl,
  CodeGenerationSandboxStatus,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/shared-types';
import type {
  ChatMessage,
  CodegenDebugEvent,
} from '@repo/shared-types/web/features/playground/components/code-playground';
export function usePlaygroundState({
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
  const starterFiles = useMemo(() => initialStarterFiles, [initialStarterFiles]);
  const starterPaths = useMemo(
    () => new Set(starterFiles.map((file) => file.path)),
    [starterFiles]
  );
  const [codeGeneration, setCodeGeneration] = useState(initialCodeGeneration);
  const [isLoadingProject, setIsLoadingProject] = useState(!initialCodeGeneration && !replayMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setIsLoadingProject(true);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);
  const [status, setStatus] = useState(initialCodeGeneration?.status ?? 'saved');
  const [workerId, setWorkerId] = useState(initialCodeGeneration?.workerId ?? null);
  const [files, setFiles] = useState<GeneratedCodeFile[]>(
    replayMode
      ? starterFiles
      : mergeTemplateAndGeneratedFiles(starterFiles, initialCodeGeneration?.files ?? [])
  );
  const [actions, setActions] = useState<GeneratedCodeAction[]>(
    replayMode ? [] : (initialCodeGeneration?.actions ?? [])
  );
  const [artifactTitle, setArtifactTitle] = useState('Generated project');
  const [liveXml, setLiveXml] = useState(
    replayMode ? '' : (initialCodeGeneration?.artifactXml ?? '')
  );
  const [selectedFilePath, setSelectedFilePath] = useState(
    initialCodeGeneration?.files?.[0]?.path ?? starterFiles[0]?.path ?? ''
  );
  const [streamError, setStreamError] = useState(initialCodeGeneration?.errorMessage ?? null);
  const [sandboxStatus, setSandboxStatus] = useState<CodeGenerationSandboxStatus | null>(
    replayMode ? 'creating' : (initialCodeGeneration?.sandboxStatus ?? null)
  );
  const [sandboxPreviewUrl, setSandboxPreviewUrl] = useState(
    replayMode ? null : (initialCodeGeneration?.sandboxPreviewUrl ?? null)
  );
  const [sandboxError, setSandboxError] = useState(
    initialCodeGeneration?.sandboxErrorMessage ?? null
  );
  const [sandboxTemplate, setSandboxTemplate] = useState(
    initialCodeGeneration?.sandboxTemplate ?? null
  );
  const [sandboxId, setSandboxId] = useState(initialCodeGeneration?.sandboxId ?? null);
  const [sandboxControl] = useState(initialSandboxControl);
  const [previewFrameKey, setPreviewFrameKey] = useState(0);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'code' | 'preview'>(
    initialCodeGeneration?.sandboxStatus === 'ready' && initialCodeGeneration.sandboxPreviewUrl
      ? 'preview'
      : 'code'
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'assistant-welcome',
      role: 'assistant',
      content:
        'I’ve loaded the starter codebase. As XML chunks arrive, I’ll update files here and tell you exactly which file is changing.',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [composerValue, setComposerValue] = useState('');
  // Small screens show one pane at a time (chat or workspace).
  const [mobilePane, setMobilePane] = useState<'chat' | 'workspace'>('chat');
  const [debugEvents, setDebugEvents] = useState<CodegenDebugEvent[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const monacoEditorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const liveXmlRef = useRef(replayMode ? '' : (initialCodeGeneration?.artifactXml ?? ''));
  const sandboxStatusRef = useRef<CodeGenerationSandboxStatus | null>(
    initialCodeGeneration?.sandboxStatus ?? null
  );
  const receivedRawChunkIndexesRef = useRef(new Set<number>());
  const effectiveJobId = jobId ?? codeGeneration?.jobId ?? null;
  const searchParams = useSearchParams();
  return {
    starterFiles,
    starterPaths,
    codeGeneration,
    setCodeGeneration,
    isLoadingProject,
    setIsLoadingProject,
    loadError,
    setLoadError,
    loadAttempt,
    setLoadAttempt,
    handleRetryLoad,
    status,
    setStatus,
    workerId,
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
    chatMessages,
    setChatMessages,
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
  };
}
