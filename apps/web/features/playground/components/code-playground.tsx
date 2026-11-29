'use client';

import {
  getCodeGenerationStatusLabel as getStatusLabel,
  getSandboxStatusLabel,
  isSandboxWorking,
} from '@repo/product-formatters';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@repo/ui-web/components/resizable';
import { ScrollArea } from '@repo/ui-web/components/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/tabs';
import { Textarea } from '@repo/ui-web/components/textarea';
import { cn } from '@repo/ui-web/lib/utils';
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  CheckIcon,
  CodeIcon,
  ExternalLinkIcon,
  LockIcon,
  Loader2Icon,
  MessageCircleIcon,
  MonitorIcon,
  RefreshCwIcon,
  SparklesIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  CodeGeneration,
  CodeGenerationResponse,
  CodeGenerationSandboxControl,
  CodeGenerationSandboxStatus,
  GeneratedCodeAction,
  GeneratedCodeFile,
  PreviewSessionSummary,
} from '@repo/types';
import type {
  ChatMessage,
  CodegenDebugEvent,
  ParsedXmlState,
} from '@repo/types/web/features/playground/components/code-playground';
import type { ProjectPreviewPatch } from '@repo/types/web/features/playground/utils/project-preview-state';
import type { StatusTone } from '@repo/types/web/shared/components/layout/app-topbar';

import { useProjectEditTurns } from '../hooks/use-project-edit-turns';
import { useProjectPreviewPresence } from '../hooks/use-project-preview-presence';
import { shouldApplyGenerationXmlFiles, shouldConnectCodegenStream } from '../utils/codegen-stream';
import { clearComposerIfUnchanged } from '../utils/composer';
import { previewPatchFromSummary } from '../utils/project-preview-state';
import { selectPlaygroundBackendMode } from '../utils/project-turn-chat';
import { splitArtifactXmlIntoReplayChunks } from '../utils/replay-artifact-xml';

import { FileTypeIcon } from './file-type-icon';
import { FolderExplorer, getLanguageFromPath } from './folder-explorer';
import { defineMonacoWarmTheme, MONACO_WARM_THEME } from './monaco-warm-theme';
import { PreviewFrame } from './preview-frame';

import type { OnMount } from '@monaco-editor/react';

import { getBackendUrl, fetchBackend } from '@/shared/api/backend-api';
import { ContentLoadError } from '@/shared/components/content-load-error';
import {
  AppTopbar,
  getJobStatusTone,
  Mascot,
  StatusPill,
  topbarPillClassName,
  topbarPrimaryPillClassName,
} from '@/shared/components/layout/app-topbar';
import { EditorSkeleton, PlaygroundSkeleton } from '@/shared/components/loading-skeletons';
import { parseCodeGenerationStreamMessage } from '@/shared/stream/parse-stream-message';

const MonacoEditor = dynamic(async () => await import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});

const DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS = 60_000;

/** Ordered sandbox boot stages, used only to draw the preview progress dots. */
const SANDBOX_STAGES: Array<{ status: CodeGenerationSandboxStatus; label: string }> = [
  { status: 'creating', label: 'Sandbox' },
  { status: 'syncing', label: 'Sync' },
  { status: 'installing', label: 'Install' },
  { status: 'building', label: 'Build' },
  { status: 'starting', label: 'Start' },
];

function getSandboxTone(status: CodeGenerationSandboxStatus | null): StatusTone {
  if (status === 'ready') {
    return 'sage';
  }

  if (status === 'failed') {
    return 'blush';
  }

  if (status === 'unsupported' || status === 'stopped') {
    return 'sun';
  }

  return isSandboxWorking(status) ? 'sky' : 'neutral';
}

function getChatSubtitle(status: string) {
  switch (status) {
    case 'queued':
      return 'Waiting for a free builder...';
    case 'assigned':
    case 'running':
      return 'Writing your code...';
    case 'completed':
      return 'All done, ask for a change';
    case 'failed':
      return 'Hit a snag';
    default:
      return 'Ready when you are';
  }
}

