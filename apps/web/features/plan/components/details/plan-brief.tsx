'use client';
import { TargetIcon, UsersIcon, WandSparklesIcon } from 'lucide-react';

import { cardClassName } from '../cards/plan-card-styles';
import { SkeletonCard } from '../cards/skeleton-card';

import type { QueryMeaning } from '@repo/shared-types';

const BriefList = ({ items, title }: { items: string[]; title: string }) =>
  items.length > 0 ? (
    <div>
      <h3 className="text-ink-faint text-[11px] font-semibold tracking-[0.08em] uppercase">
        {title}
      </h3>
      <ul className="text-ink-soft marker:text-coral mt-2 list-disc space-y-1 pl-4 text-sm leading-6">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  ) : null;

/**
 * The prompt as the planner understood it: the refined brief the builder
 * follows, who it is for, the outcome, and any constraints or assumptions.
 */
export function PlanBrief({
  isLive,
  isWaitingForMeaning,
  queryMeaning,
  streamedEnhancedPrompt,
}: {
  isLive: boolean;
  isWaitingForMeaning: boolean;
  queryMeaning: QueryMeaning | null;
  streamedEnhancedPrompt: string;
}) {
  const enhancedPrompt = streamedEnhancedPrompt || queryMeaning?.enhancedPrompt || '';

  if (!queryMeaning && !enhancedPrompt) {
    return isLive && isWaitingForMeaning ? (
      <SkeletonCard label="Turning your prompt into a detailed brief..." />
    ) : null;
  }

  const facts = [
    { icon: UsersIcon, label: 'Built for', value: queryMeaning?.targetAudience },
    { icon: TargetIcon, label: 'Outcome', value: queryMeaning?.requestedOutcome },
  ].filter((fact) => Boolean(fact.value));

  return (
    <section
      aria-labelledby="plan-brief-heading"
      className={`${cardClassName} scroll-mt-24`}
      id="brief"
    >
      <p className="text-lilac-deep flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] uppercase">
        <WandSparklesIcon className="size-3.5" aria-hidden="true" />
        Refined brief
      </p>
      <h2 className="font-display text-ink mt-1 text-2xl leading-tight" id="plan-brief-heading">
        What Unlovable will build
      </h2>

      {enhancedPrompt ? (
        <p className="border-lilac/40 text-ink mt-4 border-l-[3px] pl-4 text-[15px] leading-7 whitespace-pre-wrap">
          {enhancedPrompt}
          {isLive && !queryMeaning ? (
            <span
              className="bg-lilac ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm align-middle"
              aria-hidden="true"
            />
          ) : null}
        </p>
      ) : null}

      {facts.length > 0 ? (
        <dl className="mt-5 grid gap-3 sm:grid-cols-2">
          {facts.map(({ icon: Icon, label, value }) => (
            <div className="border-line-soft bg-cream/70 rounded-[16px] border p-3.5" key={label}>
              <dt className="text-ink-faint flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </dt>
              <dd className="text-ink mt-1 text-sm leading-6">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {queryMeaning ? (
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <BriefList items={queryMeaning.constraints} title="Must have" />
          <BriefList items={queryMeaning.assumptions} title="Assumptions" />
        </div>
      ) : null}
    </section>
  );
}
