'use client';
import { LightbulbIcon, WandSparklesIcon } from 'lucide-react';

import { CardHeading } from '../cards/card-heading';
import { cardClassName } from '../cards/plan-card-styles';
import { SkeletonCard } from '../cards/skeleton-card';

import type { QueryMeaning, QueryValidationResult } from '@repo/shared-types';
export function PlanQueryMeaning({
  isLive,
  queryMeaning,
  queryValidation,
  streamedEnhancedPrompt,
}: {
  isLive: boolean;
  queryMeaning: QueryMeaning | null;
  queryValidation: QueryValidationResult | null;
  streamedEnhancedPrompt: string;
}) {
  return queryMeaning || streamedEnhancedPrompt ? (
    <section className={cardClassName}>
      <CardHeading
        icon={<LightbulbIcon className="size-5" />}
        iconClassName="bg-lilac-soft text-lilac-deep"
        title="Query meaning"
      />
      {queryMeaning ? (
        <p className="text-ink-soft mt-3 text-sm leading-6">{queryMeaning.conciseSummary}</p>
      ) : null}
      <div className="border-lilac/20 bg-lilac-soft/40 mt-4 rounded-[18px] border p-4">
        <p className="text-lilac-deep flex items-center gap-1.5 text-xs font-semibold tracking-[0.06em] uppercase">
          <WandSparklesIcon className="size-3.5" aria-hidden="true" />
          Enhanced prompt
        </p>
        <p className="text-ink mt-2 text-sm leading-6 whitespace-pre-wrap">
          {streamedEnhancedPrompt || queryMeaning?.enhancedPrompt}
        </p>
      </div>
      {queryMeaning ? (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div className="border-line-soft bg-cream rounded-[16px] border p-3">
            <dt className="text-ink-faint text-xs font-medium tracking-[0.06em] uppercase">
              Intent
            </dt>
            <dd className="text-ink mt-1 leading-6">{queryMeaning.intent}</dd>
          </div>
          <div className="border-line-soft bg-cream rounded-[16px] border p-3">
            <dt className="text-ink-faint text-xs font-medium tracking-[0.06em] uppercase">
              Requested outcome
            </dt>
            <dd className="text-ink mt-1 leading-6">{queryMeaning.requestedOutcome}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  ) : queryValidation?.isValid && isLive ? (
    <SkeletonCard label="Extracting query meaning..." />
  ) : null;
}
