'use client';
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  GitCompareArrowsIcon,
  LayersIcon,
  Loader2Icon,
  ListChecksIcon,
  SparklesIcon,
  TargetIcon,
  UsersIcon,
  WandSparklesIcon,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@repo/ui-web/components/primitives/tabs';
import { cn } from '@repo/ui-web/lib/utils';

import { formatPlanDate, getBuildModeLabel, getTechStackLabel } from '../../utils/plan-formatters';
import { countAddedWords, diffPromptWords } from '../../utils/prompt-diff';

import type { PromptPlan, QueryMeaning } from '@repo/shared-types';

type CopyState = 'idle' | 'copied' | 'failed';

const segmentTriggerClassName =
  'text-ink-soft hover:text-ink h-full gap-1.5 rounded-full px-3 text-[13px] data-[state=active]:bg-paper data-[state=active]:text-ink data-[state=active]:shadow-soft focus-visible:shadow-glow focus-visible:ring-0';

const BriefChips = ({ items, title }: { items: string[]; title: string }) =>
  items.length > 0 ? (
    <div>
      <h3 className="text-ink-faint text-[11px] font-semibold tracking-[0.08em] uppercase">
        {title}
      </h3>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            className="border-line-soft bg-paper text-ink-soft hover:border-lilac/50 hover:text-ink rounded-full border px-3 py-1 text-[13px] leading-5 transition-colors"
            key={item}
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  ) : null;

/**
 * The plan's hero: the user's own prompt, with a dropdown that reveals how
 * Unlovable refined it — the refined prompt, a word-level view of what
 * changed, and the brief (audience, outcome, must-haves, assumptions).
 */
