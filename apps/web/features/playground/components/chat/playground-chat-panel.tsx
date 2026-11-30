'use client';
import {
  ArrowUpIcon,
  CheckCircle2Icon,
  CheckIcon,
  CodeIcon,
  Loader2Icon,
  SparklesIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from 'lucide-react';

import { ScrollArea } from '@repo/ui-web/components/primitives/scroll-area';
import { Textarea } from '@repo/ui-web/components/primitives/textarea';
import { cn } from '@repo/ui-web/lib/utils';

import {
  getChatSubtitle,
  formatActionLabel,
  getActionStatement,
} from '../../utils/playground-formatters';
import { FileTypeIcon } from '../file-type-icon';

import type { GeneratedCodeAction } from '@repo/shared-types';
import type {
  ChatMessage,
  CodegenDebugEvent,
} from '@repo/shared-types/web/features/playground/components/code-playground';
import type { RefObject } from 'react';

import { Mascot } from '@/shared/components/layout/app-topbar';
export function PlaygroundChatPanel({
  actions,
  chatEndRef,
  chatMessages,
  composerValue,
  debugEvents,
  handleComposerChange,
  handleComposerKeyDown,
  handleSubmitChatMessage,
  isSubmitting,
  starterPaths,
  status,
  streamError,
  workerId,
}: {
  actions: GeneratedCodeAction[];
  chatEndRef: RefObject<HTMLDivElement | null>;
  chatMessages: ChatMessage[];
  composerValue: string;
  debugEvents: CodegenDebugEvent[];
  handleComposerChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  handleComposerKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  handleSubmitChatMessage: (event: React.SyntheticEvent<HTMLFormElement>) => void;
  isSubmitting: boolean;
  starterPaths: Set<string>;
  status: string;
  streamError: string | null;
  workerId: string | null;
}) {
  return (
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
              Starter template loaded. XML chunks overwrite matching template files and create new
              files as the model responds.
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
                      isActive ? 'border-coral/30 bg-coral-soft/40' : 'border-line-soft bg-cream/60'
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
                      <CheckIcon className="text-sage-deep size-4 shrink-0" aria-label="Done" />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="border-line rounded-[18px] border border-dashed p-4">
              <p className="text-ink-soft text-sm">Waiting for the code generation worker...</p>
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
                <div className="text-ink font-mono text-[11px] font-medium">{event.stage}</div>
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
      <form className="border-line-soft shrink-0 border-t p-3" onSubmit={handleSubmitChatMessage}>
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
  );
}
