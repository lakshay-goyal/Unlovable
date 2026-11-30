'use client';
import { LayersIcon, WandSparklesIcon } from 'lucide-react';

import { getBuildModeLabel, getTechStackLabel } from '../../utils/plan-formatters';

import type { PromptPlan } from '@repo/shared-types';
export function PlanSelections({
  effectiveJobId,
  plan,
  workerId,
}: {
  effectiveJobId: string | null;
  plan: PromptPlan;
  workerId: string | null;
}) {
  return (
    <aside className="grid h-fit content-start gap-4 lg:sticky lg:top-24">
      <section className="border-line bg-paper shadow-soft rounded-[24px] border p-5">
        <h2 className="text-ink text-base font-semibold">Selections</h2>
        <p className="text-ink-faint text-xs">Stored with this request</p>
        <dl className="mt-4 grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-sky-soft rounded-[16px] p-3">
              <LayersIcon className="text-sky-deep size-4" aria-hidden="true" />
              <dt className="text-ink-soft mt-2 text-[11px] font-medium tracking-[0.06em] uppercase">
                Tech stack
              </dt>
              <dd className="text-ink mt-0.5 text-sm font-semibold">
                {getTechStackLabel(plan.techStack)}
              </dd>
            </div>
            <div className="bg-sun-soft rounded-[16px] p-3">
              <WandSparklesIcon className="text-ink-soft size-4" aria-hidden="true" />
              <dt className="text-ink-soft mt-2 text-[11px] font-medium tracking-[0.06em] uppercase">
                Mode
              </dt>
              <dd className="text-ink mt-0.5 text-sm font-semibold">
                {getBuildModeLabel(plan.mode)}
              </dd>
            </div>
          </div>
          <div className="border-line-soft grid gap-3 border-t pt-3">
            <div>
              <dt className="text-ink-faint text-[11px] font-medium tracking-[0.06em] uppercase">
                Request ID
              </dt>
              <dd className="text-ink-soft mt-1 font-mono text-xs break-all">{plan.id}</dd>
            </div>
            {effectiveJobId ? (
              <div>
                <dt className="text-ink-faint text-[11px] font-medium tracking-[0.06em] uppercase">
                  Job ID
                </dt>
                <dd className="text-ink-soft mt-1 font-mono text-xs break-all">{effectiveJobId}</dd>
              </div>
            ) : null}
            {workerId ? (
              <div>
                <dt className="text-ink-faint text-[11px] font-medium tracking-[0.06em] uppercase">
                  Worker
                </dt>
                <dd className="text-ink-soft mt-1 font-mono text-xs break-all">{workerId}</dd>
              </div>
            ) : null}
          </div>
        </dl>
      </section>

      <section className="border-sage/30 bg-sage-soft/70 rounded-[24px] border p-5">
        <h2 className="text-sage-deep text-sm font-semibold">What happens next</h2>
        <ol className="text-ink-soft mt-3 grid gap-2 text-sm">
          <li className="flex items-center gap-2">
            <span className="bg-paper text-sage-deep flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
              1
            </span>
            Approve the plan
          </li>
          <li className="flex items-center gap-2">
            <span className="bg-paper text-sage-deep flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
              2
            </span>
            Watch the code stream in
          </li>
          <li className="flex items-center gap-2">
            <span className="bg-paper text-sage-deep flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
              3
            </span>
            Play with a live preview
          </li>
        </ol>
      </section>
    </aside>
  );
}
