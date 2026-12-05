'use client';
import { useLayoutEffect } from 'react';

import { logPlanClient, resolveStreamMetadata } from '../utils/plan-stream-metadata';

import type { PromptPlan, StreamMetadata } from '@repo/shared-types';
import type { PlanStreamAction } from '@repo/shared-types/client-state/plan-stream/plan-stream-reducer';
import type { RefObject, ActionDispatch } from 'react';

import { parsePlanStreamMessage } from '@/shared/stream/parse-stream-message';
import { removePlanStreamSession } from '@/shared/stream/plan-stream-session';
export function usePlanEventStream({
  dispatch,
  effectiveJobId,
  initialStream,
  plan,
  refreshPlan,
  socketRef,
  terminalStatusRef,
}: {
  dispatch: ActionDispatch<[action: PlanStreamAction]>;
  effectiveJobId: string | null;
  initialStream: StreamMetadata | null | undefined;
  plan: PromptPlan | null;
  refreshPlan: (planId: string) => Promise<void>;
  socketRef: RefObject<WebSocket | null>;
  terminalStatusRef: RefObject<string>;
}) {
  const planId = plan?.id;

  useLayoutEffect(() => {
    if (!effectiveJobId || !planId) {
      logPlanClient('web.stream.skip', {
        jobId: effectiveJobId,
        planId,
        status: terminalStatusRef.current,
      });
      return;
    }

    if (terminalStatusRef.current === 'completed' || terminalStatusRef.current === 'failed') {
      logPlanClient('web.stream.skip', {
        jobId: effectiveJobId,
        planId,
        status: terminalStatusRef.current,
      });
      return;
    }

    const storedStream = resolveStreamMetadata(effectiveJobId, initialStream);

    if (!storedStream?.url) {
      logPlanClient('web.stream.missing_session', {
        jobId: effectiveJobId,
        planId,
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
      planId,
      expiresAt: storedStream.expiresAt,
    });
    const socket = new WebSocket(storedStream.url);
    socketRef.current = socket;
    let intentionalClose = false;
    let hasOpened = false;
    // The gateway only forwards live events (no replay), so anything published before the
    // socket opened, or while it was down, is only in the saved row: reload it then.
    const refreshSavedPlan = (reason: string) => {
      refreshPlan(planId).catch((error: unknown) => {
        logPlanClient('web.plan.refresh.failed', {
          planId,
          reason,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    };

    socket.onopen = () => {
      hasOpened = true;
      logPlanClient('web.stream.open', {
        jobId: effectiveJobId,
        planId,
      });
      dispatch({ type: 'error_message_set', message: null });
      refreshSavedPlan('stream_opened');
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

      dispatch({ type: 'stream_event', event });

      if (event.type === 'completed') {
        intentionalClose = true;
        removePlanStreamSession(effectiveJobId);
        logPlanClient('web.stream.completed', {
          jobId: event.jobId,
          planId: event.planId,
          workerId: event.workerId,
        });
        void refreshPlan(planId);
        socket.close();
        return;
      }

      if (event.type === 'error') {
        intentionalClose = true;
        removePlanStreamSession(effectiveJobId);
        logPlanClient('web.stream.error_event', {
          jobId: event.jobId,
          planId: event.planId,
          workerId: event.workerId,
          error: event.message,
        });
        socket.close();
      }
    };

    socket.onerror = () => {
      if (intentionalClose) {
        logPlanClient('web.stream.socket_error.ignored', {
          jobId: effectiveJobId,
          planId,
        });
        return;
      }

      logPlanClient('web.stream.socket_error', {
        jobId: effectiveJobId,
        planId,
      });

      if (hasOpened) {
        dispatch({
          type: 'error_message_set',
          message: 'Live stream disconnected. Refresh to load saved progress.',
        });
      }
    };

    socket.onclose = (event) => {
      logPlanClient('web.stream.close', {
        jobId: effectiveJobId,
        planId,
        code: event.code,
        reason: event.reason,
        intentionalClose,
      });
      const isPlanFinished =
        terminalStatusRef.current === 'completed' || terminalStatusRef.current === 'failed';
      if (!intentionalClose && !isPlanFinished) {
        refreshSavedPlan('stream_closed');
      }
    };

    return () => {
      intentionalClose = true;
      logPlanClient('web.stream.cleanup', {
        jobId: effectiveJobId,
        planId,
      });
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [dispatch, effectiveJobId, initialStream, planId, refreshPlan, socketRef, terminalStatusRef]);
}