const segmentTriggerClassName =
  'text-ink-soft hover:text-ink h-full rounded-full px-3 text-[13px] data-[state=active]:bg-paper data-[state=active]:text-ink data-[state=active]:shadow-soft focus-visible:shadow-glow focus-visible:ring-0';

const iconButtonClassName =
  'text-ink-soft hover:bg-cream-deep hover:text-ink inline-flex size-8 items-center justify-center rounded-full transition-colors focus-visible:shadow-glow focus-visible:outline-none';

function mergeTemplateAndGeneratedFiles(
  starterFiles: GeneratedCodeFile[],
  generatedFiles: GeneratedCodeFile[]
) {
  const filesByPath = new Map<string, GeneratedCodeFile>();

  starterFiles.forEach((file) => filesByPath.set(file.path, file));
  generatedFiles.forEach((file) => filesByPath.set(file.path, file));

  return Array.from(filesByPath.values());
}

function formatActionLabel(action: GeneratedCodeAction) {
  if (action.type === 'file') {
    return action.filePath ?? 'File';
  }

  if (action.type === 'shell') {
    return 'Shell command';
  }

  return 'Assistant';
}

function getActionStatement(action: GeneratedCodeAction, starterPaths: Set<string>) {
  if (action.type === 'file' && action.filePath) {
    const verb = starterPaths.has(action.filePath) ? 'Updating' : 'Creating';
    const status = action.content ? `${action.content.length} chars streamed` : 'opening file';

    return `${verb} ${action.filePath} · ${status}`;
  }

  if (action.type === 'shell') {
    return 'Preparing project command';
  }

  if (action.type === 'chatbot-header') {
    return 'Starting the build';
  }

  if (action.type === 'chatbot-footer') {
    return 'Finishing the build';
  }

  return 'Processing build step';
}

// Timestamps alone collide when multiple events arrive in the same
// millisecond (e.g. consecutive sandbox stdout logs), so React keys need a
// monotonic sequence to stay unique.
let debugEventSequence = 0;

function createDebugEventId(prefix: string) {
  debugEventSequence += 1;

  return `${prefix}-${debugEventSequence}`;
}

function parseAttributes(value: string) {
  const attrs: Record<string, string> = {};
  // eslint-disable-next-line prefer-named-capture-group
  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ''] = (match[2] ?? '')
      .replaceAll('&quot;', '"')
      .replaceAll('&apos;', "'")
      .replaceAll('&gt;', '>')
      .replaceAll('&lt;', '<')
      .replaceAll('&amp;', '&');
  }

  return attrs;
}

function normalizeActionType(value?: string): GeneratedCodeAction['type'] {
  if (
    value === 'chatbot-header' ||
    value === 'chatbot-footer' ||
    value === 'shell' ||
    value === 'file'
  ) {
    return value;
  }

  return 'shell';
}

