'use client';
import { ShieldCheckIcon } from 'lucide-react';

import { CardHeading } from '../cards/card-heading';
import { cardClassName } from '../cards/plan-card-styles';
import { SkeletonCard } from '../cards/skeleton-card';

import type { QueryValidationResult } from '@repo/shared-types';

import { StatusPill } from '@/shared/components/layout/app-topbar';
export function PlanQueryValidation({
  confidencePercent,
  isLive,
  queryValidation,
}: {
  confidencePercent: number;
  isLive: boolean;
  queryValidation: QueryValidationResult | null;
}) {
  return queryValidation ? (
    <section className={cardClassName}>
      <CardHeading
        icon={<ShieldCheckIcon className="size-5" />}
        iconClassName="bg-sky-soft text-sky-deep"
        title="Query validation"
        trailing={
          <StatusPill
            label={queryValidation.isValid ? 'Valid' : 'Invalid'}
            tone={queryValidation.isValid ? 'sage' : 'blush'}
          />
        }
      />
      <p className="text-ink-soft mt-3 text-sm leading-6">{queryValidation.reason}</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="bg-cream-deep h-1.5 flex-1 overflow-hidden rounded-full">
          <div className="bg-sky h-full rounded-full" style={{ width: `${confidencePercent}%` }} />
        </div>
        <span className="text-ink-faint shrink-0 text-xs">Confidence {confidencePercent}%</span>
      </div>
    </section>
  ) : isLive ? (
    <SkeletonCard label="Validating the query..." />
  ) : null;
}
