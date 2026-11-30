'use client';

import { MessageSquareQuoteIcon, PlusIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { createPlanStreamState, isTerminalPlanStatus, planStreamReducer } from '@repo/client-state';

import { usePlanEventStream } from '../hooks/use-plan-event-stream';
import { usePlanHydration } from '../hooks/use-plan-hydration';
import { formatPlanDate } from '../utils/plan-formatters';
import { logPlanClient, getStatusLabel } from '../utils/plan-stream-metadata';

import { CardHeading } from './cards/card-heading';
import { cardClassName } from './cards/plan-card-styles';
import { DesignDocumentView } from './design-document-view';
import { PlanBuildAction } from './details/plan-build-action';
import { PlanProgress } from './details/plan-progress';
import { PlanQueryMeaning } from './details/plan-query-meaning';
import { PlanQueryValidation } from './details/plan-query-validation';
import { PlanSections } from './details/plan-sections';
import { PlanSelections } from './details/plan-selections';

import type {
  CodeGenerationResponse,
  PlanResponse,
  PromptPlan,
  StreamMetadata,
} from '@repo/shared-types';

import { fetchBackend } from '@/shared/api/backend-api';
import { ContentLoadError } from '@/shared/components/content-load-error';
import {
  AppTopbar,
  getJobStatusTone,
  Mascot,
  StatusPill,
  topbarPillClassName,
} from '@/shared/components/layout/app-topbar';
import { PlanSkeleton } from '@/shared/components/loading-skeletons';
import { writePlanStreamSession } from '@/shared/stream/plan-stream-session';

export const PlanStreamDetails = ({
  initialPlan,
  initialStream,
  jobId,
}: {
  initialPlan: PromptPlan | null;
  initialStream?: StreamMetadata | null;
  jobId: string | null;
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [planState, dispatch] = useReducer(planStreamReducer, initialPlan, createPlanStreamState);
  const {
    plan,
    status,
    workerId,
    queryValidation,
    queryMeaning,
    enhancedPrompt: streamedEnhancedPrompt,
    sections,
    generatedPlan,
    retrievedComponents,
    designMarkdown,
    errorMessage: streamError,
  } = planState;
  const [isApproving, setIsApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [isLoadingPlan, setIsLoadingPlan] = useState(!initialPlan);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setIsLoadingPlan(true);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);
  const socketRef = useRef<WebSocket | null>(null);
  const terminalStatusRef = useRef(status);

  useEffect(() => {
    terminalStatusRef.current = status;
  }, [status]);

  const effectiveJobId = jobId ?? plan?.jobId ?? null;
  const isLive = useMemo(
    () => Boolean(effectiveJobId && !isTerminalPlanStatus(status)),
    [effectiveJobId, status]
  );

  const refreshPlan = useCallback(async (planId: string) => {
    logPlanClient('web.plan.refresh.start', {
      planId,
    });
    const response = await fetchBackend(`/api/plans/${encodeURIComponent(planId)}`);
    const payload = (await response.json().catch(() => null)) as PlanResponse | null;

    const responsePlan = payload?.data?.plan;
    if (responsePlan === null || responsePlan === undefined) {
      logPlanClient('web.plan.refresh.empty', {
        planId,
        status: response.status,
      });
      return;
    }

    const planData = responsePlan;

    const stream = payload?.data?.stream;

    if (stream?.url && planData.jobId) {
      writePlanStreamSession(planData.jobId, stream);
    }

    logPlanClient('web.plan.refresh.success', {
      planId,
      status: planData.status,
    });
    dispatch({ type: 'plan_loaded', plan: planData });
  }, []);

  // In prod the web origin and API origin are cross-site, so the session cookie
  // (Partitioned, set on the API origin) is invisible to the web-origin SSR fetch
  // — `initialPlan` arrives null even for authenticated users. Recover by loading
  // the plan client-side with credentials when SSR produced nothing.
  usePlanHydration({
    dispatch,
    initialPlan,
    loadAttempt,
    searchParams,
    setIsLoadingPlan,
    setLoadError,
  });

  usePlanEventStream({
    dispatch,
    effectiveJobId,
    initialStream,
    plan,
    refreshPlan,
    socketRef,
    terminalStatusRef,
  });

  const approvePlan = useCallback(async () => {
    if (plan?.id === undefined) {
      return;
    }

    setIsApproving(true);
    setApprovalError(null);

    let response: Response;
    let payload: CodeGenerationResponse | null;

    try {
      response = await fetchBackend(`/api/plans/${encodeURIComponent(plan.id)}/approve`, {
        method: 'POST',
      });
      payload = (await response.json().catch(() => null)) as CodeGenerationResponse | null;
    } catch {
      setApprovalError('Unable to reach the server. Check your connection and try again.');
      return;
    } finally {
      setIsApproving(false);
    }

    if (response.status === 401) {
      router.push('/signup');
      return;
    }

    if (payload === null) {
      setApprovalError('Unable to start code generation.');
      return;
    }

    const payloadData = payload.data;

    const codeGeneration = payloadData?.codeGeneration;
    const codeGenId = codeGeneration?.id;

    if (!response.ok || codeGenId === undefined) {
      setApprovalError(payload.message ?? 'Unable to start code generation.');
      return;
    }

    const approvalJobId = payloadData?.jobId ?? codeGeneration?.jobId ?? null;

    const playgroundUrl = new URL('/playground', window.location.origin);
    playgroundUrl.searchParams.set('id', codeGenId);

    if (approvalJobId !== null) {
      playgroundUrl.searchParams.set('jobId', approvalJobId);
    }

    // Forward the plan's tech stack so the playground SSR can render the matching
    // starter template immediately — the cross-site SSR fetch can't read it from
    // the (null) code-generation record, so without this it defaults to vite.
    playgroundUrl.searchParams.set('stack', plan.techStack);

    router.push(`${playgroundUrl.pathname}${playgroundUrl.search}`);
  }, [plan?.id, plan?.techStack, router]);

  const handleApprove = useCallback(() => {
    void approvePlan();
  }, [approvePlan]);

  if (!plan && isLoadingPlan) {
    return <PlanSkeleton />;
  }

  if (!plan && loadError) {
    return <ContentLoadError message={loadError} onRetry={handleRetryLoad} />;
  }

  if (!plan) {
    return (
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6">
        <AppTopbar className="sticky top-3" section="Plan" />
        <section className="border-line bg-paper shadow-soft relative mx-auto mt-10 w-full max-w-lg overflow-hidden rounded-[28px] border p-8 text-center sm:mt-16">
          <div className="bg-aurora absolute inset-0 opacity-70" aria-hidden="true" />
          <div className="relative">
            <Mascot className="animate-float mx-auto size-24" />
            <h1 className="font-display text-ink mt-4 text-4xl leading-tight">
              No saved request <em className="italic">yet</em>
            </h1>
            <p className="text-ink-soft mt-2 text-sm leading-6">
              Start from the landing page to create a plan.
            </p>
            <Link
              className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow mt-6 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-medium text-white transition-colors focus-visible:outline-none"
              href="/"
            >
              <SparklesIcon className="size-4" aria-hidden="true" />
              Go to landing page
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const canBuild = status === 'completed' && queryValidation?.isValid !== false;
  const progressSteps = [
    { label: 'Validate', done: Boolean(queryValidation) },
    { label: 'Understand', done: Boolean(queryMeaning) },
    { label: 'Components', done: retrievedComponents.length > 0 },
    { label: 'Design', done: designMarkdown.length > 0 },
    { label: 'Plan', done: status === 'completed' },
  ];
  const activeStepIndex = progressSteps.findIndex((step) => !step.done);
  const confidencePercent = queryValidation ? Math.round(queryValidation.confidence * 100) : 0;

  let actionHeadline = 'Saved plan';
  let actionDetail = 'Waiting on the plan worker.';

  if (canBuild) {
    actionHeadline = 'Plan ready. Looks good?';
    actionDetail = 'Approve it and Unlovable starts writing your code.';
  } else if (status === 'failed') {
    actionHeadline = 'Plan generation failed';
    actionDetail = 'Try again with a new prompt from the landing page.';
  } else if (status === 'completed') {
    actionHeadline = 'This prompt needs another pass';
    actionDetail = 'Rephrase it on the landing page and try again.';
  } else if (isLive) {
    actionHeadline = 'Generating your plan...';
    actionDetail = 'You can build as soon as it is ready.';
  }

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6">
      <AppTopbar
        actions={
          <Link aria-label="Start a new prompt" className={topbarPillClassName} href="/">
            <PlusIcon className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">New prompt</span>
          </Link>
        }
        className="sticky top-3"
        section="Plan"
        status={
          <StatusPill
            busy={status === 'running'}
            label={getStatusLabel(status)}
            tone={getJobStatusTone(status)}
          />
        }
        title={generatedPlan?.title ?? 'Build plan'}
      />

      <header className="relative px-1 pt-2 sm:pt-6">
        <p className="text-coral-deep flex items-center gap-2 text-sm font-medium">
          <SparklesIcon className="size-4" aria-hidden="true" />
          Your build plan · saved{' '}
          <time dateTime={plan.createdAt} suppressHydrationWarning>
            {formatPlanDate(plan.createdAt)}
          </time>
        </p>
        <h1 className="font-display text-ink mt-2 max-w-3xl text-4xl leading-[1.05] sm:text-5xl">
          {generatedPlan?.title ??
            (isLive ? (
              <>
                Sketching your <em className="italic">plan</em>...
              </>
            ) : (
              <>
                Your saved build <em className="italic">request</em>
              </>
            ))}
        </h1>
        <p className="text-ink-soft mt-3 max-w-2xl text-base leading-7">
          {generatedPlan?.summary ??
            (isLive
              ? 'Streaming the plan as the worker generates it.'
              : 'The generated plan will appear here.')}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid min-w-0 content-start gap-5">
          <section className={cardClassName}>
            <CardHeading
              description={
                <>
                  Saved{' '}
                  <time dateTime={plan.createdAt} suppressHydrationWarning>
                    {formatPlanDate(plan.createdAt)}
                  </time>
                </>
              }
              icon={<MessageSquareQuoteIcon className="size-5" />}
              iconClassName="bg-coral-soft text-coral-deep"
              title="Your prompt"
              trailing={
                <StatusPill
                  busy={status === 'running'}
                  label={getStatusLabel(status)}
                  tone={getJobStatusTone(status)}
                />
              }
            />
            <blockquote className="border-line-soft bg-cream text-ink mt-4 rounded-[18px] border px-4 py-3 text-base leading-7 whitespace-pre-wrap">
              {plan.prompt}
            </blockquote>
          </section>

          {
            <PlanProgress
              activeStepIndex={activeStepIndex}
              isLive={isLive}
              progressSteps={progressSteps}
              status={status}
            />
          }

          {
            <PlanQueryValidation
              confidencePercent={confidencePercent}
              isLive={isLive}
              queryValidation={queryValidation}
            />
          }

          {
            <PlanQueryMeaning
              isLive={isLive}
              queryMeaning={queryMeaning}
              queryValidation={queryValidation}
              streamedEnhancedPrompt={streamedEnhancedPrompt}
            />
          }

          {
            <PlanSections
              designMarkdown={designMarkdown}
              isLive={isLive}
              queryValidation={queryValidation}
              retrievedComponents={retrievedComponents}
              sections={sections}
              streamedEnhancedPrompt={streamedEnhancedPrompt}
            />
          }

          {streamError ? (
            <p
              className="border-blush/40 bg-blush-soft text-ink flex items-start gap-2.5 rounded-[18px] border px-4 py-3 text-sm font-medium"
              role="alert"
            >
              <TriangleAlertIcon
                className="text-coral-deep mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              {streamError}
            </p>
          ) : null}

          {designMarkdown || retrievedComponents.length > 0 ? (
            <DesignDocumentView
              components={retrievedComponents}
              isStreaming={isLive && !generatedPlan}
              markdown={designMarkdown}
            />
          ) : null}
        </div>

        <PlanSelections effectiveJobId={effectiveJobId} plan={plan} workerId={workerId} />
      </div>

      <PlanBuildAction
        actionDetail={actionDetail}
        actionHeadline={actionHeadline}
        approvalError={approvalError}
        canBuild={canBuild}
        handleApprove={handleApprove}
        isApproving={isApproving}
        isLive={isLive}
      />
    </div>
  );
};
