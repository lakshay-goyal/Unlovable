'use client';
import { ArrowUpIcon, Loader2Icon } from 'lucide-react';
import { useMemo } from 'react';

import { ScrollArea } from '@repo/ui-web/components/primitives/scroll-area';
import { Textarea } from '@repo/ui-web/components/primitives/textarea';
import { cn } from '@repo/ui-web/lib/utils';

import {
  describePreviewProgress,
  getCreateTurnReply,
  getFollowUpTurnReply,
  isTurnBusy,
  previewStateFromSandboxStatus,
} from '../../utils/builder-chat-copy';
import {
  getCreateTurnFileSteps,
  getStreamingSummary,
  getTurnFileSteps,
} from '../../utils/builder-chat-timeline';
import { getChatSubtitle } from '../../utils/playground-formatters';

import { AssistantReply, UserMessageBubble } from './builder-chat-message';

import type { CodeGenerationSandboxStatus, GeneratedCodeAction } from '@repo/shared-types';
import type { CodegenDebugEvent } from '@repo/shared-types/web/features/playground/components/code-playground';
import type {
  BuilderChatPreviewState,
  BuilderChatTimeline,
  BuilderChatTurn,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';
import type { RefObject } from 'react';

import { Mascot } from '@/shared/components/layout/app-topbar';

function previewLine(state: BuilderChatPreviewState | null) {
  const text = describePreviewProgress(state);
  return state && text ? { state, text } : null;
}

function FollowUpTurn({ isLatest, turn }: { isLatest: boolean; turn: BuilderChatTurn }) {
  const steps = getTurnFileSteps(turn);
  const copy = getFollowUpTurnReply(turn, getStreamingSummary(turn), steps.length);

  return (
    <>
      {turn.userMessage && turn.kind !== 'repair' ? (
        <UserMessageBubble text={turn.userMessage} />
      ) : null}
      <AssistantReply
        copy={copy}
        defaultOpen={isLatest}
        errorMessage={turn.status === 'failed' ? turn.errorMessage : null}
        preview={turn.status === 'completed' ? previewLine(turn.preview) : null}
        steps={steps}
      />
    </>
  );
}

export function PlaygroundChatPanel({
  actions,
  chatEndRef,
  chatTimeline,
  composerValue,
  debugEvents,
  handleComposerChange,
  handleComposerKeyDown,
  handleSubmitChatMessage,
  isBusy,
  isSubmitting,
  sandboxStatus,
  starterPaths,
  status,
  streamError,
}: {
  actions: GeneratedCodeAction[];
  chatEndRef: RefObject<HTMLDivElement | null>;
  chatTimeline: BuilderChatTimeline;
  composerValue: string;
  debugEvents: CodegenDebugEvent[];
  handleComposerChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  handleComposerKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  handleSubmitChatMessage: (event: React.SyntheticEvent<HTMLFormElement>) => void;
  /** The first build or a change is still running, so a new request would be refused. */
  isBusy: boolean;
  isSubmitting: boolean;
  sandboxStatus: CodeGenerationSandboxStatus | null;
  starterPaths: Set<string>;
  status: string;
  streamError: string | null;
}) {
  const createTurn = chatTimeline.turns.find((turn) => turn.kind === 'create') ?? null;
  const followUps = chatTimeline.turns.filter((turn) => turn.kind !== 'create');
  const createSteps = useMemo(
    () => getCreateTurnFileSteps({ actions, starterPaths, codegenStatus: status }),
    [actions, starterPaths, status]
  );
  const createCopy = getCreateTurnReply({
    codegenStatus: status,
    fileCount: createSteps.length,
    summary: createTurn?.summary ?? null,
  });
  const buildLogEvents = useMemo(
    () => debugEvents.filter((event) => event.level === 'warn' || event.level === 'error'),
    [debugEvents]
  );
  const subtitle = followUps.some(isTurnBusy)
    ? 'Working on your change...'
    : getChatSubtitle(status);

  return (
    <section
      aria-label="Builder chat"
      className="border-line bg-paper shadow-soft flex h-full flex-col overflow-hidden rounded-[24px] border"
    >
      <div className="border-line-soft flex h-14 shrink-0 items-center gap-2.5 border-b px-3.5">
        <span className="bg-lilac-soft flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full">
          <Mascot className={cn('size-7', isBusy && 'animate-float')} />
        </span>
        <div className="min-w-0">
          <p className="text-ink text-sm leading-tight font-semibold">Builder chat</p>
          <p className="text-ink-faint truncate text-xs leading-tight" aria-live="polite">
            {subtitle}
          </p>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="grid gap-4 p-3.5" aria-live="polite">
          {createTurn?.userMessage ? <UserMessageBubble text={createTurn.userMessage} /> : null}
          <AssistantReply
            buildLogEvents={buildLogEvents}
            copy={createCopy}
            defaultOpen={followUps.length === 0}
            errorMessage={status === 'failed' ? streamError : null}
            preview={
              status === 'completed' && followUps.length === 0
                ? previewLine(previewStateFromSandboxStatus(sandboxStatus))
                : null
            }
            steps={createSteps}
          />
          {followUps.map((turn, index) => (
            <FollowUpTurn isLatest={index === followUps.length - 1} key={turn.key} turn={turn} />
          ))}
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
            placeholder={isBusy ? 'Wait for the builder to finish...' : 'Ask for a change...'}
            rows={1}
            value={composerValue}
          />
          <button
            aria-label="Send message"
            className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow flex size-9 shrink-0 items-center justify-center rounded-full text-white transition-colors focus-visible:outline-none disabled:opacity-60"
            disabled={isSubmitting || isBusy}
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
