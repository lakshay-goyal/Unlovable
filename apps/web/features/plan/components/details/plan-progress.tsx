'use client';
import { cn } from '@repo/ui-web/lib/utils';

import { Mascot } from '@/shared/components/layout/app-topbar';
export function PlanProgress({
  activeStepIndex,
  isLive,
  progressSteps,
  status,
}: {
  activeStepIndex: number;

  isLive: boolean;

  progressSteps: { label: string; done: boolean }[];
  status: string;
}) {
  return isLive ? (
    <section
      aria-live="polite"
      className="border-line bg-paper shadow-soft relative overflow-hidden rounded-[24px] border p-5 sm:p-6"
    >
      <div className="bg-aurora absolute inset-0 opacity-60" aria-hidden="true" />
      <div className="relative flex items-center gap-4">
        <Mascot className="animate-float size-16 shrink-0" />
        <div className="min-w-0">
          <p className="font-display text-ink text-2xl leading-tight">
            Unlovable is <em className="italic">thinking</em>...
          </p>
          <p className="text-ink-soft text-sm">
            {status === 'queued'
              ? 'Waiting in the queue for a free planner.'
              : 'Reading your prompt and drafting the plan, section by section.'}
          </p>
        </div>
      </div>
      <ol className="relative mt-5 grid grid-cols-5 gap-2">
        {progressSteps.map((step, index) => (
          <li className="flex flex-col gap-1.5" key={step.label}>
            <span
              className={cn(
                'h-1.5 rounded-full',
                step.done && 'bg-sage',
                !step.done && index === activeStepIndex && 'bg-coral animate-pulse',
                !step.done && index !== activeStepIndex && 'bg-line'
              )}
            />
            <span
              className={cn(
                'truncate text-[11px]',
                index === activeStepIndex ? 'text-ink font-medium' : 'text-ink-faint'
              )}
            >
              {step.label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  ) : null;
}