export function PlanPromptHeader({
  enhancedPrompt,
  isLive,
  plan,
  queryMeaning,
}: {
  enhancedPrompt: string;
  isLive: boolean;
  plan: PromptPlan;
  queryMeaning: QueryMeaning | null;
}) {
  const panelId = useId();
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasRefinement = enhancedPrompt.length > 0;
  const isRefining = isLive && !queryMeaning;
  // Open by itself while the refinement streams in; the user's choice wins after that.
  const isOpen = hasRefinement && (userOpen ?? isRefining);

  const diff = useMemo(
    () => (hasRefinement ? diffPromptWords(plan.prompt, enhancedPrompt) : []),
    [enhancedPrompt, hasRefinement, plan.prompt]
  );
  const addedWordCount = useMemo(() => countAddedWords(diff), [diff]);
  const briefCount =
    (queryMeaning?.constraints.length ?? 0) + (queryMeaning?.assumptions.length ?? 0);

  useEffect(
    () => () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    },
    []
  );

  const toggle = useCallback(() => {
    setUserOpen(!isOpen);
  }, [isOpen]);

  const copyRefinedPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(enhancedPrompt);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyState('idle');
    }, 2000);
  }, [enhancedPrompt]);

  const handleCopy = useCallback(() => {
    void copyRefinedPrompt();
  }, [copyRefinedPrompt]);

  const promptSizeClassName =
    plan.prompt.length > 160
      ? 'text-2xl leading-snug sm:text-3xl'
      : 'text-4xl leading-[1.08] sm:text-5xl';

  const facts = [
    { icon: UsersIcon, label: 'Built for', value: queryMeaning?.targetAudience },
    { icon: TargetIcon, label: 'Outcome', value: queryMeaning?.requestedOutcome },
  ].filter((fact) => Boolean(fact.value));

  return (
    <header className="relative scroll-mt-24 px-1 pt-4 sm:pt-8" id="prompt">
      <p className="text-coral-deep flex items-center gap-2 text-xs font-semibold tracking-[0.08em] uppercase">
        <SparklesIcon className="size-3.5" aria-hidden="true" />
        You asked for
      </p>

      <div className="mt-3 flex max-w-4xl items-start gap-3 sm:gap-4">
        <h1
          className={cn(
            'font-display text-ink min-w-0 flex-1 break-words whitespace-pre-wrap',
            promptSizeClassName
          )}
        >
          {plan.prompt}
        </h1>
        {hasRefinement || isRefining ? (
          <button
            aria-controls={panelId}
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Hide the refined prompt' : 'Show the refined prompt'}
            className={cn(
              'border-line bg-paper text-ink-soft shadow-soft hover:border-lilac/60 hover:text-lilac-deep focus-visible:shadow-glow mt-1 flex size-11 shrink-0 items-center justify-center rounded-full border transition-all focus-visible:outline-none disabled:cursor-wait disabled:opacity-60',
              isOpen && 'border-lilac/60 bg-lilac-soft text-lilac-deep'
            )}
            disabled={!hasRefinement}
            onClick={toggle}
            type="button"
          >
            {hasRefinement ? (
              <ChevronDownIcon
                className={cn('size-5 transition-transform duration-300', isOpen && 'rotate-180')}
                aria-hidden="true"
              />
            ) : (
              <Loader2Icon className="size-5 animate-spin" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="bg-sky-soft text-sky-deep inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium">
          <LayersIcon className="size-3.5" aria-hidden="true" />
          {getTechStackLabel(plan.techStack)}
        </span>
        <span className="bg-sun-soft text-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium">
          <WandSparklesIcon className="size-3.5" aria-hidden="true" />
          {getBuildModeLabel(plan.mode)} mode
        </span>
        <span className="text-ink-faint inline-flex items-center gap-1.5 px-1.5">
          <CalendarIcon className="size-3.5" aria-hidden="true" />
          <time dateTime={plan.createdAt} suppressHydrationWarning>
            {formatPlanDate(plan.createdAt)}
          </time>
        </span>
        {hasRefinement ? (
          <button
            aria-controls={panelId}
            aria-expanded={isOpen}
            className="text-lilac-deep hover:bg-lilac-soft focus-visible:shadow-glow inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors focus-visible:outline-none"
            onClick={toggle}
            type="button"
          >
            <WandSparklesIcon className="size-3.5" aria-hidden="true" />
            {isOpen ? 'Hide refinement' : 'See how we refined it'}
            {addedWordCount > 0 ? (
              <span className="bg-lilac-soft rounded-full px-1.5 text-[11px] font-semibold">
                +{addedWordCount} words
              </span>
            ) : null}
          </button>
        ) : isRefining ? (
          <span className="text-lilac-deep inline-flex items-center gap-1.5 px-3 py-1 font-medium">
            <span className="bg-lilac size-1.5 animate-pulse rounded-full" aria-hidden="true" />
            Refining your prompt...
          </span>
        ) : null}
      </div>

      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out',
          isOpen ? 'mt-5 grid-rows-[1fr] opacity-100' : 'mt-0 grid-rows-[0fr] opacity-0'
        )}
        id={panelId}
        inert={!isOpen}
      >
        <div className="min-h-0 overflow-hidden">
          <section
            aria-label="How Unlovable refined your prompt"
            className="border-lilac/30 bg-paper/90 shadow-soft relative max-w-4xl overflow-hidden rounded-[24px] border p-4 backdrop-blur sm:p-5"
          >
            <div
              className="from-lilac via-coral to-sun absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-70"
              aria-hidden="true"
            />
            <Tabs className="w-full gap-4" defaultValue="refined">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="bg-cream-deep h-9 rounded-full p-1 group-data-horizontal/tabs:h-9">
                  <TabsTrigger className={segmentTriggerClassName} value="refined">
                    <WandSparklesIcon className="size-3.5" aria-hidden="true" />
                    Refined
                  </TabsTrigger>
                  <TabsTrigger className={segmentTriggerClassName} value="changes">
                    <GitCompareArrowsIcon className="size-3.5" aria-hidden="true" />
                    What changed
                  </TabsTrigger>
                  {queryMeaning ? (
                    <TabsTrigger className={segmentTriggerClassName} value="brief">
                      <ListChecksIcon className="size-3.5" aria-hidden="true" />
                      Brief
                      {briefCount > 0 ? (
                        <span className="bg-cream-deep text-ink-soft rounded-full px-1.5 text-[11px]">
                          {briefCount}
                        </span>
                      ) : null}
                    </TabsTrigger>
                  ) : null}
                </TabsList>
                <button
                  className="text-ink-soft hover:bg-cream-deep hover:text-ink focus-visible:shadow-glow inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none"
                  onClick={handleCopy}
                  type="button"
                >
                  {copyState === 'copied' ? (
                    <CheckIcon className="text-sage-deep size-3.5" aria-hidden="true" />
                  ) : (
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                  )}
                  <span aria-live="polite">
                    {copyState === 'copied'
                      ? 'Copied'
                      : copyState === 'failed'
                        ? 'Copy failed'
                        : 'Copy prompt'}
                  </span>
                </button>
              </div>

              <TabsContent value="refined">
                <p className="text-ink text-[15px] leading-7 whitespace-pre-wrap">
                  {enhancedPrompt}
                  {isRefining ? (
                    <span
                      className="bg-lilac ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm align-middle"
                      aria-hidden="true"
                    />
                  ) : null}
                </p>
              </TabsContent>

              <TabsContent value="changes">
                <p className="text-ink-faint flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="bg-lilac-soft ring-lilac/40 size-3 rounded-sm ring-1" />
                    Added by Unlovable
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-ink-faint decoration-coral/70 line-through">word</span>
                    Reworded from your prompt
                  </span>
                </p>
                <p className="text-ink-soft mt-3 text-[15px] leading-8">
                  {diff.map((segment, index) => (
                    <span key={`${segment.kind}-${index}`}>
                      {index > 0 ? ' ' : null}
                      {segment.kind === 'added' ? (
                        <mark className="bg-lilac-soft text-ink rounded-[6px] [box-decoration-break:clone] px-1 py-0.5">
                          {segment.text}
                        </mark>
                      ) : segment.kind === 'removed' ? (
                        <del className="text-ink-faint decoration-coral/70">{segment.text}</del>
                      ) : (
                        segment.text
                      )}
                    </span>
                  ))}
                </p>
              </TabsContent>

              {queryMeaning ? (
                <TabsContent className="grid gap-4" value="brief">
                  {facts.length > 0 ? (
                    <dl className="grid gap-3 sm:grid-cols-2">
                      {facts.map(({ icon: Icon, label, value }) => (
                        <div
                          className="border-line-soft bg-cream/70 rounded-[16px] border p-3.5"
                          key={label}
                        >
                          <dt className="text-ink-faint flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
                            <Icon className="size-3.5" aria-hidden="true" />
                            {label}
                          </dt>
                          <dd className="text-ink mt-1 text-sm leading-6">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  <BriefChips items={queryMeaning.constraints} title="Must have" />
                  <BriefChips items={queryMeaning.assumptions} title="Assumptions" />
                </TabsContent>
              ) : null}
            </Tabs>
          </section>
        </div>
      </div>
    </header>
  );
}
