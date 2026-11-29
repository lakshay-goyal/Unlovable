'use client';

import { cn } from '@repo/ui-web/lib/utils';
import {
  CheckCircle2Icon,
  CircleCheckIcon,
  HammerIcon,
  LayersIcon,
  LightbulbIcon,
  Loader2Icon,
  MessageSquareQuoteIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TriangleAlertIcon,
  WandSparklesIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type {
  GeneratedPlan,
  GeneratedPlanSection,
  CodeGenerationResponse,
  PlanResponse,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
  RetrievedComponent,
  StreamMetadata,
} from '@repo/types';
import type { StoredStream } from '@repo/types/web/features/plan/components/plan-stream-details';

import { formatPlanDate, getBuildModeLabel, getTechStackLabel } from '../utils/plan-formatters';
import { parseStoredStream } from '../utils/stored-stream';

import { DesignDocumentView } from './design-document-view';

import type { ReactNode } from 'react';

import { fetchBackend } from '@/shared/api/backend-api';
import {
  AppTopbar,
  getJobStatusTone,
  Mascot,
  StatusPill,
  topbarPillClassName,
} from '@/shared/components/layout/app-topbar';
import { parsePlanStreamMessage } from '@/shared/stream/parse-stream-message';

const shimmerLineClassName =
  'animate-shimmer block h-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]';

const cardClassName = 'border-line bg-paper shadow-soft rounded-[24px] border p-5 sm:p-6';

/** Rotating accent palette for plan section cards. */
const SECTION_ACCENTS = [
  { tile: 'bg-coral-soft text-coral-deep', check: 'text-coral' },
  { tile: 'bg-sky-soft text-sky-deep', check: 'text-sky-deep' },
  { tile: 'bg-sun-soft text-ink', check: 'text-sun' },
  { tile: 'bg-sage-soft text-sage-deep', check: 'text-sage-deep' },
  { tile: 'bg-lilac-soft text-lilac-deep', check: 'text-lilac-deep' },
  { tile: 'bg-blush-soft text-coral-deep', check: 'text-blush' },
];

const SkeletonCard = ({ label }: { label: string }) => (
  <div className="border-line bg-paper/70 rounded-[24px] border border-dashed p-5" role="status">
    <p className="text-ink-soft flex items-center gap-2 text-sm">
      <SparklesIcon className="text-coral size-4 shrink-0 animate-pulse" aria-hidden="true" />
      {label}
    </p>
    <div className="mt-4 grid gap-2.5" aria-hidden="true">
      <span className={cn(shimmerLineClassName, 'w-11/12')} />
      <span className={cn(shimmerLineClassName, 'w-3/4')} />
      <span className={cn(shimmerLineClassName, 'w-1/2')} />
    </div>
  </div>
);

const CardHeading = ({
  icon,
  iconClassName,
  title,
  description,
  trailing,
}: {
  icon: ReactNode;
  iconClassName: string;
  title: string;
  description?: ReactNode;
  trailing?: ReactNode;
}) => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="flex min-w-0 items-center gap-3">
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-[14px]',
          iconClassName
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h2 className="text-ink text-base font-semibold">{title}</h2>
        {description !== undefined ? <p className="text-ink-faint text-xs">{description}</p> : null}
      </div>
    </div>
    {trailing}
  </div>
);

