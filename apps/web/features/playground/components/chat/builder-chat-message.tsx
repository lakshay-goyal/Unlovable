'use client';
import {
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  Loader2Icon,
  MonitorIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';

import { cn } from '@repo/ui-web/lib/utils';

import { describeFileSteps } from '../../utils/builder-chat-copy';
import { FileTypeIcon } from '../file-type-icon';

import type { AssistantReplyCopy } from '../../utils/builder-chat-copy';
import type { CodegenDebugEvent } from '@repo/shared-types/web/features/playground/components/code-playground';
import type {
  BuilderChatFileOperation,
  BuilderChatFileStep,
  BuilderChatPreviewState,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';
import type { ReactNode } from 'react';

import { Mascot } from '@/shared/components/layout/app-topbar';

const OPERATION_LABEL: Record<BuilderChatFileOperation, string> = {
  create: 'New',
  update: 'Edited',
  delete: 'Deleted',
};

export function UserMessageBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="bg-coral shadow-soft max-w-[88%] rounded-[20px] rounded-br-md px-3.5 py-2 text-sm leading-6 break-words whitespace-pre-wrap text-white">
        {text}
      </div>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 align-middle" aria-label="Working">
      {[0, 150, 300].map((delay) => (
        <span
          aria-hidden="true"
          className="bg-ink-faint size-1.5 animate-bounce rounded-full"
          key={delay}
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

function FileStepStatusIcon({ step }: { step: BuilderChatFileStep }) {
  switch (step.status) {
    case 'writing':
      return (
        <Loader2Icon className="text-coral size-3.5 shrink-0 animate-spin" aria-label="Writing" />
      );
    case 'done':
      return <CheckIcon className="text-sage-deep size-3.5 shrink-0" aria-label="Done" />;
    case 'failed':
      return <XIcon className="text-coral-deep size-3.5 shrink-0" aria-label="Failed" />;
    case 'stopped':
      return <CircleDashedIcon className="text-ink-faint size-3.5 shrink-0" aria-label="Stopped" />;
  }
}

function FileStepRow({ step }: { step: BuilderChatFileStep }) {
  const fileName = step.path.split('/').at(-1) ?? step.path;
  const folder = step.path.slice(0, step.path.length - fileName.length);

  return (
    <li
      className={cn(
        'flex items-center gap-2 rounded-[10px] px-2 py-1.5 transition-colors',
        step.status === 'writing' && 'bg-coral-soft/50'
      )}
      title={step.detail ?? step.path}
    >
      <FileTypeIcon className="size-3.5" path={step.path} />
      <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
        <span className="text-ink-faint">{folder}</span>
        <span className="text-ink font-medium">{fileName}</span>
      </span>
      <span
        className={cn(
          'shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-medium',
          step.operation === 'create' && 'bg-sage-soft text-sage-deep',
          step.operation === 'update' && 'bg-sky-soft text-sky-deep',
          step.operation === 'delete' && 'bg-blush-soft text-coral-deep'
        )}
      >
        {step.status === 'writing' ? 'Writing' : OPERATION_LABEL[step.operation]}
      </span>
      <FileStepStatusIcon step={step} />
    </li>
  );
}

function FileStepList({
  busy,
  defaultOpen,
  steps,
}: {
  busy: boolean;
  defaultOpen: boolean;
  steps: BuilderChatFileStep[];
}) {
  // Null until the user toggles it: the newest reply stays open, older ones fold away.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? (busy || defaultOpen);
  const failed = steps.filter((step) => step.status === 'failed');

  return (
    <div className="border-line-soft bg-cream/60 mt-2 overflow-hidden rounded-[16px] border">
      <button
        aria-expanded={open}
        className="hover:bg-cream-deep/50 flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium transition-colors"
        onClick={() => setUserOpen(!open)}
        type="button"
      >
        {busy ? (
          <Loader2Icon className="text-coral size-3.5 shrink-0 animate-spin" aria-hidden="true" />
        ) : (
          <CheckIcon className="text-sage-deep size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="text-ink-soft min-w-0 flex-1 truncate">
          {describeFileSteps(steps, busy)}
          {failed.length ? ` · ${failed.length} failed` : ''}
        </span>
        <ChevronDownIcon
          className={cn(
            'text-ink-faint size-3.5 shrink-0 transition-transform',
            open && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <ol className="border-line-soft grid gap-0.5 border-t p-1.5">
          {steps.map((step) => (
            <FileStepRow key={step.path} step={step} />
          ))}
        </ol>
      ) : null}
      {failed.length ? (
        <ul className="border-line-soft grid gap-1 border-t px-3 py-2 text-xs">
          {failed.map((step) => (
            <li className="text-ink-soft break-words" key={step.path}>
              <span className="text-ink font-mono">{step.path}</span>: {step.detail}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function BuildLog({ events }: { events: CodegenDebugEvent[] }) {
  return (
    <details className="text-ink-faint mt-2 text-xs">
      <summary className="hover:text-ink-soft cursor-pointer select-none">
        Build log ({events.length})
      </summary>
      <ol className="mt-1.5 grid gap-1">
        {events.map((event) => (
          <li
            className={cn(
              'rounded-[10px] px-2.5 py-1.5 leading-5 break-words',
              event.level === 'error' ? 'bg-blush-soft text-ink' : 'bg-sun-soft text-ink'
            )}
            key={event.id}
          >
            <span className="font-mono text-[11px] font-medium">{event.stage}</span>
            <span className="block">{event.message}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

const PREVIEW_TONE: Record<BuilderChatPreviewState, string> = {
  updating: 'text-sky-deep',
  ready: 'text-sage-deep',
  failed: 'text-coral-deep',
};

/** One assistant message: a reply, the files it touched, the preview and any error. */
export function AssistantReply({
  buildLogEvents = [],
  copy,
  defaultOpen,
  errorMessage,
  preview,
  steps,
}: {
  buildLogEvents?: CodegenDebugEvent[];
  copy: AssistantReplyCopy;
  defaultOpen: boolean;
  errorMessage: string | null;
  preview: { state: BuilderChatPreviewState; text: string } | null;
  steps: BuilderChatFileStep[];
}) {
  return (
    <AssistantMessage>
      <p className="text-ink text-sm leading-6 break-words whitespace-pre-wrap">
        {copy.text}
        {copy.busy && !steps.length ? (
          <>
            {' '}
            <TypingDots />
          </>
        ) : null}
      </p>
      {steps.length ? (
        <FileStepList busy={copy.busy} defaultOpen={defaultOpen} steps={steps} />
      ) : null}
      {errorMessage ? (
        <p className="border-blush/40 bg-blush-soft text-ink mt-2 flex items-start gap-2 rounded-[14px] border px-3 py-2 text-[13px] leading-5">
          <TriangleAlertIcon
            className="text-coral-deep mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{errorMessage}</span>
        </p>
      ) : null}
      {preview ? (
        <p
          className={cn(
            'mt-2 flex items-center gap-1.5 text-xs font-medium',
            PREVIEW_TONE[preview.state]
          )}
        >
          {preview.state === 'updating' ? (
            <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <MonitorIcon className="size-3.5" aria-hidden="true" />
          )}
          {preview.text}
        </p>
      ) : null}
      {buildLogEvents.length ? <BuildLog events={buildLogEvents} /> : null}
    </AssistantMessage>
  );
}

function AssistantMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="bg-lilac-soft mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full">
        <Mascot className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-ink-faint mb-0.5 text-[11px] font-medium">Unlovable</p>
        {children}
      </div>
    </div>
  );
}
