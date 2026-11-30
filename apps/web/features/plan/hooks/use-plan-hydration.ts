'use client';
import { useEffect } from 'react';

import { logPlanClient } from '../utils/plan-stream-metadata';

import type { PlanResponse, PromptPlan } from '@repo/shared-types';
import type { PlanStreamAction } from '@repo/shared-types/client-state/plan-stream/plan-stream-reducer';
import type { ReadonlyURLSearchParams } from 'next/navigation';
import type { Dispatch, SetStateAction, ActionDispatch } from 'react';

import { fetchBackend } from '@/shared/api/backend-api';
import { writePlanStreamSession } from '@/shared/stream/plan-stream-session';
export function usePlanHydration({
  dispatch,
  initialPlan,
  loadAttempt,
  searchParams,
  setIsLoadingPlan,
  setLoadError,
}: {
  dispatch: ActionDispatch<[action: PlanStreamAction]>;
  initialPlan: PromptPlan | null;
  loadAttempt: number;
  searchParams: ReadonlyURLSearchParams;
  setIsLoadingPlan: Dispatch<SetStateAction<boolean>>;
  setLoadError: Dispatch<SetStateAction<string | null>>;
}) {
  useEffect(() => {
    if (initialPlan) {
      return;
    }

    const urlId = searchParams.get('id');
    const path = urlId ? `/api/plans/${encodeURIComponent(urlId)}` : '/api/plans/latest';
    const controller = new AbortController();

    logPlanClient('web.plan.hydrate.start', { planId: urlId });

    void (async () => {
      try {
        const response = await fetchBackend(path, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        });
        const payload = (await response.json().catch(() => null)) as PlanResponse | null;

        const planData = payload?.data?.plan;

        if (controller.signal.aborted) {
          return;
        }

        if (!response.ok && response.status !== 404) {
          throw new Error('Unable to load your plan. Please try again.');
        }

        if (planData === null || planData === undefined) {
          logPlanClient('web.plan.hydrate.empty', { planId: urlId, status: response.status });
          if (urlId) {
            throw new Error('This plan could not be found. Check the link or try again.');
          }
          return;
        }

        const stream = payload?.data?.stream;
        if (stream?.url && planData.jobId) {
          writePlanStreamSession(planData.jobId, stream);
        }

        logPlanClient('web.plan.hydrate.success', { planId: planData.id, status: planData.status });
        dispatch({ type: 'plan_loaded', plan: planData });
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load your plan.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingPlan(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [initialPlan, searchParams, loadAttempt, dispatch, setLoadError, setIsLoadingPlan]);
}
