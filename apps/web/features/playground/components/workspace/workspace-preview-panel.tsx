'use client';
import { ExternalLinkIcon, LockIcon, Loader2Icon, RefreshCwIcon } from 'lucide-react';

import {
  getSandboxStatusLabel,
  isSandboxPreparingPreview,
} from '@repo/generation-display-formatters';
import { TabsContent } from '@repo/ui-web/components/primitives/tabs';
import { cn } from '@repo/ui-web/lib/utils';
import { SANDBOX_BOOT_STAGES as SANDBOX_STAGES } from '@repo/utils/constants/clients/web';

import { PreviewFrame } from '../preview-frame';

import { iconButtonClassName } from './workspace-styles';

import type { CodeGenerationSandboxStatus } from '@repo/shared-types';

import { Mascot } from '@/shared/components/layout/app-topbar';
export function WorkspacePreviewPanel({
  handleRefreshClick,
  previewFrameKey,
  sandboxError,
  sandboxPreviewUrl,
  sandboxStageIndex,
  sandboxStatus,
  showSandboxStages,
}: {
  handleRefreshClick: () => void;
  previewFrameKey: number;
  sandboxError: string | null;
  sandboxPreviewUrl: string | null;
  sandboxStageIndex: number;
  sandboxStatus: CodeGenerationSandboxStatus | null;
  showSandboxStages: boolean;
}) {
  return (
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
          <PreviewFrame key={`${sandboxPreviewUrl}-${previewFrameKey}`} src={sandboxPreviewUrl} />
        </div>
      ) : (
        <div className="flex h-full items-center justify-center p-4 sm:p-6">
          <div className="border-line bg-paper shadow-soft relative w-full max-w-md overflow-hidden rounded-[24px] border p-6 text-center">
            <div className="bg-aurora absolute inset-0 opacity-70" aria-hidden="true" />
            <div className="relative">
              <Mascot
                className={cn(
                  'mx-auto size-20',
                  isSandboxPreparingPreview(sandboxStatus) && 'animate-float'
                )}
              />
              <h2 className="font-display text-ink mt-3 flex items-center justify-center gap-2 text-3xl leading-tight">
                {isSandboxPreparingPreview(sandboxStatus) ? (
                  <Loader2Icon className="text-coral size-5 animate-spin" aria-hidden="true" />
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
                    <li className="flex w-14 flex-col items-center gap-1.5" key={stage.status}>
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
                          index === sandboxStageIndex ? 'text-ink font-medium' : 'text-ink-faint'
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
  );
}
