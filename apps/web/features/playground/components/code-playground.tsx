"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { OnMount } from "@monaco-editor/react";
import {
  CheckCircle2Icon,
  CodeIcon,
  FileCodeIcon,
  Loader2Icon,
  SendIcon,
  TerminalIcon,
} from "lucide-react";

import { Badge } from "@repo/ui-web/components/badge";
import { Button } from "@repo/ui-web/components/button";
import { Card } from "@repo/ui-web/components/card";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@repo/ui-web/components/resizable";
import { ScrollArea } from "@repo/ui-web/components/scroll-area";
import { Separator } from "@repo/ui-web/components/separator";
import { Textarea } from "@repo/ui-web/components/textarea";
import { cn } from "@repo/ui-web/lib/utils";

import type {
  CodeGeneration,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from "@/features/plan/types/plan";
import { FolderExplorer, getLanguageFromPath } from "./folder-explorer";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
});

const BASIC_TEMPLATE_FILES: GeneratedCodeFile[] = [
  {
    path: "package.json",
    language: "json",
    content: `{
  "name": "unlovable-generated-app",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "lucide-react": "^0.468.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "tailwindcss": "^4.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^5.0.0",
    "vite": "^7.0.0"
  }
}`,
  },
  {
    path: "vite.config.js",
    language: "javascript",
    content: `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
});`,
  },
  {
    path: "index.html",
    language: "html",
    content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Generated App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`,
  },
  {
    path: "src/main.jsx",
    language: "javascript",
    content: `import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);`,
  },
  {
    path: "src/App.jsx",
    language: "javascript",
    content: `export default function App() {
  return (
    <main className="min-h-screen bg-[#f7f7f6] px-6 py-10 text-[#252525]">
      <section className="mx-auto max-w-5xl rounded-lg border border-[#e6e6e4] bg-white p-8 shadow-sm">
        <p className="text-sm font-medium text-[#ff4b0a]">Generated project</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          Your app is being built
        </h1>
        <p className="mt-4 max-w-2xl text-[#6f6f68]">
          This starter template appears immediately while the code generation
          worker streams XML chunks that replace and extend these files.
        </p>
      </section>
    </main>
  );
}`,
  },
  {
    path: "src/index.css",
    language: "css",
    content: `@import "tailwindcss";

@layer base {
  body {
    margin: 0;
    background: #f7f7f6;
    color: #252525;
    font-family:
      Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
      "Segoe UI", sans-serif;
  }
}`,
  },
  {
    path: ".gitignore",
    language: "plaintext",
    content: `node_modules
dist
*.local
.DS_Store`,
  },
  {
    path: "README.md",
    language: "markdown",
    content: `# Generated App

This starter codebase is shown immediately while the AI-generated XML stream
updates files live in the playground.`,
  },
];

const BASIC_TEMPLATE_PATHS = new Set(
  BASIC_TEMPLATE_FILES.map((file) => file.path),
);

type StoredStream = {
  url?: string;
  token?: string;
  expiresAt?: string;
};

type CodeGenerationStreamEvent =
  | {
      type: "queued" | "heartbeat";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      message?: string;
      createdAt: string;
    }
  | {
      type: "claimed";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "artifact_metadata";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      artifactId: string;
      title: string;
      createdAt: string;
    }
  | {
      type: "xml_chunk";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: "stage_log";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      stage: string;
      level: "debug" | "info" | "warn" | "error";
      message: string;
      metadata?: Record<string, string | number | boolean | null>;
      createdAt: string;
    }
  | {
      type: "completed";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      filesCount: number;
      actionsCount: number;
      createdAt: string;
    }
  | {
      type: "error";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    };

function getStoredStream(jobId: string) {
  try {
    const value = sessionStorage.getItem(`codegen-stream:${jobId}`);

    return value ? (JSON.parse(value) as StoredStream) : null;
  } catch {
    return null;
  }
}

function getStatusLabel(status?: string) {
  switch (status) {
    case "queued":
      return "Queued";
    case "assigned":
      return "Assigned";
    case "running":
      return "Building";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    default:
      return "Saved";
  }
}

function mergeTemplateAndGeneratedFiles(generatedFiles: GeneratedCodeFile[]) {
  const filesByPath = new Map<string, GeneratedCodeFile>();

  BASIC_TEMPLATE_FILES.forEach((file) => filesByPath.set(file.path, file));
  generatedFiles.forEach((file) => filesByPath.set(file.path, file));

  return Array.from(filesByPath.values());
}

function formatActionLabel(action: GeneratedCodeAction) {
  if (action.type === "file") {
    return action.filePath ?? "File";
  }

  if (action.type === "shell") {
    return "Shell command";
  }

  return "Assistant";
}

function getActionStatement(action: GeneratedCodeAction) {
  if (action.type === "file" && action.filePath) {
    const verb = BASIC_TEMPLATE_PATHS.has(action.filePath)
      ? "Updating"
      : "Creating";
    const status = action.content ? `${action.content.length} chars streamed` : "opening file";

    return `${verb} ${action.filePath} · ${status}`;
  }

  if (action.type === "shell") {
    return "Preparing project command";
  }

  if (action.type === "chatbot-header") {
    return "Starting the build";
  }

  if (action.type === "chatbot-footer") {
    return "Finishing the build";
  }

  return "Processing build step";
}

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

type CodegenDebugEvent = {
  id: string;
  level: "debug" | "info" | "warn" | "error";
  stage: string;
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
};

type ParsedXmlState = {
  actions: GeneratedCodeAction[];
  files: GeneratedCodeFile[];
  activeFilePath: string | null;
  errors: CodegenDebugEvent[];
};

function parseAttributes(value: string) {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ""] = (match[2] ?? "")
      .replaceAll("&quot;", '"')
      .replaceAll("&apos;", "'")
      .replaceAll("&gt;", ">")
      .replaceAll("&lt;", "<")
      .replaceAll("&amp;", "&");
  }

  return attrs;
}

function normalizeActionType(value?: string): GeneratedCodeAction["type"] {
  if (
    value === "chatbot-header" ||
    value === "chatbot-footer" ||
    value === "shell" ||
    value === "file"
  ) {
    return value;
  }

  return "shell";
}

function parseLiveBoltXml(xml: string): ParsedXmlState {
  const actions: GeneratedCodeAction[] = [];
  const files = new Map<string, GeneratedCodeFile>();
  const errors: CodegenDebugEvent[] = [];
  const actionRegex =
    /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
  let actionIndex = 0;
  let lastCompleteActionEnd = 0;
  let match: RegExpExecArray | null;
  let activeFilePath: string | null = null;

  try {
    while ((match = actionRegex.exec(xml))) {
      const attrs = parseAttributes(match[1] ?? "");
      const type = normalizeActionType(attrs.type);
      const content = match[2] ?? "";
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);
      actionIndex += 1;
      lastCompleteActionEnd = actionRegex.lastIndex;

      if (type === "file" && attrs.filePath) {
        files.set(attrs.filePath, {
          path: attrs.filePath,
          content,
          language: getLanguageFromPath(attrs.filePath),
        });
      }
    }

    const tail = xml.slice(lastCompleteActionEnd);
    const activeMatch = tail.match(/<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*)$/);

    if (activeMatch) {
      const attrs = parseAttributes(activeMatch[1] ?? "");
      const type = normalizeActionType(attrs.type);
      const content = activeMatch[2] ?? "";
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content,
      };
      actions.push(action);

      if (type === "file" && attrs.filePath) {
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
      id: `parse-error-${Date.now()}`,
      level: "error",
      stage: "frontend.xml.parse",
      message:
        error instanceof Error ? error.message : "Unable to parse XML chunk.",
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
  if (process.env.NODE_ENV === "production") {
    return;
  }

  console.info("[codegen-playground]", {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export function CodePlayground({
  initialCodeGeneration,
  jobId,
}: {
  initialCodeGeneration: CodeGeneration | null;
  jobId: string | null;
}) {
  const [codeGeneration, setCodeGeneration] = useState(initialCodeGeneration);
  const [status, setStatus] = useState(initialCodeGeneration?.status ?? "saved");
  const [workerId, setWorkerId] = useState(initialCodeGeneration?.workerId ?? null);
  const [files, setFiles] = useState<GeneratedCodeFile[]>(
    mergeTemplateAndGeneratedFiles(initialCodeGeneration?.files ?? []),
  );
  const [actions, setActions] = useState<GeneratedCodeAction[]>(
    initialCodeGeneration?.actions ?? [],
  );
  const [artifactTitle, setArtifactTitle] = useState("Generated project");
  const [liveXml, setLiveXml] = useState(initialCodeGeneration?.artifactXml ?? "");
  const [selectedFilePath, setSelectedFilePath] = useState(
    initialCodeGeneration?.files?.[0]?.path ?? BASIC_TEMPLATE_FILES[0]?.path ?? "",
  );
  const [streamError, setStreamError] = useState(
    initialCodeGeneration?.errorMessage ?? null,
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "assistant-welcome",
      role: "assistant",
      content:
        "I’ve loaded the starter codebase. As XML chunks arrive, I’ll update files here and tell you exactly which file is changing.",
      createdAt: new Date().toISOString(),
    },
  ]);
  const [composerValue, setComposerValue] = useState("");
  const [debugEvents, setDebugEvents] = useState<CodegenDebugEvent[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const monacoEditorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const liveXmlRef = useRef(initialCodeGeneration?.artifactXml ?? "");
  const receivedRawChunkIndexesRef = useRef(new Set<number>());
  const effectiveJobId = jobId ?? codeGeneration?.jobId ?? null;

  const selectedFile = useMemo(
    () => files.find((file) => file.path === selectedFilePath) ?? files[0] ?? null,
    [files, selectedFilePath],
  );

  useEffect(() => {
    if (!selectedFilePath && files[0]?.path) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath]);

  useEffect(() => {
    if (!initialCodeGeneration?.artifactXml || initialCodeGeneration.files?.length) {
      return;
    }

    const parsed = parseLiveBoltXml(initialCodeGeneration.artifactXml);
    setFiles(mergeTemplateAndGeneratedFiles(parsed.files));
    setActions(parsed.actions);

    if (parsed.activeFilePath) {
      setSelectedFilePath(parsed.activeFilePath);
    }
  }, [initialCodeGeneration]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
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
    if (
      !effectiveJobId ||
      !codeGeneration?.id ||
      status === "completed" ||
      status === "failed"
    ) {
      return;
    }

    const storedStream = getStoredStream(effectiveJobId);

    if (!storedStream?.url) {
      setStreamError("Live stream unavailable. Refresh later to load saved progress.");
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: `web.stream.missing-${Date.now()}`,
          level: "warn",
          stage: "web.stream.missing",
          message: "No WebSocket stream URL was found in session storage.",
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    const socket = new WebSocket(storedStream.url);
    let intentionalClose = false;

    socket.onopen = () => {
      setStreamError(null);
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: `web.stream.open-${Date.now()}`,
          level: "info",
          stage: "web.stream.open",
          message: "Connected to the code generation stream.",
          createdAt: new Date().toISOString(),
        },
      ]);
      logCodegenClient("web.stream.open", {
        jobId: effectiveJobId,
        codeGenerationId: codeGeneration.id,
      });
    };

    socket.onmessage = (message) => {
      const event = JSON.parse(message.data as string) as CodeGenerationStreamEvent;

      if (event.type === "heartbeat") {
        return;
      }

      if (event.type === "queued") {
        setStatus("queued");
        return;
      }

      if (event.type === "claimed") {
        setStatus("running");
        setWorkerId(event.workerId);
        return;
      }

      if (event.type === "artifact_metadata") {
        setStatus("running");
        setWorkerId(event.workerId);
        setArtifactTitle(event.title);
        return;
      }

      if (event.type === "xml_chunk") {
        if (receivedRawChunkIndexesRef.current.has(event.chunkIndex)) {
          return;
        }

        receivedRawChunkIndexesRef.current.add(event.chunkIndex);
        const nextXml = liveXmlRef.current + event.delta;
        liveXmlRef.current = nextXml;
        setLiveXml(nextXml);

        const parsed = parseLiveBoltXml(nextXml);
        setActions(parsed.actions);
        setFiles(mergeTemplateAndGeneratedFiles(parsed.files));

        if (parsed.activeFilePath) {
          setSelectedFilePath(parsed.activeFilePath);
        }

        if (parsed.errors.length) {
          setDebugEvents((currentEvents) => [
            ...currentEvents,
            ...parsed.errors,
          ]);
        }
        logCodegenClient("web.xml_chunk.received", {
          chunkIndex: event.chunkIndex,
          chunkLength: event.delta.length,
          files: parsed.files.length,
          actions: parsed.actions.length,
        });
        return;
      }

      if (event.type === "stage_log") {
        const debugEvent: CodegenDebugEvent = {
          id: `${event.stage}-${event.createdAt}`,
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

      if (event.type === "completed") {
        intentionalClose = true;
        setStatus("completed");
        setWorkerId(event.workerId);
        {
          const parsed = parseLiveBoltXml(liveXmlRef.current);
          setFiles(mergeTemplateAndGeneratedFiles(parsed.files));
          setActions(parsed.actions);
        }
        setCodeGeneration((currentCodeGeneration) =>
          currentCodeGeneration
            ? {
                ...currentCodeGeneration,
                status: "completed",
                artifactXml: liveXmlRef.current,
              }
            : currentCodeGeneration,
        );
        setStreamError(null);
        sessionStorage.removeItem(`codegen-stream:${effectiveJobId}`);
        socket.close();
        return;
      }

      if (event.type === "error") {
        intentionalClose = true;
        setStatus("failed");
        setStreamError(event.message);
        sessionStorage.removeItem(`codegen-stream:${effectiveJobId}`);
        socket.close();
      }
    };

    socket.onerror = () => {
      if (intentionalClose) {
        return;
      }

      setStreamError("Live stream disconnected. Refresh to load saved progress.");
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: `web.stream.error-${Date.now()}`,
          level: "error",
          stage: "web.stream.error",
          message: "The WebSocket stream disconnected unexpectedly.",
          createdAt: new Date().toISOString(),
        },
      ]);
    };

    socket.onclose = (event) => {
      setDebugEvents((currentEvents) => [
        ...currentEvents,
        {
          id: `web.stream.close-${Date.now()}`,
          level: intentionalClose ? "info" : "warn",
          stage: "web.stream.close",
          message: "Code generation stream closed.",
          metadata: {
            code: event.code,
            intentional: intentionalClose,
          },
          createdAt: new Date().toISOString(),
        },
      ]);
    };

    return () => {
      intentionalClose = true;
      socket.close();
    };
  }, [codeGeneration?.id, effectiveJobId, status]);

  const editorPath = selectedFile?.path ?? "No file selected";

  function submitChatMessage(event: FormEvent<HTMLFormElement>) {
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
        role: "user",
        content: value,
        createdAt,
      },
      {
        id: `assistant-${createdAt}`,
        role: "assistant",
        content: value,
        createdAt: new Date().toISOString(),
      },
    ]);
    setComposerValue("");
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#ff4b0a]">Playground</p>
          <h1 className="truncate text-2xl font-semibold tracking-normal">
            {artifactTitle}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            className={cn(
              status === "failed" && "bg-red-50 text-red-700",
              status === "completed" && "bg-green-50 text-green-700",
            )}
            variant="secondary"
          >
            {status === "running" ? (
              <Loader2Icon className="size-3 animate-spin" aria-hidden="true" />
            ) : null}
            {getStatusLabel(status)}
          </Badge>
          <Button asChild variant="outline">
            <Link href={codeGeneration?.planId ? `/plan?id=${codeGeneration.planId}` : "/plan"}>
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
                        "max-w-[88%] rounded-lg px-3 py-2 text-sm leading-6",
                        message.role === "user"
                          ? "ml-auto bg-[#ff4b0a] text-white"
                          : "border border-[#eeeeec] bg-white text-[#4f4f4a]",
                      )}
                      key={message.id}
                    >
                      {message.content}
                    </div>
                  ))}

                  <div className="rounded-lg border border-[#eeeeec] bg-[#fffaf7] p-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#252525]">
                      {status === "running" ? (
                        <Loader2Icon className="size-4 animate-spin text-[#ff4b0a]" />
                      ) : (
                        <TerminalIcon className="size-4 text-[#ff4b0a]" />
                      )}
                      Generation stream
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[#6f6f68]">
                      Starter template loaded. XML chunks overwrite matching
                      template files and create new files as the model responds.
                    </p>
                  </div>

                  {actions.length ? (
                    actions.map((action) => (
                      <div
                        className={cn(
                          "rounded-lg border p-3",
                          action.type === "file"
                            ? "border-[#ffe0d3] bg-[#fffaf7]"
                            : "border-[#eeeeec] bg-[#fafafa]",
                        )}
                        key={action.id}
                      >
                        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[#252525]">
                          {action.type === "file" ? (
                            <FileCodeIcon className="size-4 text-[#ff4b0a]" />
                          ) : action.type === "shell" ? (
                            <TerminalIcon className="size-4 text-[#ff4b0a]" />
                          ) : (
                            <CodeIcon className="size-4 text-[#ff4b0a]" />
                          )}
                          <span className="truncate">
                            {formatActionLabel(action)}
                          </span>
                        </div>
                        <p className="text-sm leading-6 text-[#6f6f68]">
                          {getActionStatement(action)}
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
                        "rounded-lg border px-3 py-2 text-xs leading-5",
                        event.level === "error"
                          ? "border-red-200 bg-red-50 text-red-700"
                          : event.level === "warn"
                            ? "border-amber-200 bg-amber-50 text-amber-700"
                            : "border-[#eeeeec] bg-[#fafafa] text-[#6f6f68]",
                      )}
                      key={event.id}
                    >
                      <div className="font-medium text-[#252525]">
                        {event.stage}
                      </div>
                      <div>{event.message}</div>
                    </div>
                  ))}
                  {streamError ? (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                      {streamError}
                    </p>
                  ) : null}
                  {status === "completed" ? (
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
                onSubmit={submitChatMessage}
              >
                <div className="flex items-end gap-2 rounded-lg border border-[#e6e6e4] bg-[#fbfbfa] p-2">
                  <Textarea
                    className="max-h-28 min-h-10 resize-none border-0 bg-transparent p-2 shadow-none focus-visible:ring-0"
                    onChange={(event) => setComposerValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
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
            <div className="flex h-full min-w-0 flex-col">
              <div className="flex h-12 items-center justify-between border-b border-[#eeeeec] px-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <FileCodeIcon className="size-4 text-[#ff4b0a]" />
                  Codebase
                </div>
                <span className="min-w-0 truncate font-mono text-xs text-[#898989]">
                  {editorPath}
                </span>
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr]">
                <div className="min-h-0 border-r border-[#eeeeec] bg-[#fbfbfa]">
                  <FolderExplorer
                    files={files}
                    onFileSelect={(file) => setSelectedFilePath(file.path)}
                    selectedFile={selectedFile?.path}
                  />
                </div>
                <div className="min-w-0">
                  {selectedFile ? (
                    <MonacoEditor
                      height="100%"
                      language={selectedFile.language ?? "plaintext"}
                      onMount={(editor) => {
                        monacoEditorRef.current = editor;
                      }}
                      options={{
                        minimap: { enabled: false },
                        readOnly: true,
                        scrollBeyondLastLine: false,
                        fontSize: 13,
                        lineHeight: 21,
                        wordWrap: "on",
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
              <Separator />
              <div className="flex h-9 items-center justify-between px-4 text-xs text-[#898989]">
                <span>
                  {files.length} files · {actions.filter((action) => action.type === "file").length} generated
                </span>
                <span>{receivedRawChunkIndexesRef.current.size} chunks · {liveXml.length} chars</span>
              </div>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </Card>
    </div>
  );
}