function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info('[plan-generation]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

function getStoredStream(jobId: string) {
  try {
    return parseStoredStream(sessionStorage.getItem(`plan-stream:${jobId}`));
  } catch {
    return null;
  }
}

function resolveStreamMetadata(
  jobId: string,
  initialStream?: StreamMetadata | null
): StoredStream | null {
  if (initialStream?.url) {
    sessionStorage.setItem(`plan-stream:${jobId}`, JSON.stringify(initialStream));
    return initialStream;
  }

  return getStoredStream(jobId);
}

function getStatusLabel(status?: string): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Generating';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'assigned':
      return 'Assigned';
    case undefined:
    default:
      return 'Saved';
  }
}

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
  const [plan, setPlan] = useState(initialPlan);
  const [status, setStatus] = useState(initialPlan?.status ?? 'saved');
  const [workerId, setWorkerId] = useState(initialPlan?.workerId ?? null);
  const [queryValidation, setQueryValidation] = useState<QueryValidationResult | null>(
    initialPlan?.queryValidation ?? null
  );
  const [queryMeaning, setQueryMeaning] = useState<QueryMeaning | null>(
    initialPlan?.queryMeaning ?? null
  );
  const [streamedEnhancedPrompt, setStreamedEnhancedPrompt] = useState(
    initialPlan?.queryMeaning?.enhancedPrompt ?? ''
  );
  const [sections, setSections] = useState<GeneratedPlanSection[]>(
    initialPlan?.generatedPlan?.sections ?? []
  );
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedPlan | null>(
    initialPlan?.generatedPlan ?? null
  );
  const [retrievedComponents, setRetrievedComponents] = useState<RetrievedComponent[]>(
    initialPlan?.generatedPlan?.components ?? []
  );
  const [designMarkdown, setDesignMarkdown] = useState(
    initialPlan?.generatedPlan?.designMarkdown ?? ''
  );
  const [streamError, setStreamError] = useState<string | null>(initialPlan?.errorMessage ?? null);
  const [isApproving, setIsApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const terminalStatusRef = useRef(status);

  useEffect(() => {
    terminalStatusRef.current = status;
  }, [status]);

  const effectiveJobId = jobId ?? plan?.jobId ?? null;
  const isLive = useMemo(
    () => Boolean(effectiveJobId && !['completed', 'failed'].includes(status)),
    [effectiveJobId, status]
  );

  const refreshPlan = useCallback(async (planId: string) => {
    logPlanClient('web.plan.refresh.start', {
      planId,
    });
    const response = await fetchBackend(`/api/plans/${encodeURIComponent(planId)}`);
    const payload = (await response.json().catch(() => null)) as PlanResponse | null;

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    const responsePlan = payload?.data?.plan;
    if (responsePlan === null || responsePlan === undefined) {
      logPlanClient('web.plan.refresh.empty', {
        planId,
        status: response.status,
      });
      return;
    }

    const planData = responsePlan;
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    const stream = payload?.data?.stream;

    if (stream?.url && planData.jobId) {
      sessionStorage.setItem(`plan-stream:${planData.jobId}`, JSON.stringify(stream));
    }

    logPlanClient('web.plan.refresh.success', {
      planId,
      status: planData.status,
    });
    setPlan(planData);
    setStatus(planData.status ?? 'completed');
    setQueryValidation(planData.queryValidation ?? null);
    setQueryMeaning(planData.queryMeaning ?? null);
    setStreamedEnhancedPrompt(planData.queryMeaning?.enhancedPrompt ?? '');
  }, []);

  // In prod the web origin and API origin are cross-site, so the session cookie
  // (Partitioned, set on the API origin) is invisible to the web-origin SSR fetch
  // — `initialPlan` arrives null even for authenticated users. Recover by loading
  // the plan client-side with credentials when SSR produced nothing.
  useEffect(() => {
    if (initialPlan) {
      return;
    }

    const urlId = searchParams.get('id');
    const path = urlId ? `/api/plans/${encodeURIComponent(urlId)}` : '/api/plans/latest';
    let cancelled = false;

    logPlanClient('web.plan.hydrate.start', { planId: urlId });

    void (async () => {
      const response = await fetchBackend(path);
      const payload = (await response.json().catch(() => null)) as PlanResponse | null;
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      const planData = payload?.data?.plan;

      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- reassigned by cleanup
      if (cancelled) {
        return;
      }

      if (planData === null || planData === undefined) {
        logPlanClient('web.plan.hydrate.empty', { planId: urlId, status: response.status });
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      const stream = payload?.data?.stream;
      if (stream?.url && planData.jobId) {
        sessionStorage.setItem(`plan-stream:${planData.jobId}`, JSON.stringify(stream));
      }

      logPlanClient('web.plan.hydrate.success', { planId: planData.id, status: planData.status });
      setPlan(planData);
      setStatus(planData.status ?? 'completed');
      setWorkerId(planData.workerId ?? null);
      setQueryValidation(planData.queryValidation ?? null);
      setQueryMeaning(planData.queryMeaning ?? null);
      setStreamedEnhancedPrompt(planData.queryMeaning?.enhancedPrompt ?? '');
      setSections(planData.generatedPlan?.sections ?? []);
      setGeneratedPlan(planData.generatedPlan ?? null);
      setStreamError(planData.errorMessage ?? null);
    })();

    return () => {
      cancelled = true;
    };
  }, [initialPlan, searchParams]);

  useLayoutEffect(() => {
    if (!effectiveJobId || !plan?.id) {
      logPlanClient('web.stream.skip', {
        jobId: effectiveJobId,
        planId: plan?.id,
        status: terminalStatusRef.current,
      });
      return;
    }

    if (terminalStatusRef.current === 'completed' || terminalStatusRef.current === 'failed') {
      logPlanClient('web.stream.skip', {
        jobId: effectiveJobId,
        planId: plan.id,
        status: terminalStatusRef.current,
      });
      return;
    }

    const storedStream = resolveStreamMetadata(effectiveJobId, initialStream);

    if (!storedStream?.url) {
      logPlanClient('web.stream.missing_session', {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      return;
    }

    if (
      socketRef.current &&
      (socketRef.current.readyState === WebSocket.CONNECTING ||
        socketRef.current.readyState === WebSocket.OPEN)
    ) {
      return;
    }

    logPlanClient('web.stream.connect', {
      jobId: effectiveJobId,
      planId: plan.id,
      expiresAt: storedStream.expiresAt,
    });
    const socket = new WebSocket(storedStream.url);
    socketRef.current = socket;
    let intentionalClose = false;
    let hasOpened = false;

    socket.onopen = () => {
      hasOpened = true;
      logPlanClient('web.stream.open', {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      setStreamError(null);
    };

    socket.onmessage = (message) => {
      const event = parsePlanStreamMessage(message.data);

      if (!event) {
        console.warn('[plan-generation] ignored an invalid plan stream message');
        return;
      }

      logPlanClient('web.stream.event', {
        jobId: event.jobId,
        planId: event.planId,
        eventType: event.type,
      });

      if (event.type === 'heartbeat') {
        return;
      }

      if (event.type === 'queued') {
        setStatus('queued');
        return;
      }

      if (event.type === 'claimed') {
        setStatus('running');
        setWorkerId(event.workerId);
        return;
      }

      if (event.type === 'query_validation') {
        setStatus('running');
        setWorkerId(event.workerId);
        setQueryValidation(event.validation);
        setStreamedEnhancedPrompt('');
        return;
      }

      if (event.type === 'query_meaning_delta') {
        setStatus('running');
        setWorkerId(event.workerId);
        setStreamedEnhancedPrompt((currentPrompt) => currentPrompt + event.delta);
        return;
      }

      if (event.type === 'query_meaning') {
        setStatus('running');
        setWorkerId(event.workerId);
        setQueryMeaning(event.meaning);
        setStreamedEnhancedPrompt((currentPrompt) => currentPrompt || event.meaning.enhancedPrompt);
        return;
      }

      if (event.type === 'components_retrieved') {
        setStatus('running');
        setWorkerId(event.workerId);
        setRetrievedComponents(event.components);
        setDesignMarkdown('');
        return;
      }

      if (event.type === 'design_doc_delta') {
        setStatus('running');
        setWorkerId(event.workerId);
        setDesignMarkdown((current) => current + event.delta);
        return;
      }

      if (event.type === 'design_doc') {
        setStatus('running');
        setWorkerId(event.workerId);
        setRetrievedComponents(event.design.components);
        setDesignMarkdown((current) => current || event.design.markdown);
        return;
      }

      if (event.type === 'chunk') {
        setStreamError(null);
        setStatus('running');
        setWorkerId(event.workerId);
        setSections((currentSections) => {
          const nextSections = [...currentSections];
          nextSections[event.chunkIndex] = event.content;

          return nextSections.filter(Boolean);
        });
        return;
      }

      if (event.type === 'completed') {
        intentionalClose = true;
        setStatus('completed');
        setWorkerId(event.workerId);
        setGeneratedPlan(event.plan);
        setSections(event.plan.sections);
        if (event.plan.components?.length) {
          setRetrievedComponents(event.plan.components);
        }
        if (event.plan.designMarkdown) {
          setDesignMarkdown(event.plan.designMarkdown);
        }
        setStreamError(null);
        sessionStorage.removeItem(`plan-stream:${effectiveJobId}`);
        logPlanClient('web.stream.completed', {
          jobId: event.jobId,
          planId: event.planId,
          workerId: event.workerId,
        });
        void refreshPlan(plan.id);
        socket.close();
        return;
      }

      // Handle error event
      intentionalClose = true;
      setStatus('failed');
      setStreamError(event.message);
      sessionStorage.removeItem(`plan-stream:${effectiveJobId}`);
      logPlanClient('web.stream.error_event', {
        jobId: event.jobId,
        planId: event.planId,
        workerId: event.workerId,
        error: event.message,
      });
      socket.close();
    };

    socket.onerror = () => {
      if (intentionalClose) {
        logPlanClient('web.stream.socket_error.ignored', {
          jobId: effectiveJobId,
          planId: plan.id,
        });
        return;
      }

      logPlanClient('web.stream.socket_error', {
        jobId: effectiveJobId,
        planId: plan.id,
      });

      if (hasOpened) {
        setStreamError('Live stream disconnected. Refresh to load saved progress.');
      }
    };

    socket.onclose = (event) => {
      logPlanClient('web.stream.close', {
        jobId: effectiveJobId,
        planId: plan.id,
        code: event.code,
        reason: event.reason,
        intentionalClose,
      });
    };

    return () => {
      intentionalClose = true;
      logPlanClient('web.stream.cleanup', {
        jobId: effectiveJobId,
        planId: plan.id,
      });
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [effectiveJobId, initialStream, plan?.id, refreshPlan]);

  const approvePlan = useCallback(async () => {
    if (plan?.id === undefined) {
      return;
    }

    setIsApproving(true);
    setApprovalError(null);

    const response = await fetchBackend(`/api/plans/${encodeURIComponent(plan.id)}/approve`, {
      method: 'POST',
    });
    const payload = (await response.json().catch(() => null)) as CodeGenerationResponse | null;

    setIsApproving(false);

    if (response.status === 401) {
      router.push('/signup');
      return;
    }

    if (payload === null) {
      setApprovalError('Unable to start code generation.');
      return;
    }

    const payloadData = payload.data;
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    const codeGeneration = payloadData?.codeGeneration;
    const codeGenId = codeGeneration?.id;

    if (!response.ok || codeGenId === undefined) {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      setApprovalError(payload.message ?? 'Unable to start code generation.');
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    const approvalJobId = payloadData?.jobId ?? codeGeneration?.jobId ?? null;
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    const stream = payloadData?.stream;

    if (approvalJobId !== null && stream?.url !== undefined) {
      sessionStorage.setItem(
        `codegen-stream:${approvalJobId}`,
        JSON.stringify({
          url: stream.url,
          token: stream.token,
          expiresAt: stream.expiresAt,
        })
      );
    }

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

          {isLive ? (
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
          ) : null}

          {queryValidation ? (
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
                  <div
                    className="bg-sky h-full rounded-full"
                    style={{ width: `${confidencePercent}%` }}
                  />
                </div>
                <span className="text-ink-faint shrink-0 text-xs">
                  Confidence {confidencePercent}%
                </span>
              </div>
            </section>
          ) : isLive ? (
            <SkeletonCard label="Validating the query..." />
          ) : null}

          {queryMeaning || streamedEnhancedPrompt ? (
            <section className={cardClassName}>
              <CardHeading
                icon={<LightbulbIcon className="size-5" />}
                iconClassName="bg-lilac-soft text-lilac-deep"
                title="Query meaning"
              />
              {queryMeaning ? (
                <p className="text-ink-soft mt-3 text-sm leading-6">
                  {queryMeaning.conciseSummary}
                </p>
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
          ) : null}

          {sections.length > 0 && !designMarkdown ? (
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
                      <li
                        className="text-ink-soft flex items-start gap-2.5 text-sm leading-6"
                        key={item}
                      >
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
          ) : null}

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
                    <dd className="text-ink-soft mt-1 font-mono text-xs break-all">
                      {effectiveJobId}
                    </dd>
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
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:pb-5">
        <div className="border-line bg-paper/95 shadow-lift pointer-events-auto mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 rounded-[24px] border px-4 py-3 backdrop-blur-xl sm:flex-nowrap sm:rounded-full sm:py-2.5 sm:pr-2.5 sm:pl-5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-full',
                canBuild && 'bg-sage-soft text-sage-deep',
                !canBuild && isLive && 'bg-sky-soft text-sky-deep',
                !canBuild && !isLive && 'bg-blush-soft text-coral-deep'
              )}
              aria-hidden="true"
            >
              {canBuild ? (
                <CheckCircle2Icon className="size-5" />
              ) : isLive ? (
                <Loader2Icon className="size-5 animate-spin" />
              ) : (
                <TriangleAlertIcon className="size-5" />
              )}
            </span>
            <div className="min-w-0" aria-live="polite">
              <p className="text-ink text-sm font-semibold">{actionHeadline}</p>
              <p className="text-ink-faint truncate text-xs">{actionDetail}</p>
              {approvalError ? (
                <p className="text-coral-deep text-xs font-medium" role="alert">
                  {approvalError}
                </p>
              ) : null}
            </div>
          </div>
          <button
            className="bg-coral shadow-soft hover:bg-coral-deep focus-visible:shadow-glow disabled:bg-line disabled:text-ink-faint inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-white transition-colors focus-visible:outline-none disabled:cursor-not-allowed disabled:shadow-none sm:w-auto"
            disabled={!canBuild || isApproving}
            onClick={handleApprove}
            type="button"
          >
            <HammerIcon className="size-4" aria-hidden="true" />
            {isApproving ? 'Starting...' : 'Build it'}
          </button>
        </div>
      </div>
    </div>
  );
};
