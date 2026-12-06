'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { NETWORK_ERROR_STATUS } from '@repo/utils/constants/clients/web';

import {
  addPendingTurn,
  applyProjectEventToTimeline,
  confirmPendingTurn,
  mergeTurnHistory,
  rejectPendingTurn,
} from '../utils/builder-chat-timeline';
import { previewPatchFromProjectEvent } from '../utils/project-preview-state';
import { describeCreateTurnFailure, parseProjectStreamEventData } from '../utils/project-turn-chat';
import { createRevisionLoadTracker } from '../utils/revision-load-tracker';

import type {
  CreateTurnResponseData,
  RevisionFilesResponseData,
  TurnSummary,
  TurnsListResponseData,
} from '@repo/shared-types';
import type {
  UseProjectEditTurnsInput,
  UseProjectEditTurnsResult,
} from '@repo/shared-types/web/features/playground/hooks/use-project-edit-turns';

import { fetchBackend, getBackendUrl } from '@/shared/api/backend-api';

// The backend's largest page; older turns stay out of the chat.
const TURN_HISTORY_LIMIT = 100;

async function readCreatedTurn(response: Response): Promise<TurnSummary | null> {
  const body = (await response.json().catch(() => null)) as {
    data?: CreateTurnResponseData;
  } | null;
  return body?.data?.turn ?? null;
}

export function useProjectEditTurns(input: UseProjectEditTurnsInput): UseProjectEditTurnsResult {
  const { projectId } = input;
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Callbacks are kept in refs so a new function from the parent on every
  // render does not reopen the event stream.
  const onTimelineChangeRef = useRef(input.onTimelineChange);
  const onFilesReplacedRef = useRef(input.onFilesReplaced);
  const onPreviewPatchRef = useRef(input.onPreviewPatch);

  useEffect(() => {
    onTimelineChangeRef.current = input.onTimelineChange;
    onFilesReplacedRef.current = input.onFilesReplaced;
    onPreviewPatchRef.current = input.onPreviewPatch;
  }, [input.onTimelineChange, input.onFilesReplaced, input.onPreviewPatch]);

  const submitChange = useCallback(
    async (message: string): Promise<'started' | 'rejected'> => {
      if (!projectId) {
        return 'rejected';
      }

      // Step 1: show the user's message right away.
      const now = new Date();
      const pendingKey = `pending-${now.getTime()}`;
      onTimelineChangeRef.current((timeline) =>
        addPendingTurn(timeline, { key: pendingKey, message, createdAt: now.toISOString() })
      );

      // Step 2: ask the backend to start an edit turn.
      setIsSubmitting(true);
      let status = NETWORK_ERROR_STATUS;
      let createdTurn: TurnSummary | null = null;

      try {
        const response = await fetchBackend(
          `/api/projects/${encodeURIComponent(projectId)}/turns`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message }),
          }
        );
        status = response.status;

        if (response.ok) {
          createdTurn = await readCreatedTurn(response);
        }
      } catch {
        status = NETWORK_ERROR_STATUS;
      } finally {
        setIsSubmitting(false);
      }

      // Step 3: link the message to its turn, or show why it could not start.
      const succeeded = status >= 200 && status < 300;

      if (succeeded) {
        const turn = createdTurn;

        if (turn) {
          onTimelineChangeRef.current((timeline) => confirmPendingTurn(timeline, pendingKey, turn));
        }

        return 'started';
      }

      onTimelineChangeRef.current((timeline) =>
        rejectPendingTurn(timeline, pendingKey, describeCreateTurnFailure(status))
      );

      return 'rejected';
    },
    [projectId]
  );

  useEffect(() => {
    if (!projectId) {
      return;
    }

    const encodedProjectId = encodeURIComponent(projectId);
    // Only the newest revision is shown; an older fetch is aborted, and every
    // fetch is aborted when the project changes or the view unmounts.
    const revisionTracker = createRevisionLoadTracker();
    let inFlightRevisionFetch: AbortController | null = null;

    async function replaceFilesWithRevision(
      revisionId: string,
      revisionNumber: number
    ): Promise<void> {
      if (!revisionTracker.request(revisionNumber)) {
        return;
      }

      inFlightRevisionFetch?.abort();
      const abortController = new AbortController();
      inFlightRevisionFetch = abortController;

      try {
        const response = await fetchBackend(
          `/api/projects/${encodedProjectId}/revisions/${encodeURIComponent(revisionId)}`,
          { signal: abortController.signal }
        );

        if (!response.ok) {
          console.warn('[playground] could not load revision files', {
            revisionId,
            status: response.status,
          });
          return;
        }

        const body = (await response.json()) as { data?: RevisionFilesResponseData };

        if (!body.data) {
          console.warn('[playground] revision response had no data', { revisionId });
          return;
        }

        if (!revisionTracker.shouldApply(revisionNumber)) {
          return;
        }

        revisionTracker.markApplied(revisionNumber);
        onFilesReplacedRef.current(body.data.files, revisionNumber);
      } catch (error) {
        if (abortController.signal.aborted) {
          return;
        }

        console.warn('[playground] could not load revision files', { revisionId, error });
      }
    }

    // The stored turns give every earlier message, including the prompt of the first build.
    const historyFetch = new AbortController();

    async function loadTurnHistory(): Promise<void> {
      try {
        const response = await fetchBackend(
          `/api/projects/${encodedProjectId}/turns?limit=${TURN_HISTORY_LIMIT}`,
          { signal: historyFetch.signal }
        );

        if (!response.ok) {
          console.warn('[playground] could not load chat history', { status: response.status });
          return;
        }

        const body = (await response.json()) as { data?: TurnsListResponseData };
        const turns = body.data?.turns;

        if (turns && !historyFetch.signal.aborted) {
          onTimelineChangeRef.current((timeline) => mergeTurnHistory(timeline, turns));
        }
      } catch (error) {
        if (!historyFetch.signal.aborted) {
          console.warn('[playground] could not load chat history', { error });
        }
      }
    }

    void loadTurnHistory();

    // EventSource reconnects by itself and resends Last-Event-ID, so resuming
    // after a dropped connection needs no code here.
    const source = new EventSource(getBackendUrl(`/api/projects/${encodedProjectId}/events`), {
      withCredentials: true,
    });

    source.onmessage = (message: MessageEvent<string>): void => {
      const event = parseProjectStreamEventData(message.data);

      if (!event) {
        return;
      }

      onTimelineChangeRef.current((timeline) => applyProjectEventToTimeline(timeline, event));

      if (event.type === 'revision_committed') {
        void replaceFilesWithRevision(event.revisionId, event.revisionNumber);
      }

      const previewPatch = previewPatchFromProjectEvent(event);

      if (previewPatch) {
        onPreviewPatchRef.current(previewPatch);
      }
    };

    return () => {
      historyFetch.abort();
      revisionTracker.cancel();
      inFlightRevisionFetch?.abort();
      source.close();
    };
  }, [projectId]);

  return { isSubmitting, submitChange };
}
