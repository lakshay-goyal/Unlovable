'use client';
import { ListTreeIcon } from 'lucide-react';

import type { PlanOutlineItem } from '@repo/shared-types/web/features/plan/utils/plan-outline';

const NEXT_STEPS = ['Approve the plan', 'Watch the code stream in', 'Play with a live preview'];

const outlineLinkClassName =
  'text-ink-soft hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow block rounded-[10px] px-2.5 py-1.5 text-sm leading-5 transition-colors focus-visible:outline-none';

/** Sticky side rail: jump links to the brief and each design-plan section, then what comes next. */
export function PlanOutlineRail({
  hasBrief,
  outline,
}: {
  hasBrief: boolean;
  outline: PlanOutlineItem[];
}) {
  const hasOutline = hasBrief || outline.length > 0;

  return (
    <aside className="grid h-fit content-start gap-4 lg:sticky lg:top-24">
      {hasOutline ? (
        <nav
          aria-label="Plan outline"
          className="border-line bg-paper/80 shadow-soft hidden rounded-[24px] border p-4 backdrop-blur lg:block"
        >
          <p className="text-ink-faint flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
            <ListTreeIcon className="size-3.5" aria-hidden="true" />
            On this page
          </p>
          <ol className="mt-2 grid gap-0.5">
            {hasBrief ? (
              <li>
                <a className={outlineLinkClassName} href="#brief">
                  Refined brief
                </a>
              </li>
            ) : null}
            {outline.length > 0 ? (
              <li>
                <a className={outlineLinkClassName} href="#design-plan">
                  Design plan
                </a>
                <ol className="border-line-soft ml-3.5 grid gap-0.5 border-l pl-1.5">
                  {outline.map((item, index) => (
                    <li key={`${item.id}-${index}`}>
                      <a
                        className={`${outlineLinkClassName} line-clamp-2 text-[13px]`}
                        href={`#${item.id}`}
                      >
                        {item.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </li>
            ) : null}
          </ol>
        </nav>
      ) : null}

      <section className="border-sage/30 bg-sage-soft/70 rounded-[24px] border p-5">
        <h2 className="text-sage-deep text-sm font-semibold">What happens next</h2>
        <ol className="text-ink-soft mt-3 grid gap-2 text-sm">
          {NEXT_STEPS.map((step, index) => (
            <li className="flex items-center gap-2" key={step}>
              <span className="bg-paper text-sage-deep flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
