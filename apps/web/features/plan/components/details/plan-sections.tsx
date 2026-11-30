'use client';
import { CircleCheckIcon } from 'lucide-react';

import { cn } from '@repo/ui-web/lib/utils';
import { PLAN_SECTION_ACCENTS as SECTION_ACCENTS } from '@repo/utils/constants/clients/web';

import { cardClassName } from '../cards/plan-card-styles';
import { SkeletonCard } from '../cards/skeleton-card';

import type {
  QueryValidationResult,
  RetrievedComponent,
  GeneratedPlanSection,
} from '@repo/shared-types';
export function PlanSections({
  designMarkdown,
  isLive,
  queryValidation,
  retrievedComponents,
  sections,
  streamedEnhancedPrompt,
}: {
  designMarkdown: string;
  isLive: boolean;
  queryValidation: QueryValidationResult | null;
  retrievedComponents: RetrievedComponent[];
  sections: GeneratedPlanSection[];
  streamedEnhancedPrompt: string;
}) {
  return sections.length > 0 && !designMarkdown ? (
    sections.map((section, index) => {
      const accent = SECTION_ACCENTS[index % SECTION_ACCENTS.length] ?? SECTION_ACCENTS[0];

      return (
        <section className={cardClassName} key={section.title}>
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'font-display flex size-10 shrink-0 items-center justify-center rounded-[14px] text-xl',
                accent?.tile
              )}
              aria-hidden="true"
            >
              {String(index + 1).padStart(2, '0')}
            </span>
            <h2 className="text-ink text-base font-semibold">{section.title}</h2>
          </div>
          <ul className="mt-4 grid gap-2.5">
            {section.items.map((item) => (
              <li className="text-ink-soft flex items-start gap-2.5 text-sm leading-6" key={item}>
                <CircleCheckIcon
                  className={cn('mt-1 size-4 shrink-0', accent?.check)}
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      );
    })
  ) : isLive && !designMarkdown && retrievedComponents.length === 0 ? (
    <SkeletonCard
      label={
        streamedEnhancedPrompt
          ? 'Enhanced prompt is streaming from the LLM worker...'
          : queryValidation?.isValid
            ? 'Extracting query meaning from the LLM worker...'
            : 'Waiting for query validation...'
      }
    />
  ) : null;
}
