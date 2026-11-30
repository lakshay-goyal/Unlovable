'use client';
import { CheckCircle2Icon, HammerIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react';

import { cn } from '@repo/ui-web/lib/utils';
export function PlanBuildAction({
  actionDetail,
  actionHeadline,
  approvalError,
  canBuild,
  handleApprove,
  isApproving,
  isLive,
}: {
  actionDetail: string;
  actionHeadline: string;
  approvalError: string | null;
  canBuild: boolean;
  handleApprove: () => void;
  isApproving: boolean;
  isLive: boolean;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:pb-5">
      <div className="border-line bg-paper/95 shadow-lift pointer-events-auto mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 rounded-[24px] border px-4 py-3 backdrop-blur-xl sm:flex-nowrap sm:rounded-full sm:py-2.5 sm:pr-2.5 sm:pl-5">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-full',
              canBuild && 'bg-sage-soft text-sage-deep',
              !canBuild && isLive && 'bg-sky-soft text-sky-deep',
              !canBuild && !isLive && 'bg-blush-soft text-coral-deep'
            )}
            aria-hidden="true"
          >
            {canBuild ? (
              <CheckCircle2Icon className="size-5" />
            ) : isLive ? (
              <Loader2Icon className="size-5 animate-spin" />
            ) : (
              <TriangleAlertIcon className="size-5" />
            )}
          </span>
          <div className="min-w-0" aria-live="polite">
            <p className="text-ink text-sm font-semibold">{actionHeadline}</p>
            <p className="text-ink-faint truncate text-xs">{actionDetail}</p>
            {approvalError ? (
              <p className="text-coral-deep text-xs font-medium" role="alert">
                {approvalError}
              </p>
            ) : null}
          </div>
        </div>
        <button
          className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow disabled:bg-line disabled:text-ink-faint inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:shadow-none sm:w-auto"
          disabled={!canBuild || isApproving}
          onClick={handleApprove}
          type="button"
        >
          <HammerIcon className="size-4" aria-hidden="true" />
          {isApproving ? 'Starting...' : 'Build it'}
        </button>
      </div>
    </div>
  );
}
