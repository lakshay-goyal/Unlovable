'use client';
import { ListTreeIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '@repo/ui-web/lib/utils';

import type { PlanOutlineItem } from '@repo/shared-types/web/features/plan/utils/plan-outline';

const NEXT_STEPS = ['Approve the plan', 'Watch the code stream in', 'Play with a live preview'];

const outlineLinkClassName =
  'hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow relative block rounded-[10px] px-2.5 py-1.5 leading-5 transition-colors focus-visible:outline-none';

/** Distance below the viewport top (past the sticky topbar) that counts as "reading". */
const ACTIVE_SECTION_OFFSET_PX = 140;

/** The last section whose top has scrolled past the reading line, updated as the reader scrolls. */
function useActiveSection(ids: string[]): string | null {
  const [activeId, setActiveId] = useState<string | null>(null);
  const idsKey = ids.join('|');

  useEffect(() => {
    const sectionIds = idsKey.split('|');
    let frame = 0;

    const update = () => {
      frame = 0;
      let current: string | null = null;

      for (const id of sectionIds) {
        const element = document.getElementById(id);

        if (element && element.getBoundingClientRect().top <= ACTIVE_SECTION_OFFSET_PX) {
          current = id;
        }
      }

      setActiveId(current ?? sectionIds[0] ?? null);
    };

    const schedule = () => {
      if (frame === 0) {
        frame = window.requestAnimationFrame(update);
      }
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [idsKey]);

  return activeId;
}

/** Sticky side rail: jump links to the prompt and each design-plan section, then what comes next. */
export function PlanOutlineRail({ outline }: { outline: PlanOutlineItem[] }) {
  const activeId = useActiveSection(['prompt', 'design-plan', ...outline.map((item) => item.id)]);

  const linkClassName = (id: string) =>
    cn(
      outlineLinkClassName,
      activeId === id ? 'bg-coral-soft/70 text-coral-deep font-medium' : 'text-ink-soft'
    );

  return (
    <aside className="grid h-fit content-start gap-4 lg:sticky lg:top-24">
      <nav
        aria-label="Plan outline"
        className="border-line bg-paper/80 shadow-soft hidden rounded-[24px] border p-4 backdrop-blur lg:block"
      >
        <p className="text-ink-faint flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
          <ListTreeIcon className="size-3.5" aria-hidden="true" />
          On this page
        </p>
        <ol className="mt-2 grid gap-0.5 text-sm">
          <li>
            <a
              aria-current={activeId === 'prompt' ? 'location' : undefined}
              className={linkClassName('prompt')}
              href="#prompt"
            >
              Your prompt
            </a>
          </li>
          {outline.length > 0 ? (
            <li>
              <a
                aria-current={activeId === 'design-plan' ? 'location' : undefined}
                className={linkClassName('design-plan')}
                href="#design-plan"
              >
                Design plan
              </a>
              <ol className="border-line-soft ml-3.5 grid gap-0.5 border-l pl-1.5 text-[13px]">
                {outline.map((item, index) => (
                  <li key={`${item.id}-${index}`}>
                    <a
                      aria-current={activeId === item.id ? 'location' : undefined}
                      className={cn(linkClassName(item.id), 'line-clamp-2')}
                      href={`#${item.id}`}
                    >
                      {activeId === item.id ? (
                        <span
                          className="bg-coral absolute top-1.5 bottom-1.5 -left-[7px] w-0.5 rounded-full"
                          aria-hidden="true"
                        />
                      ) : null}
                      {item.title}
                    </a>
                  </li>
                ))}
              </ol>
            </li>
          ) : null}
        </ol>
      </nav>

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
