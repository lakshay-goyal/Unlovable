'use client';

import {
  getCodeGenerationStatusLabel as getStatusLabel,
  getSandboxStatusLabel,
  isSandboxWorking,
} from '@repo/product-formatters';
import { Badge } from '@repo/ui-web/components/badge';
import { Button } from '@repo/ui-web/components/button';
import { Card } from '@repo/ui-web/components/card';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@repo/ui-web/components/resizable';
import { ScrollArea } from '@repo/ui-web/components/scroll-area';
import { Separator } from '@repo/ui-web/components/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/tabs';
import { Textarea } from '@repo/ui-web/components/textarea';
import { cn } from '@repo/ui-web/lib/utils';
import {
  CheckCircle2Icon,
  CodeIcon,
  ExternalLinkIcon,
  FileCodeIcon,
  Loader2Icon,
  MonitorIcon,
  RefreshCwIcon,
  SendIcon,
  TerminalIcon,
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
  CodeGenerationStreamEvent,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/types';

import { splitArtifactXmlIntoReplayChunks } from '../utils/replay-artifact-xml';

import { FolderExplorer, getLanguageFromPath } from './folder-explorer';

import type { OnMount } from '@monaco-editor/react';

import { getBackendUrl, fetchBackend } from '@/shared/api/backend-api';

const MonacoEditor = dynamic(async () => await import('@monaco-editor/react'), {
  ssr: false,
});

const DEFAULT_SANDBOX_HEARTBEAT_INTERVAL_MS = 60_000;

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

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

interface CodegenDebugEvent {
  id: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  stage: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

// Timestamps alone collide when multiple events arrive in the same
// millisecond (e.g. consecutive sandbox stdout logs), so React keys need a
// monotonic sequence to stay unique.
let debugEventSequence = 0;

function createDebugEventId(prefix: string) {
  debugEventSequence += 1;

  return `${prefix}-${debugEventSequence}`;
}

interface ParsedXmlState {
  actions: GeneratedCodeAction[];
  files: GeneratedCodeFile[];
  activeFilePath: string | null;
  errors: CodegenDebugEvent[];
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

    let cancelled = false;

    void (async () => {
      const response = await fetchBackend(`/api/code-generations/${encodeURIComponent(id)}`);
      const payload = (await response.json().catch(() => null)) as CodeGenerationResponse | null;
      // Error envelopes omit `data`; the success type marks it required, so the
      // chain trips no-unnecessary-condition despite being needed at runtime.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      const hydrated = payload?.data?.codeGeneration ?? null;

      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- reassigned by cleanup
      if (cancelled || !hydrated) {
        return;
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
    })();

    return () => {
      cancelled = true;
    };
  }, [initialCodeGeneration, replayMode, searchParams, starterFiles]);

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
    setFiles(starterFiles);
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
      setFiles(mergeTemplateAndGeneratedFiles(starterFiles, parsed.files));

      if (parsed.activeFilePath) {
        setSelectedFilePath(parsed.activeFilePath);
      }
    }, 180);

    return () => {
      window.clearInterval(interval);
    };
  }, [initialCodeGeneration?.artifactXml, replayMode, starterFiles]);

  useEffect(() => {
    if (!replayMode || !codeGeneration?.id) {
      return;
    }

    void fetchBackend(
      `/api/code-generations/${encodeURIComponent(codeGeneration.id)}/restore-preview`,
      {
        method: 'POST',
      }
    ).catch(() => null);
  }, [codeGeneration?.id, replayMode]);

  useEffect(() => {
    if (sandboxStatus === 'ready' && sandboxPreviewUrl) {
      setActiveWorkspaceTab('preview');
    }
    sandboxStatusRef.current = sandboxStatus;
  }, [sandboxPreviewUrl, sandboxStatus]);

  useEffect(() => {
    if (!codeGeneration?.id || !sandboxId || !sandboxControl?.url) {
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
  }, [codeGeneration?.id, sandboxControl, sandboxId]);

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
    const shouldConnectStream =
      Boolean(codeGeneration?.id) &&
      status !== 'failed' &&
      (!replayMode ? status !== 'completed' : sandboxStatus !== 'ready');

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
      const event = JSON.parse(message.data as string) as CodeGenerationStreamEvent;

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
        setFiles(mergeTemplateAndGeneratedFiles(starterFiles, parsed.files));

        if (parsed.activeFilePath) {
          setSelectedFilePath(parsed.activeFilePath);
        }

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
          setFiles(mergeTemplateAndGeneratedFiles(starterFiles, parsed.files));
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
  }, [codeGeneration?.id, effectiveJobId, replayMode, sandboxStatus, starterFiles, status]);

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

      if (!value) {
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
    [composerValue]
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

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#ff4b0a]">Playground</p>
          <h1 className="truncate text-2xl font-semibold tracking-normal">{artifactTitle}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            className={cn(
              status === 'failed' && 'bg-red-50 text-red-700',
              status === 'completed' && 'bg-green-50 text-green-700'
            )}
            variant="secondary"
          >
            {status === 'running' ? (
              <Loader2Icon className="size-3 animate-spin" aria-hidden="true" />
            ) : null}
            {getStatusLabel(status)}
          </Badge>
          <Button asChild variant="outline">
            <Link href={codeGeneration?.planId ? `/plan?id=${codeGeneration.planId}` : '/plan'}>
              Back to plan
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-h-0 flex-1 overflow-hidden rounded-lg border-[#e6e6e4] bg-white shadow-[0_22px_55px_rgba(36,36,36,0.08)]">
        <ResizablePanelGroup direction="horizontal">
          <ResizablePanel defaultSize={32} minSize={24}>
            <div className="flex h-full flex-col">
              <div className="flex h-12 items-center justify-between border-b border-[#eeeeec] px-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <CodeIcon className="size-4 text-[#ff4b0a]" />
                  Builder chat
                </div>
                {workerId ? (
                  <span className="max-w-[160px] truncate font-mono text-xs text-[#898989]">
                    {workerId}
                  </span>
                ) : null}
              </div>
              <ScrollArea className="min-h-0 flex-1">
                <div className="grid gap-3 p-4">
                  {chatMessages.map((message) => (
                    <div
                      className={cn(
                        'max-w-[88%] rounded-lg px-3 py-2 text-sm leading-6',
                        message.role === 'user'
                          ? 'ml-auto bg-[#ff4b0a] text-white'
                          : 'border border-[#eeeeec] bg-white text-[#4f4f4a]'
                      )}
                      key={message.id}
                    >
                      {message.content}
                    </div>
                  ))}

                  <div className="rounded-lg border border-[#eeeeec] bg-[#fffaf7] p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#252525]">
                      {status === 'running' ? (
                        <Loader2Icon className="size-4 animate-spin text-[#ff4b0a]" />
                      ) : (
                        <TerminalIcon className="size-4 text-[#ff4b0a]" />
                      )}
                      Generation stream
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[#6f6f68]">
                      Starter template loaded. XML chunks overwrite matching template files and
                      create new files as the model responds.
                    </p>
                  </div>

                  {actions.length ? (
                    actions.map((action) => (
                      <div
                        className={cn(
                          'rounded-lg border p-3',
                          action.type === 'file'
                            ? 'border-[#ffe0d3] bg-[#fffaf7]'
                            : 'border-[#eeeeec] bg-[#fafafa]'
                        )}
                        key={action.id}
                      >
                        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[#252525]">
                          {action.type === 'file' ? (
                            <FileCodeIcon className="size-4 text-[#ff4b0a]" />
                          ) : action.type === 'shell' ? (
                            <TerminalIcon className="size-4 text-[#ff4b0a]" />
                          ) : (
                            <CodeIcon className="size-4 text-[#ff4b0a]" />
                          )}
                          <span className="truncate">{formatActionLabel(action)}</span>
                        </div>
                        <p className="text-sm leading-6 text-[#6f6f68]">
                          {getActionStatement(action, starterPaths)}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-lg border border-dashed border-[#d8d8d4] p-4 text-sm text-[#6f6f68]">
                      Waiting for the code generation worker...
                    </div>
                  )}
                  {debugEvents.slice(-8).map((event) => (
                    <div
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs leading-5',
                        event.level === 'error'
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : event.level === 'warn'
                            ? 'border-amber-200 bg-amber-50 text-amber-700'
                            : 'border-[#eeeeec] bg-[#fafafa] text-[#6f6f68]'
                      )}
                      key={event.id}
                    >
                      <div className="font-medium text-[#252525]">{event.stage}</div>
                      <div>{event.message}</div>
                    </div>
                  ))}
                  {streamError ? (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                      {streamError}
                    </p>
                  ) : null}
                  {status === 'completed' ? (
                    <div className="flex items-center gap-2 rounded-lg border border-green-100 bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
                      <CheckCircle2Icon className="size-4" />
                      Code generation completed.
                    </div>
                  ) : null}
                  <div ref={chatEndRef} />
                </div>
              </ScrollArea>
              <form
                className="border-t border-[#eeeeec] bg-white p-3"
                onSubmit={handleSubmitChatMessage}
              >
                <div className="flex items-end gap-2 rounded-lg border border-[#e6e6e4] bg-[#fbfbfa] p-2">
                  <Textarea
                    className="max-h-28 min-h-10 resize-none border-0 bg-transparent p-2 shadow-none focus-visible:ring-0"
                    onChange={handleComposerChange}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Ask for a change..."
                    rows={1}
                    value={composerValue}
                  />
                  <Button
                    aria-label="Send message"
                    className="bg-[#ff4b0a] text-white hover:bg-[#e64205]"
                    size="icon"
                    type="submit"
                  >
                    <SendIcon className="size-4" />
                  </Button>
                </div>
              </form>
            </div>
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize={68} minSize={42}>
            <Tabs
              className="flex h-full min-w-0 flex-col gap-0"
              onValueChange={handleTabChange}
              value={activeWorkspaceTab}
            >
              <div className="flex h-12 items-center justify-between gap-3 border-b border-[#eeeeec] px-4">
                <TabsList className="h-8 bg-[#f1f1ef]">
                  <TabsTrigger value="code">
                    <FileCodeIcon className="size-4" />
                    Code
                  </TabsTrigger>
                  <TabsTrigger value="preview">
                    <MonitorIcon className="size-4" />
                    Preview
                  </TabsTrigger>
                </TabsList>
                <div className="flex min-w-0 items-center gap-2">
                  <Badge
                    className={cn(
                      sandboxStatus === 'ready' && 'bg-green-50 text-green-700',
                      sandboxStatus === 'failed' && 'bg-red-50 text-red-700',
                      sandboxStatus === 'unsupported' && 'bg-amber-50 text-amber-700'
                    )}
                    variant="secondary"
                  >
                    {isSandboxWorking(sandboxStatus) ? (
                      <Loader2Icon className="size-3 animate-spin" aria-hidden="true" />
                    ) : null}
                    {getSandboxStatusLabel(sandboxStatus, 'Preview pending')}
                  </Badge>
                  {activeWorkspaceTab === 'code' ? (
                    <span className="min-w-0 truncate font-mono text-xs text-[#898989]">
                      {editorPath}
                    </span>
                  ) : sandboxTemplate ? (
                    <span className="hidden min-w-0 truncate font-mono text-xs text-[#898989] md:block">
                      {sandboxTemplate}
                    </span>
                  ) : null}
                </div>
              </div>

              <TabsContent className="min-h-0 flex-1" value="code">
                <div className="grid h-full min-h-0 grid-cols-[260px_1fr]">
                  <div className="min-h-0 border-r border-[#eeeeec] bg-[#fbfbfa]">
                    <FolderExplorer
                      files={files}
                      onFileSelect={handleFileSelect}
                      selectedFile={selectedFile?.path}
                    />
                  </div>
                  <div className="min-w-0">
                    {selectedFile ? (
                      <MonacoEditor
                        height="100%"
                        language={selectedFile.language ?? 'plaintext'}
                        onMount={handleEditorMount}
                        options={{
                          minimap: { enabled: false },
                          readOnly: true,
                          scrollBeyondLastLine: false,
                          fontSize: 13,
                          lineHeight: 21,
                          wordWrap: 'on',
                          automaticLayout: true,
                        }}
                        path={selectedFile.path}
                        theme="vs-light"
                        value={selectedFile.content}
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-[#898989]">
                        Files will appear as XML chunks stream in.
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent className="min-h-0 flex-1 bg-[#f7f7f6]" value="preview">
                {sandboxPreviewUrl && sandboxStatus === 'ready' ? (
                  <div className="flex h-full min-h-0 flex-col">
                    <div className="flex h-11 items-center justify-between gap-3 border-b border-[#eeeeec] bg-white px-4">
                      <span className="min-w-0 truncate font-mono text-xs text-[#6f6f68]">
                        {sandboxPreviewUrl}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          aria-label="Refresh preview"
                          onClick={handleRefreshClick}
                          size="icon"
                          type="button"
                          variant="outline"
                        >
                          <RefreshCwIcon className="size-4" />
                        </Button>
                        <Button asChild size="icon" variant="outline">
                          <a
                            aria-label="Open preview in new tab"
                            href={sandboxPreviewUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            <ExternalLinkIcon className="size-4" />
                          </a>
                        </Button>
                      </div>
                    </div>
                    <iframe
                      className="h-full w-full flex-1 border-0 bg-white"
                      key={previewFrameKey}
                      sandbox="allow-forms allow-modals allow-popups allow-scripts allow-same-origin"
                      src={sandboxPreviewUrl}
                      title="Generated app preview"
                    />
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center p-6">
                    <div className="w-full max-w-md rounded-lg border border-[#e6e6e4] bg-white p-5 text-center shadow-sm">
                      <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-[#fff1ea] text-[#ff4b0a]">
                        {isSandboxWorking(sandboxStatus) ? (
                          <Loader2Icon className="size-5 animate-spin" />
                        ) : (
                          <MonitorIcon className="size-5" />
                        )}
                      </div>
                      <h2 className="mt-4 text-base font-semibold tracking-normal text-[#252525]">
                        {getSandboxStatusLabel(sandboxStatus, 'Preview pending')}
                      </h2>
                      <p className="mt-2 text-sm leading-6 text-[#6f6f68]">
                        {sandboxError ??
                          'The preview will appear after generation, E2B file sync, install, build, and app startup complete.'}
                      </p>
                    </div>
                  </div>
                )}
              </TabsContent>

              <Separator />
              <div className="flex h-9 items-center justify-between px-4 text-xs text-[#898989]">
                <span>
                  {files.length} files · {actions.filter((action) => action.type === 'file').length}{' '}
                  generated
                </span>
                <span>
                  {receivedRawChunkIndexesRef.current.size} chunks · {liveXml.length} chars
                </span>
              </div>
            </Tabs>
          </ResizablePanel>
        </ResizablePanelGroup>
      </Card>
    </div>
  );
};