function parseLiveBoltXml(xml: string): ParsedXmlState {
  const actions: GeneratedCodeAction[] = [];
  const files = new Map<string, GeneratedCodeFile>();
  const errors: CodegenDebugEvent[] = [];
  // eslint-disable-next-line prefer-named-capture-group
  const actionRegex = /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
  let actionIndex = 0;
  let lastCompleteActionEnd = 0;
  let match: RegExpExecArray | null;
  let activeFilePath: string | null = null;

  try {
    while ((match = actionRegex.exec(xml))) {
      const attrs = parseAttributes(match[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const content = match[2] ?? '';
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);
      actionIndex += 1;
      lastCompleteActionEnd = actionRegex.lastIndex;

      if (type === 'file' && attrs.filePath) {
        files.set(attrs.filePath, {
          path: attrs.filePath,
          content,
          language: getLanguageFromPath(attrs.filePath),
        });
      }
    }

    const tail = xml.slice(lastCompleteActionEnd);
    // eslint-disable-next-line prefer-named-capture-group
    const activeMatch = /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*)$/.exec(tail);

    if (activeMatch) {
      const attrs = parseAttributes(activeMatch[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const content = activeMatch[2] ?? '';
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);

      if (type === 'file' && attrs.filePath) {
        activeFilePath = attrs.filePath;
        files.set(attrs.filePath, {
          path: attrs.filePath,
          content,
          language: getLanguageFromPath(attrs.filePath),
        });
      }
    }
  } catch (error) {
    errors.push({
      id: createDebugEventId('parse-error'),
      level: 'error',
      stage: 'frontend.xml.parse',
      message: error instanceof Error ? error.message : 'Unable to parse XML chunk.',
      createdAt: new Date().toISOString(),
    });
  }

  return {
    actions,
    files: Array.from(files.values()),
    activeFilePath,
    errors,
  };
}

function logCodegenClient(stage: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  console.info('[codegen-playground]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export const CodePlayground = ({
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
}) => {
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
    [starterFiles]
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
    [starterFiles]
  );
  // Project previews reuse the same preview pane state as legacy sandboxes.
  const applyPreviewPatch = useCallback((patch: ProjectPreviewPatch) => {
    setSandboxStatus(patch.status);
    setSandboxError(patch.errorMessage);

    if (patch.previewUrl) {
      setSandboxPreviewUrl(patch.previewUrl);
    }
  }, []);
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
    onChatMessagesChange: setChatMessages,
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
  }, [heartbeatError]);

  // In prod the session cookie is cross-site/Partitioned and invisible to the
  // web-origin SSR fetch, so `initialCodeGeneration` arrives null even for
  // authenticated users. Recover by loading the record client-side (with
  // credentials) from the URL `id` so the events stream and preview can attach.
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
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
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
  }, [initialCodeGeneration, replayMode, searchParams, starterFiles, loadAttempt]);

  const selectedFile = useMemo(
    () => files.find((file) => file.path === selectedFilePath) ?? files[0] ?? null,
    [files, selectedFilePath]
  );

  useEffect(() => {
    if (!selectedFilePath && files[0]?.path) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath]);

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
  }, [initialCodeGeneration, replayMode, starterFiles]);

  useEffect(() => {
    if (!replayMode || !initialCodeGeneration?.artifactXml) {
      return;
    }

    const chunks = splitArtifactXmlIntoReplayChunks(initialCodeGeneration.artifactXml);
    let chunkIndex = 0;
    liveXmlRef.current = '';
    setLiveXml('');
    setActions([]);
    applyGenerationXmlFiles([]);
    setStatus('running');
    setChatMessages([
      {
        id: 'assistant-replay',
        role: 'assistant',
        content:
          'Restoring your saved project. I’ll replay the generated files and spin up a fresh preview sandbox.',
        createdAt: new Date().toISOString(),
      },
    ]);

    const interval = window.setInterval(() => {
      if (chunkIndex >= chunks.length) {
        window.clearInterval(interval);
        setStatus('completed');
        return;
      }

      const nextXml = liveXmlRef.current + (chunks[chunkIndex] ?? '');
      chunkIndex += 1;
      liveXmlRef.current = nextXml;
      setLiveXml(nextXml);

      const parsed = parseLiveBoltXml(nextXml);
      setActions(parsed.actions);
      applyGenerationXmlFiles(parsed.files, parsed.activeFilePath);
    }, 180);

    return () => {
      window.clearInterval(interval);
    };
  }, [applyGenerationXmlFiles, initialCodeGeneration?.artifactXml, replayMode]);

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
  }, [sandboxPreviewUrl, sandboxStatus]);

  useEffect(() => {
    // Project generations heartbeat the backend through useProjectPreviewPresence.
    if (!codeGeneration?.id || !sandboxId || !sandboxControl?.url || projectId) {
      return;
    }

    const heartbeatUrl = new URL('/sandbox/heartbeat', sandboxControl.url);
    heartbeatUrl.searchParams.set('codeGenerationId', codeGeneration.id);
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
  }, [codeGeneration?.id, projectId, sandboxControl, sandboxId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [actions, chatMessages, debugEvents, status, streamError]);

  useEffect(() => {
    const editor = monacoEditorRef.current;

    if (!editor || !selectedFile) {
      return;
    }

    const lineCount = editor.getModel()?.getLineCount() ?? 1;
    editor.revealLine(lineCount);
  }, [selectedFile]);

  useEffect(() => {
    const shouldConnectStream = shouldConnectCodegenStream({
      codeGenerationId: codeGeneration?.id,
      status,
      replayMode,
      sandboxStatus,
      projectId,
    });

    if (!shouldConnectStream || !codeGeneration?.id) {
      return;
    }

    const codeGenerationId = codeGeneration.id;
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
        jobId: effectiveJobId,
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
        setStatus('queued');
        return;
      }

      if (event.type === 'claimed') {
        setStatus('running');
        setWorkerId(event.workerId);
        return;
      }

      if (event.type === 'artifact_metadata') {
        setStatus('running');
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
        applyGenerationXmlFiles(parsed.files, parsed.activeFilePath);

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
          applyGenerationXmlFiles(parsed.files);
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
    applyGenerationXmlFiles,
    codeGeneration?.id,
    effectiveJobId,
    projectId,
    replayMode,
    sandboxStatus,
    status,
  ]);

  const editorPath = selectedFile?.path ?? 'No file selected';

  const handleComposerChange = useCallback((event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setComposerValue(event.target.value);
  }, []);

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

      if (!value || isSubmitting) {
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

      const createdAt = new Date().toISOString();
      setChatMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `user-${createdAt}`,
          role: 'user',
          content: value,
          createdAt,
        },
        {
          id: `assistant-${createdAt}`,
          role: 'assistant',
          content: value,
          createdAt: new Date().toISOString(),
        },
      ]);
      setComposerValue('');
    },
    [composerValue, isSubmitting, projectId, submitChange]
  );

  const handleTabChange = useCallback((value: string) => {
    setActiveWorkspaceTab(value === 'preview' ? 'preview' : 'code');
  }, []);

  const handleFileSelect = useCallback((file: GeneratedCodeFile) => {
    setSelectedFilePath(file.path);
  }, []);

  const handleEditorMount: OnMount = useCallback((editor) => {
    monacoEditorRef.current = editor;
  }, []);

  const handleRefreshClick = useCallback(() => {
    setPreviewFrameKey((key) => key + 1);
  }, []);

  const handleShowChat = useCallback(() => {
    setMobilePane('chat');
  }, []);

  const handleShowWorkspace = useCallback(() => {
    setMobilePane('workspace');
  }, []);

  const generatedFileCount = actions.filter((action) => action.type === 'file').length;
  const isPreviewReady = Boolean(sandboxPreviewUrl && sandboxStatus === 'ready');
  const sandboxStageIndex = SANDBOX_STAGES.findIndex((stage) => stage.status === sandboxStatus);
  const showSandboxStages = !sandboxStatus || isSandboxWorking(sandboxStatus);

  if (!codeGeneration && isLoadingProject) {
    return <PlaygroundSkeleton />;
  }

  if (!codeGeneration && loadError) {
    return <ContentLoadError message={loadError} onRetry={handleRetryLoad} />;
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[1600px] flex-col gap-3">
      <AppTopbar
        actions={
          <>
            <Link
              aria-label="Back to plan"
              className={topbarPillClassName}
              href={codeGeneration?.planId ? `/plan?id=${codeGeneration.planId}` : '/plan'}
            >
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Back to plan</span>
            </Link>
            {isPreviewReady && sandboxPreviewUrl ? (
              <a
                aria-label="Open app in new tab"
                className={topbarPrimaryPillClassName}
                href={sandboxPreviewUrl}
                rel="noreferrer"
                target="_blank"
              >
                <ExternalLinkIcon className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Open app</span>
              </a>
            ) : null}
          </>
        }
        section="Playground"
        status={
          <StatusPill
            busy={status === 'running'}
            label={getStatusLabel(status)}
            tone={getJobStatusTone(status)}
          />
        }
        title={artifactTitle}
      />

      <div
        aria-label="Choose pane"
        className="border-line bg-paper/80 shadow-soft mx-auto flex w-full max-w-xs shrink-0 rounded-full border p-1 md:hidden"
        role="group"
      >
        <button
          aria-pressed={mobilePane === 'chat'}
          className={cn(
            'focus-visible:shadow-glow flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors focus-visible:outline-none',
            mobilePane === 'chat' ? 'bg-coral text-white' : 'text-ink-soft'
          )}
          onClick={handleShowChat}
          type="button"
        >
          <MessageCircleIcon className="size-4" aria-hidden="true" />
          Chat
        </button>
        <button
          aria-pressed={mobilePane === 'workspace'}
          className={cn(
            'focus-visible:shadow-glow flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors focus-visible:outline-none',
            mobilePane === 'workspace' ? 'bg-coral text-white' : 'text-ink-soft'
          )}
          onClick={handleShowWorkspace}
          type="button"
        >
          <CodeIcon className="size-4" aria-hidden="true" />
          Workspace
        </button>
      </div>

      <div className="min-h-0 flex-1">
        <ResizablePanelGroup direction="horizontal">
          <ResizablePanel
            className={cn('md:pr-1.5', mobilePane !== 'chat' && 'max-md:hidden')}
            defaultSize={32}
            minSize={24}
          >
            <section
              aria-label="Builder chat"
              className="border-line bg-paper shadow-soft flex h-full flex-col overflow-hidden rounded-[24px] border"
            >
              <div className="border-line-soft flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="bg-lilac-soft flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full">
                    <Mascot className={cn('size-7', status === 'running' && 'animate-float')} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-ink text-sm leading-tight font-semibold">Builder chat</p>
                    <p className="text-ink-faint truncate text-xs leading-tight">
                      {getChatSubtitle(status)}
                    </p>
                  </div>
                </div>
                {workerId ? (
                  <span
                    className="bg-cream-deep text-ink-faint max-w-[140px] truncate rounded-full px-2 py-0.5 font-mono text-[11px]"
                    title={workerId}
                  >
                    {workerId}
                  </span>
                ) : null}
              </div>
              <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
                <div className="grid gap-3 p-3.5">
                  {chatMessages.map((message) =>
                    message.role === 'user' ? (
                      <div className="flex justify-end" key={message.id}>
                        <div className="bg-coral-soft text-ink max-w-[85%] rounded-[20px] rounded-br-md px-3.5 py-2 text-sm leading-6 whitespace-pre-wrap">
                          {message.content}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2" key={message.id}>
                        <span className="bg-coral mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[10px] text-white">
                          <SparklesIcon className="size-3.5" aria-hidden="true" />
                        </span>
                        <div className="border-line bg-paper text-ink-soft max-w-[85%] rounded-[20px] rounded-tl-md border px-3.5 py-2 text-sm leading-6 whitespace-pre-wrap">
                          {message.content}
                        </div>
                      </div>
                    )
                  )}

                  <div className="border-lilac/20 bg-lilac-soft/60 rounded-[18px] border p-3">
                    <div className="text-ink flex items-center gap-2 text-sm font-medium">
                      <span className="bg-paper text-lilac-deep flex size-7 items-center justify-center rounded-[10px]">
                        {status === 'running' ? (
                          <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <TerminalIcon className="size-3.5" aria-hidden="true" />
                        )}
                      </span>
                      Generation stream
                    </div>
                    <p className="text-ink-soft mt-2 text-[13px] leading-5">
                      Starter template loaded. XML chunks overwrite matching template files and
                      create new files as the model responds.
                    </p>
                  </div>

                  {actions.length ? (
                    <ol className="grid gap-1.5">
                      {actions.map((action, index) => {
                        const isActive = status === 'running' && index === actions.length - 1;

                        return (
                          <li
                            className={cn(
                              'flex items-center gap-3 rounded-[16px] border px-2.5 py-2 transition-colors',
                              isActive
                                ? 'border-coral/30 bg-coral-soft/40'
                                : 'border-line-soft bg-cream/60'
                            )}
                            key={action.id}
                          >
                            {action.type === 'file' ? (
                              <FileTypeIcon path={action.filePath} tile />
                            ) : (
                              <span className="bg-cream-deep text-ink-soft flex size-8 shrink-0 items-center justify-center rounded-[10px]">
                                {action.type === 'shell' ? (
                                  <TerminalIcon className="size-4" aria-hidden="true" />
                                ) : (
                                  <CodeIcon className="size-4" aria-hidden="true" />
                                )}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-ink truncate font-mono text-[12.5px] font-medium">
                                {formatActionLabel(action)}
                              </p>
                              <p className="text-ink-faint truncate text-xs">
                                {getActionStatement(action, starterPaths)}
                              </p>
                            </div>
                            {isActive ? (
                              <Loader2Icon
                                className="text-coral size-4 shrink-0 animate-spin"
                                aria-label="In progress"
                              />
                            ) : (
                              <CheckIcon
                                className="text-sage-deep size-4 shrink-0"
                                aria-label="Done"
                              />
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <div className="border-line rounded-[18px] border border-dashed p-4">
                      <p className="text-ink-soft text-sm">
                        Waiting for the code generation worker...
                      </p>
                      <div className="mt-3 grid gap-2" aria-hidden="true">
                        <span className="animate-shimmer h-2.5 w-3/4 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]" />
                        <span className="animate-shimmer h-2.5 w-1/2 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]" />
                      </div>
                    </div>
                  )}
                  {debugEvents.slice(-8).map((event) => (
                    <div
                      className={cn(
                        'flex items-start gap-2 rounded-[12px] px-2.5 py-1.5 text-xs leading-5',
                        event.level === 'error'
                          ? 'bg-blush-soft text-ink'
                          : event.level === 'warn'
                            ? 'bg-sun-soft text-ink'
                            : 'bg-cream-deep/50 text-ink-soft'
                      )}
                      key={event.id}
                    >
                      <span
                        className={cn(
                          'mt-1.5 size-1.5 shrink-0 rounded-full',
                          event.level === 'error'
                            ? 'bg-blush'
                            : event.level === 'warn'
                              ? 'bg-sun'
                              : 'bg-sky'
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-ink font-mono text-[11px] font-medium">
                          {event.stage}
                        </div>
                        <div className="break-words">{event.message}</div>
                      </div>
                    </div>
                  ))}
                  {streamError ? (
                    <p className="border-blush/40 bg-blush-soft text-ink flex items-start gap-2 rounded-[18px] border px-4 py-3 text-sm font-medium">
                      <TriangleAlertIcon
                        className="text-coral-deep mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      {streamError}
                    </p>
                  ) : null}
                  {status === 'completed' ? (
                    <div className="border-sage/30 bg-sage-soft text-sage-deep flex items-center gap-2 rounded-[18px] border px-4 py-3 text-sm font-medium">
                      <CheckCircle2Icon className="size-4" aria-hidden="true" />
                      Code generation completed.
                    </div>
                  ) : null}
                  <div ref={chatEndRef} />
                </div>
              </ScrollArea>
              <form
                className="border-line-soft shrink-0 border-t p-3"
                onSubmit={handleSubmitChatMessage}
              >
                <div className="border-line bg-cream focus-within:border-coral/40 focus-within:shadow-glow flex items-end gap-2 rounded-[24px] border p-1.5 pl-3 transition-shadow">
                  <Textarea
                    aria-label="Ask for a change"
                    className="text-ink placeholder:text-ink-faint max-h-28 min-h-9 resize-none border-0 bg-transparent px-1 py-2 text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent"
                    onChange={handleComposerChange}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Ask for a change..."
                    rows={1}
                    value={composerValue}
                  />
                  <button
                    aria-label="Send message"
                    className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow flex size-9 shrink-0 items-center justify-center rounded-full text-white transition-colors focus-visible:outline-none disabled:opacity-60"
                    disabled={isSubmitting}
                    type="submit"
                  >
                    {isSubmitting ? (
                      <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ArrowUpIcon className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-ink-faint mt-1.5 px-3 text-[11px]">
                  Enter to send · Shift + Enter for a new line
                </p>
              </form>
            </section>
          </ResizablePanel>

          <ResizableHandle
            className="group/handle [&>div]:bg-line hover:[&>div]:bg-coral/50 w-1 bg-transparent max-md:hidden [&>div]:h-10 [&>div]:w-1 [&>div]:rounded-full [&>div]:transition-colors"
            withHandle
          />

          <ResizablePanel
            className={cn('md:pl-1.5', mobilePane !== 'workspace' && 'max-md:hidden')}
            defaultSize={68}
            minSize={42}
          >
            <Tabs
              className="border-line bg-paper shadow-soft flex h-full min-w-0 flex-col gap-0 overflow-hidden rounded-[24px] border"
              onValueChange={handleTabChange}
              value={activeWorkspaceTab}
            >
              <div className="border-line-soft flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3">
                <TabsList className="bg-cream-deep h-9 rounded-full p-1 group-data-horizontal/tabs:h-9">
                  <TabsTrigger className={segmentTriggerClassName} value="code">
                    <CodeIcon className="size-4" aria-hidden="true" />
                    Code
                  </TabsTrigger>
                  <TabsTrigger className={segmentTriggerClassName} value="preview">
                    <MonitorIcon className="size-4" aria-hidden="true" />
                    Preview
                  </TabsTrigger>
                </TabsList>
                <div className="flex min-w-0 items-center gap-2">
                  {activeWorkspaceTab === 'preview' && sandboxTemplate ? (
                    <span className="text-ink-faint hidden min-w-0 truncate font-mono text-xs md:block">
                      {sandboxTemplate}
                    </span>
                  ) : null}
                  <StatusPill
                    busy={isSandboxWorking(sandboxStatus)}
                    label={getSandboxStatusLabel(sandboxStatus, 'Preview pending')}
                    tone={getSandboxTone(sandboxStatus)}
                  />
                </div>
              </div>

              <TabsContent className="min-h-0 flex-1" value="code">
                <div className="flex h-full min-h-0 flex-col md:flex-row">
                  <aside
                    aria-label="Project files"
                    className="border-line-soft bg-cream/60 flex max-h-40 shrink-0 flex-col border-b md:max-h-none md:w-[240px] md:border-r md:border-b-0"
                  >
                    <div className="text-ink-faint flex h-9 shrink-0 items-center justify-between px-4 text-[11px] font-semibold tracking-[0.08em] uppercase">
                      <span>Files</span>
                      <span className="border-line bg-paper rounded-full border px-1.5 font-mono text-[10px] tracking-normal">
                        {files.length}
                      </span>
                    </div>
                    <div className="min-h-0 flex-1">
                      <FolderExplorer
                        files={files}
                        onFileSelect={handleFileSelect}
                        selectedFile={selectedFile?.path}
                      />
                    </div>
                  </aside>
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                    <div className="border-line-soft bg-cream/40 flex h-10 shrink-0 items-end gap-2 border-b px-2">
                      <div className="border-line border-b-paper bg-paper text-ink -mb-px flex h-8 min-w-0 items-center gap-2 rounded-t-[12px] border px-3 font-mono text-xs">
                        <FileTypeIcon path={selectedFile?.path} />
                        <span className="truncate">{editorPath}</span>
                      </div>
                      <span className="text-ink-faint mb-2 ml-auto hidden shrink-0 items-center gap-1.5 text-[11px] sm:flex">
                        {status === 'running' ? (
                          <>
                            <span className="bg-coral size-1.5 animate-pulse rounded-full" />
                            Streaming
                          </>
                        ) : (
                          <>
                            <LockIcon className="size-3" aria-hidden="true" />
                            Read-only
                          </>
                        )}
                      </span>
                    </div>
                    <div className="min-h-0 flex-1">
                      {selectedFile ? (
                        <MonacoEditor
                          beforeMount={defineMonacoWarmTheme}
                          height="100%"
                          language={selectedFile.language ?? 'plaintext'}
                          loading={<EditorSkeleton />}
                          onMount={handleEditorMount}
                          options={{
                            minimap: { enabled: false },
                            readOnly: true,
                            scrollBeyondLastLine: false,
                            fontSize: 13,
                            lineHeight: 21,
                            wordWrap: 'on',
                            automaticLayout: true,
                            padding: { top: 12, bottom: 12 },
                            overviewRulerBorder: false,
                          }}
                          path={selectedFile.path}
                          theme={MONACO_WARM_THEME}
                          value={selectedFile.content}
                        />
                      ) : (
                        <div className="text-ink-faint flex h-full items-center justify-center p-6 text-center text-sm">
                          Files will appear as XML chunks stream in.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent className="bg-cream/50 min-h-0 flex-1 p-2 sm:p-3" value="preview">
                {sandboxPreviewUrl && sandboxStatus === 'ready' ? (
                  <div className="border-line bg-paper shadow-soft flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border">
                    <div className="border-line-soft bg-cream-deep/40 flex h-11 shrink-0 items-center gap-3 border-b px-3">
                      <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                        <span className="bg-coral size-2.5 rounded-full" />
                        <span className="bg-sun size-2.5 rounded-full" />
                        <span className="bg-sage size-2.5 rounded-full" />
                      </div>
                      <div className="border-line bg-paper text-ink-soft flex h-7 min-w-0 flex-1 items-center gap-2 rounded-full border px-3 font-mono text-xs">
                        <LockIcon className="text-sage-deep size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{sandboxPreviewUrl}</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          aria-label="Refresh preview"
                          className={iconButtonClassName}
                          onClick={handleRefreshClick}
                          type="button"
                        >
                          <RefreshCwIcon className="size-4" aria-hidden="true" />
                        </button>
                        <a
                          aria-label="Open preview in new tab"
                          className={iconButtonClassName}
                          href={sandboxPreviewUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <ExternalLinkIcon className="size-4" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                    <PreviewFrame
                      key={`${sandboxPreviewUrl}-${previewFrameKey}`}
                      src={sandboxPreviewUrl}
                    />
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center p-4 sm:p-6">
                    <div className="border-line bg-paper shadow-soft relative w-full max-w-md overflow-hidden rounded-[24px] border p-6 text-center">
                      <div className="bg-aurora absolute inset-0 opacity-70" aria-hidden="true" />
                      <div className="relative">
                        <Mascot
                          className={cn(
                            'mx-auto size-20',
                            isSandboxWorking(sandboxStatus) && 'animate-float'
                          )}
                        />
                        <h2 className="font-display text-ink mt-3 flex items-center justify-center gap-2 text-3xl leading-tight">
                          {isSandboxWorking(sandboxStatus) ? (
                            <Loader2Icon
                              className="text-coral size-5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : null}
                          {getSandboxStatusLabel(sandboxStatus, 'Preview pending')}
                        </h2>
                        <p className="text-ink-soft mt-2 text-sm leading-6">
                          {sandboxError ??
                            'The preview will appear after generation, E2B file sync, install, build, and app startup complete.'}
                        </p>
                        {showSandboxStages ? (
                          <ol className="mt-5 flex items-start justify-center gap-1.5">
                            {SANDBOX_STAGES.map((stage, index) => (
                              <li
                                className="flex w-14 flex-col items-center gap-1.5"
                                key={stage.status}
                              >
                                <span
                                  className={cn(
                                    'h-1.5 w-full rounded-full',
                                    index < sandboxStageIndex && 'bg-sage',
                                    index === sandboxStageIndex && 'bg-coral animate-pulse',
                                    index > sandboxStageIndex && 'bg-line'
                                  )}
                                />
                                <span
                                  className={cn(
                                    'text-[11px]',
                                    index === sandboxStageIndex
                                      ? 'text-ink font-medium'
                                      : 'text-ink-faint'
                                  )}
                                >
                                  {stage.label}
                                </span>
                              </li>
                            ))}
                          </ol>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )}
              </TabsContent>

              <div className="border-line-soft bg-cream/50 text-ink-faint flex h-9 shrink-0 items-center justify-between gap-3 border-t px-4 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      status === 'running' ? 'bg-sky animate-pulse' : 'bg-sage'
                    )}
                    aria-hidden="true"
                  />
                  {files.length} files · {generatedFileCount} generated
                </span>
                <span className="shrink-0 font-mono text-[11px]">
                  {receivedRawChunkIndexesRef.current.size} chunks · {liveXml.length} chars
                </span>
              </div>
            </Tabs>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
};
