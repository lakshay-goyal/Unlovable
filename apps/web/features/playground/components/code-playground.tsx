'use client';
import {
  ArrowLeftIcon,
  CodeIcon,
  ExternalLinkIcon,
  MessageCircleIcon,
  MonitorIcon,
} from 'lucide-react';
import Link from 'next/link';

import {
  getCodeGenerationStatusLabel as getStatusLabel,
  getSandboxStatusLabel,
  isSandboxPreparingPreview,
} from '@repo/generation-display-formatters';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@repo/ui-web/components/primitives/resizable';
import { Tabs, TabsList, TabsTrigger } from '@repo/ui-web/components/primitives/tabs';
import { cn } from '@repo/ui-web/lib/utils';

import { useCodePlaygroundController } from '../hooks/use-code-playground-controller';
import { getSandboxTone } from '../utils/playground-formatters';

import { PlaygroundChatPanel } from './chat/playground-chat-panel';
import { WorkspaceCodePanel } from './workspace/workspace-code-panel';
import { WorkspacePreviewPanel } from './workspace/workspace-preview-panel';
import { segmentTriggerClassName } from './workspace/workspace-styles';

import type {
  CodeGeneration,
  CodeGenerationSandboxControl,
  GeneratedCodeFile,
} from '@repo/shared-types';

import { ContentLoadError } from '@/shared/components/content-load-error';
import {
  AppTopbar,
  getJobStatusTone,
  StatusPill,
  topbarPillClassName,
  topbarPrimaryPillClassName,
} from '@/shared/components/layout/app-topbar';
import { PlaygroundSkeleton } from '@/shared/components/loading-skeletons';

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
  const {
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
  } = useCodePlaygroundController({
    initialCodeGeneration,
    initialSandboxControl,
    initialStarterFiles,
    jobId,
    replayMode,
  });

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
            <PlaygroundChatPanel
              actions={actions}
              chatEndRef={chatEndRef}
              chatTimeline={chatTimeline}
              composerValue={composerValue}
              debugEvents={debugEvents}
              handleComposerChange={handleComposerChange}
              handleComposerKeyDown={handleComposerKeyDown}
              handleSubmitChatMessage={handleSubmitChatMessage}
              isBusy={isChatBusy}
              isSubmitting={isSubmitting}
              sandboxStatus={sandboxStatus}
              starterPaths={starterPaths}
              status={status}
              streamError={streamError}
            />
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
                    busy={isSandboxPreparingPreview(sandboxStatus)}
                    label={getSandboxStatusLabel(sandboxStatus, 'Preview pending')}
                    tone={getSandboxTone(sandboxStatus)}
                  />
                </div>
              </div>

              <WorkspaceCodePanel
                editorPath={editorPath}
                files={files}
                handleEditorMount={handleEditorMount}
                handleFileSelect={handleFileSelect}
                selectedFile={selectedFile}
                status={status}
              />

              <WorkspacePreviewPanel
                handleRefreshClick={handleRefreshClick}
                previewFrameKey={previewFrameKey}
                sandboxError={sandboxError}
                sandboxPreviewUrl={sandboxPreviewUrl}
                sandboxStageIndex={sandboxStageIndex}
                sandboxStatus={sandboxStatus}
                showSandboxStages={showSandboxStages}
              />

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
