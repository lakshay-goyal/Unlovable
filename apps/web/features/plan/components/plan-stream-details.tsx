'use client';

import { Badge } from '@repo/ui-web/components/badge';
import { Button } from '@repo/ui-web/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui-web/components/card';
import { HammerIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type {
  GeneratedPlan,
  GeneratedPlanSection,
  CodeGenerationResponse,
  PlanStreamEvent,
  PlanResponse,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
  RetrievedComponent,
  StreamMetadata,
} from '@repo/types';

import { formatPlanDate, getBuildModeLabel, getTechStackLabel } from '../utils/plan-formatters';

import { DesignDocumentView } from './design-document-view';

import { fetchBackend } from '@/shared/api/backend-api';

interface StoredStream {
  url?: string;
  token?: string;
  expiresAt?: string;
}

function logPlanClient(stage: string, fields: Record<string, unknown> = {}) {
  console.info('[plan-generation]', {
    stage,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

function getStoredStream(jobId: string) {
  try {
    const value = sessionStorage.getItem(`plan-stream:${jobId}`);

    return value ? (JSON.parse(value) as StoredStream) : null;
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
      const event = JSON.parse(message.data as string) as PlanStreamEvent;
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
      <Card className="rounded-lg bg-white">
        <CardHeader>
          <CardTitle>No saved request found</CardTitle>
          <CardDescription>Start from the landing page to create a plan.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            className="inline-flex h-9 items-center rounded-lg bg-[#ff4b0a] px-4 text-sm font-medium text-white hover:bg-[#e64205]"
            href="/"
          >
            Go to landing page
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <div className="grid gap-4">
        <Card className="rounded-lg bg-white">
          <CardHeader className="flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>Prompt</CardTitle>
              <CardDescription>Saved {formatPlanDate(plan.createdAt)}</CardDescription>
            </div>
            <Badge variant={status === 'failed' ? 'destructive' : 'secondary'}>
              {getStatusLabel(status)}
            </Badge>
          </CardHeader>
          <CardContent>
            <p className="text-base leading-7 whitespace-pre-wrap">{plan.prompt}</p>
          </CardContent>
        </Card>

        <Card className="rounded-lg bg-white">
          <CardHeader>
            <CardTitle>{generatedPlan?.title ?? 'Generated plan'}</CardTitle>
            <CardDescription>
              {generatedPlan?.summary ??
                (isLive
                  ? 'Streaming the plan as the worker generates it.'
                  : 'The generated plan will appear here.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {queryValidation ? (
              <section className="rounded-lg border border-[#eeeeec] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Query validation</h2>
                  <Badge variant="secondary">{queryValidation.isValid ? 'Valid' : 'Invalid'}</Badge>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#5f5f5a]">{queryValidation.reason}</p>
                <p className="mt-2 text-xs text-[#898989]">
                  Confidence {Math.round(queryValidation.confidence * 100)}%
                </p>
              </section>
            ) : isLive ? (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-4 text-sm text-[#6f6f68]">
                Validating the query...
              </div>
            ) : null}

            {queryMeaning || streamedEnhancedPrompt ? (
              <section className="rounded-lg border border-[#eeeeec] p-4">
                <h2 className="text-base font-semibold">Query meaning</h2>
                {queryMeaning ? (
                  <p className="mt-3 text-sm leading-6 text-[#5f5f5a]">
                    {queryMeaning.conciseSummary}
                  </p>
                ) : null}
                <div className="mt-4 rounded-lg border border-[#eeeeec] bg-[#fafafa] p-3">
                  <p className="text-sm font-medium text-[#272724]">Enhanced prompt</p>
                  <p className="mt-2 text-sm leading-6 whitespace-pre-wrap text-[#5f5f5a]">
                    {streamedEnhancedPrompt || queryMeaning?.enhancedPrompt}
                  </p>
                </div>
                {queryMeaning ? (
                  <dl className="mt-4 grid gap-3 text-sm">
                    <div>
                      <dt className="font-medium text-[#272724]">Intent</dt>
                      <dd className="mt-1 text-[#5f5f5a]">{queryMeaning.intent}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[#272724]">Requested outcome</dt>
                      <dd className="mt-1 text-[#5f5f5a]">{queryMeaning.requestedOutcome}</dd>
                    </div>
                  </dl>
                ) : null}
              </section>
            ) : queryValidation?.isValid && isLive ? (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-4 text-sm text-[#6f6f68]">
                Extracting query meaning...
              </div>
            ) : null}

            {sections.length > 0 && !designMarkdown ? (
              sections.map((section) => (
                <section className="rounded-lg border border-[#eeeeec] p-4" key={section.title}>
                  <h2 className="text-base font-semibold">{section.title}</h2>
                  <ul className="mt-3 grid list-disc gap-2 pl-5 text-sm leading-6 text-[#5f5f5a]">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ))
            ) : isLive && !designMarkdown && retrievedComponents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#d8d8d4] p-6 text-sm text-[#6f6f68]">
                {streamedEnhancedPrompt
                  ? 'Enhanced prompt is streaming from the LLM worker...'
                  : queryValidation?.isValid
                    ? 'Extracting query meaning from the LLM worker...'
                    : 'Waiting for query validation...'}
              </div>
            ) : null}

            {streamError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {streamError}
              </p>
            ) : null}
          </CardContent>
        </Card>

        {designMarkdown || retrievedComponents.length > 0 ? (
          <DesignDocumentView
            components={retrievedComponents}
            isStreaming={isLive && !generatedPlan}
            markdown={designMarkdown}
          />
        ) : null}
      </div>

      <Card className="h-fit rounded-lg bg-white">
        <CardHeader>
          <CardTitle>Selections</CardTitle>
          <CardDescription>Stored with this request</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4">
            <div>
              <dt className="text-xs font-medium text-[#898989] uppercase">Tech stack</dt>
              <dd className="mt-1 text-base font-medium">{getTechStackLabel(plan.techStack)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#898989] uppercase">Mode</dt>
              <dd className="mt-1 text-base font-medium">{getBuildModeLabel(plan.mode)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#898989] uppercase">Request ID</dt>
              <dd className="mt-1 font-mono text-xs break-all">{plan.id}</dd>
            </div>
            {effectiveJobId ? (
              <div>
                <dt className="text-xs font-medium text-[#898989] uppercase">Job ID</dt>
                <dd className="mt-1 font-mono text-xs break-all">{effectiveJobId}</dd>
              </div>
            ) : null}
            {workerId ? (
              <div>
                <dt className="text-xs font-medium text-[#898989] uppercase">Worker</dt>
                <dd className="mt-1 font-mono text-xs break-all">{workerId}</dd>
              </div>
            ) : null}
          </dl>
          {status === 'completed' && queryValidation?.isValid !== false ? (
            <div className="mt-6 grid gap-2">
              <Button
                className="bg-[#ff4b0a] text-white hover:bg-[#e64205]"
                disabled={isApproving}
                onClick={handleApprove}
                type="button"
              >
                <HammerIcon className="size-4" aria-hidden="true" />
                {isApproving ? 'Starting...' : 'Approve and build'}
              </Button>
              {approvalError ? (
                <p className="text-sm font-medium text-red-600">{approvalError}</p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
};
