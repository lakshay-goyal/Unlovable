'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { GeneratedCodeFile, RevisionFilesResponseData } from '@repo/types';

import {
  previewPatchFromProjectEvent,
  type ProjectPreviewPatch,
} from '../utils/project-preview-state';
import {
  applyProjectEventToChatMessages,
  buildOptimisticSubmissionMessages,
  describeCreateTurnFailure,
  parseProjectStreamEventData,
  type PlaygroundChatMessage,
} from '../utils/project-turn-chat';
import { createRevisionLoadTracker } from '../utils/revision-load-tracker';

import { fetchBackend, getBackendUrl } from '@/shared/api/backend-api';

type ChatMessagesUpdate = (messages: PlaygroundChatMessage[]) => PlaygroundChatMessage[];

const NETWORK_ERROR_STATUS = 0;

export interface UseProjectEditTurnsInput {
  projectId: string | null;
  onChatMessagesChange: (update: ChatMessagesUpdate) => void;
  onFilesReplaced: (files: GeneratedCodeFile[], revisionNumber: number) => void;
  onPreviewPatch: (patch: ProjectPreviewPatch) => void;
}

export interface UseProjectEditTurnsResult {
  isSubmitting: boolean;
  submitChange: (message: string) => Promise<'started' | 'rejected'>;
}

export function useProjectEditTurns(input: UseProjectEditTurnsInput): UseProjectEditTurnsResult {
  const { projectId } = input;
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Callbacks are kept in refs so a new function from the parent on every
  // render does not reopen the event stream.
  const onChatMessagesChangeRef = useRef(input.onChatMessagesChange);
  const onFilesReplacedRef = useRef(input.onFilesReplaced);
  const onPreviewPatchRef = useRef(input.onPreviewPatch);

  useEffect(() => {
    onChatMessagesChangeRef.current = input.onChatMessagesChange;
    onFilesReplacedRef.current = input.onFilesReplaced;
    onPreviewPatchRef.current = input.onPreviewPatch;
  }, [input.onChatMessagesChange, input.onFilesReplaced, input.onPreviewPatch]);

  const submitChange = useCallback(
    async (message: string): Promise<'started' | 'rejected'> => {
      if (!projectId) {
        return 'rejected';
      }

      // Step 1: show the user's message and a "working" note right away.
      const optimisticMessages = buildOptimisticSubmissionMessages(message, new Date());
      onChatMessagesChangeRef.current((messages) => [...messages, ...optimisticMessages]);

      // Step 2: ask the backend to start an edit turn.
      setIsSubmitting(true);
      let status = NETWORK_ERROR_STATUS;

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
      } catch {
        status = NETWORK_ERROR_STATUS;
      } finally {
        setIsSubmitting(false);
      }

      // Step 3: a non-2xx answer (or no answer) becomes a friendly chat message.
      const succeeded = status >= 200 && status < 300;

      if (succeeded) {
        return 'started';
      }

      const failureMessage: PlaygroundChatMessage = {
        id: `assistant-turn-rejected-${Date.now()}`,
        role: 'assistant',
        content: describeCreateTurnFailure(status),
        createdAt: new Date().toISOString(),
      };
      onChatMessagesChangeRef.current((messages) => [...messages, failureMessage]);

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

      onChatMessagesChangeRef.current((messages) =>
        applyProjectEventToChatMessages(messages, event)
      );

      if (event.type === 'revision_committed') {
        void replaceFilesWithRevision(event.revisionId, event.revisionNumber);
      }

      const previewPatch = previewPatchFromProjectEvent(event);

      if (previewPatch) {
        onPreviewPatchRef.current(previewPatch);
      }
    };

    return () => {
      revisionTracker.cancel();
      inFlightRevisionFetch?.abort();
      source.close();
    };
  }, [projectId]);

  return { isSubmitting, submitChange };
}
