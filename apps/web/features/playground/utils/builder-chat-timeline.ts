import { readEditReplyProgress } from './edit-reply-progress';

import type {
  GeneratedCodeAction,
  ProjectStreamEvent,
  TurnKind,
  TurnSummary,
} from '@repo/shared-types';
import type {
  BuilderChatFileStep,
  BuilderChatPreviewState,
  BuilderChatTimeline,
  BuilderChatTurn,
  BuilderChatTurnStatus,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';

export const EMPTY_BUILDER_CHAT_TIMELINE: BuilderChatTimeline = { turns: [] };

const STATUS_RANK: Record<BuilderChatTurnStatus, number> = {
  sending: 0,
  queued: 1,
  running: 2,
  completed: 3,
  failed: 3,
};

function isFinished(status: BuilderChatTurnStatus): boolean {
  return status === 'completed' || status === 'failed';
}

/** Events and the turns list can arrive in any order: a status only moves forward. */
function advanceStatus(
  current: BuilderChatTurnStatus,
  next: BuilderChatTurnStatus
): BuilderChatTurnStatus {
  if (isFinished(current)) return current;
  return STATUS_RANK[next] > STATUS_RANK[current] ? next : current;
}

function turnKeyFor(turnId: string): string {
  return `turn-${turnId}`;
}

function newTurn(input: {
  key: string;
  turnId: string | null;
  kind: TurnKind;
  userMessage: string | null;
  status: BuilderChatTurnStatus;
  createdAt: string;
}): BuilderChatTurn {
  return {
    ...input,
    replyText: '',
    nextChunkIndex: 0,
    appliedPaths: [],
    failedEdits: [],
    revisionId: null,
    summary: null,
    errorMessage: null,
    preview: null,
  };
}

/** Confirmed turns in server order, then turns still waiting for an id. */
function sortTurns(turns: BuilderChatTurn[]): BuilderChatTurn[] {
  const confirmed = turns.filter((turn) => turn.turnId !== null);
  const waiting = turns.filter((turn) => turn.turnId === null);
  confirmed.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  return [...confirmed, ...waiting];
}

function replaceTurn(
  timeline: BuilderChatTimeline,
  key: string,
  update: (turn: BuilderChatTurn) => BuilderChatTurn
): BuilderChatTimeline {
  return {
    turns: timeline.turns.map((turn) => (turn.key === key ? update(turn) : turn)),
  };
}

/** Folds the progress a placeholder collected (from early events) into the turn that owns it. */
function mergeProgress(target: BuilderChatTurn, source: BuilderChatTurn): BuilderChatTurn {
  const useSourceReply = source.replyText.length > target.replyText.length;
  return {
    ...target,
    userMessage: target.userMessage ?? source.userMessage,
    status: advanceStatus(target.status, source.status),
    replyText: useSourceReply ? source.replyText : target.replyText,
    nextChunkIndex: useSourceReply ? source.nextChunkIndex : target.nextChunkIndex,
    appliedPaths: [...new Set([...target.appliedPaths, ...source.appliedPaths])],
    failedEdits: [
      ...target.failedEdits,
      ...source.failedEdits.filter(
        (failed) => !target.failedEdits.some((existing) => existing.path === failed.path)
      ),
    ],
    revisionId: target.revisionId ?? source.revisionId,
    summary: target.summary ?? source.summary,
    errorMessage: target.errorMessage ?? source.errorMessage,
    preview: target.preview ?? source.preview,
  };
}

/** Shows the user's message at once, before the backend has accepted it. */
export function addPendingTurn(
  timeline: BuilderChatTimeline,
  input: { key: string; message: string; createdAt: string }
): BuilderChatTimeline {
  const turn = newTurn({
    key: input.key,
    turnId: null,
    kind: 'edit',
    userMessage: input.message,
    status: 'sending',
    createdAt: input.createdAt,
  });
  return { turns: [...timeline.turns, turn] };
}

/** Gives a pending turn its server id; progress that arrived first under that id is kept. */
export function confirmPendingTurn(
  timeline: BuilderChatTimeline,
  key: string,
  summary: TurnSummary
): BuilderChatTimeline {
  const pending = timeline.turns.find((turn) => turn.key === key);
  if (!pending) return timeline;

  const placeholder = timeline.turns.find((turn) => turn.key !== key && turn.turnId === summary.id);
  let confirmed: BuilderChatTurn = {
    ...pending,
    turnId: summary.id,
    kind: summary.kind,
    createdAt: summary.createdAt,
    status: advanceStatus(pending.status, 'queued'),
  };
  if (placeholder) confirmed = mergeProgress(confirmed, placeholder);

  const others = timeline.turns.filter((turn) => turn.key !== key && turn.key !== placeholder?.key);
  return { turns: sortTurns([...others, confirmed]) };
}

/** The backend refused the request: the user's message stays, with the reason under it. */
export function rejectPendingTurn(
  timeline: BuilderChatTimeline,
  key: string,
  errorMessage: string
): BuilderChatTimeline {
  return replaceTurn(timeline, key, (turn) => ({ ...turn, status: 'failed', errorMessage }));
}

function statusFromTurnSummary(summary: TurnSummary): BuilderChatTurnStatus {
  if (summary.status === 'cancelled') return 'failed';
  return summary.status;
}

/** Merges the stored turns of the project (oldest first) into the timeline. */
export function mergeTurnHistory(
  timeline: BuilderChatTimeline,
  history: TurnSummary[]
): BuilderChatTimeline {
  let turns = [...timeline.turns];

  for (const summary of history) {
    const index = turns.findIndex((turn) => turn.turnId === summary.id);
    const status = statusFromTurnSummary(summary);
    const errorMessage =
      summary.status === 'cancelled' ? 'This change was cancelled.' : summary.errorMessage;

    if (index === -1) {
      const turn = newTurn({
        key: turnKeyFor(summary.id),
        turnId: summary.id,
        kind: summary.kind,
        userMessage: summary.userMessage,
        status,
        createdAt: summary.createdAt,
      });
      turns.push({
        ...turn,
        revisionId: summary.resultRevisionId,
        summary: summary.assistantSummary,
        errorMessage: status === 'failed' ? errorMessage : null,
      });
      continue;
    }

    const existing = turns[index]!;
    const nextStatus = advanceStatus(existing.status, status);
    turns = turns.map((turn, turnIndex) =>
      turnIndex === index
        ? {
            ...existing,
            kind: summary.kind,
            userMessage: existing.userMessage ?? summary.userMessage,
            createdAt: summary.createdAt,
            status: nextStatus,
            revisionId: existing.revisionId ?? summary.resultRevisionId,
            summary: existing.summary ?? summary.assistantSummary,
            errorMessage: existing.errorMessage ?? (nextStatus === 'failed' ? errorMessage : null),
          }
        : turn
    );
  }

  return { turns: sortTurns(turns) };
}

/** The turn an event belongs to, creating a placeholder (or adopting a pending edit) when new. */
function ensureTurn(
  timeline: BuilderChatTimeline,
  turnId: string,
  createdAt: string,
  kind: TurnKind | null
): { timeline: BuilderChatTimeline; key: string } {
  const existing = timeline.turns.find((turn) => turn.turnId === turnId);
  if (existing) return { timeline, key: existing.key };

  // The stream can announce a new edit before the POST that created it answers; the oldest
  // pending edit is that turn.
  if (kind === 'edit') {
    const pending = timeline.turns.find(
      (turn) => turn.turnId === null && turn.status === 'sending'
    );
    if (pending) {
      const adopted = replaceTurn(timeline, pending.key, (turn) => ({
        ...turn,
        turnId,
        createdAt,
        status: 'queued',
      }));
      return { timeline: { turns: sortTurns(adopted.turns) }, key: pending.key };
    }
  }

  const placeholder = newTurn({
    key: turnKeyFor(turnId),
    turnId,
    kind: kind ?? 'edit',
    userMessage: null,
    status: 'queued',
    createdAt,
  });
  return {
    timeline: { turns: sortTurns([...timeline.turns, placeholder]) },
    key: placeholder.key,
  };
}

function appendReplyDelta(
  turn: BuilderChatTurn,
  chunkIndex: number,
  delta: string
): BuilderChatTurn {
  // Index 0 again means the worker started the model call over (retry or fallback model).
  if (chunkIndex === 0 && turn.nextChunkIndex > 0) {
    return { ...turn, replyText: delta, nextChunkIndex: 1 };
  }
  if (chunkIndex < turn.nextChunkIndex) return turn;
  return { ...turn, replyText: turn.replyText + delta, nextChunkIndex: chunkIndex + 1 };
}

function previewStateFromEvent(event: ProjectStreamEvent): BuilderChatPreviewState | null {
  if (event.type === 'preview_ready') return 'ready';
  if (event.type === 'preview_failed') return 'failed';
  if (event.type !== 'preview_status') return null;
  if (event.status === 'ready') return 'ready';
  if (event.status === 'failed') return 'failed';
  if (event.status === 'stopped' || event.status === 'paused') return null;
  return 'updating';
}

function applyPreviewEvent(
  timeline: BuilderChatTimeline,
  event: ProjectStreamEvent
): BuilderChatTimeline {
  const preview = previewStateFromEvent(event);
  const revisionId = 'revisionId' in event ? event.revisionId : null;
  if (!preview || !revisionId) return timeline;

  const turn = timeline.turns.find((candidate) => candidate.revisionId === revisionId);
  if (!turn) return timeline;
  return replaceTurn(timeline, turn.key, (current) => ({ ...current, preview }));
}

/** Applies one project stream event; replays and redeliveries leave the timeline unchanged. */
export function applyProjectEventToTimeline(
  timeline: BuilderChatTimeline,
  event: ProjectStreamEvent
): BuilderChatTimeline {
  switch (event.type) {
    case 'turn_queued':
    case 'turn_started': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, event.kind);
      const status = event.type === 'turn_started' ? 'running' : 'queued';
      return replaceTurn(ensured.timeline, ensured.key, (turn) => ({
        ...turn,
        kind: event.kind,
        status: advanceStatus(turn.status, status),
      }));
    }
    case 'llm_delta': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) =>
        appendReplyDelta(
          { ...turn, status: advanceStatus(turn.status, 'running') },
          event.chunkIndex,
          event.delta
        )
      );
    }
    case 'edit_applied': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) =>
        turn.appliedPaths.includes(event.path)
          ? turn
          : { ...turn, appliedPaths: [...turn.appliedPaths, event.path] }
      );
    }
    case 'edit_failed': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) =>
        turn.failedEdits.some((failed) => failed.path === event.path)
          ? turn
          : {
              ...turn,
              failedEdits: [...turn.failedEdits, { path: event.path, reason: event.reason }],
            }
      );
    }
    case 'revision_committed': {
      if (!event.turnId) return timeline;
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) => ({
        ...turn,
        revisionId: event.revisionId,
        // A new revision is always previewed next.
        preview: turn.preview ?? 'updating',
      }));
    }
    case 'turn_completed': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) => ({
        ...turn,
        status: advanceStatus(turn.status, 'completed'),
        revisionId: turn.revisionId ?? event.revisionId,
        summary: event.summary?.trim() ? event.summary : turn.summary,
      }));
    }
    case 'turn_failed': {
      const ensured = ensureTurn(timeline, event.turnId, event.createdAt, null);
      return replaceTurn(ensured.timeline, ensured.key, (turn) => ({
        ...turn,
        status: advanceStatus(turn.status, 'failed'),
        errorMessage: turn.errorMessage ?? event.message,
      }));
    }
    case 'preview_status':
    case 'preview_ready':
    case 'preview_failed':
      return applyPreviewEvent(timeline, event);
    case 'stage_log':
      return timeline;
  }
}

/** The file rows of an edit, repair or revert turn: streamed edits first, then late results. */
export function getTurnFileSteps(turn: BuilderChatTurn): BuilderChatFileStep[] {
  const progress = readEditReplyProgress(turn.replyText);
  const steps = new Map<string, BuilderChatFileStep & { closed: boolean }>();

  for (const edit of progress.edits) {
    steps.set(edit.path, {
      path: edit.path,
      operation: edit.operation,
      status: 'writing',
      detail: null,
      closed: edit.closed,
    });
  }
  for (const path of [...turn.appliedPaths, ...turn.failedEdits.map((failed) => failed.path)]) {
    if (!steps.has(path)) {
      steps.set(path, { path, operation: 'update', status: 'writing', detail: null, closed: true });
    }
  }

  return [...steps.values()].map(({ closed, ...step }) => {
    const failed = turn.failedEdits.find((candidate) => candidate.path === step.path);
    if (failed) return { ...step, status: 'failed', detail: failed.reason };
    if (turn.appliedPaths.includes(step.path) || turn.status === 'completed') {
      return { ...step, status: 'done' };
    }
    if (turn.status === 'failed') return { ...step, status: 'stopped' };
    return { ...step, status: closed ? 'done' : 'writing' };
  });
}

/** The summary the model has streamed so far, before `turn_completed` brings the final one. */
export function getStreamingSummary(turn: BuilderChatTurn): string | null {
  return readEditReplyProgress(turn.replyText).summary;
}

/**
 * The file rows of the first build, from the Bolt actions parsed so far. A file written twice keeps
 * its first position; while the build runs the newest file is the one being written.
 */
export function getCreateTurnFileSteps(input: {
  actions: GeneratedCodeAction[];
  starterPaths: Set<string>;
  codegenStatus: string;
}): BuilderChatFileStep[] {
  const isRunning = !['completed', 'failed', 'saved'].includes(input.codegenStatus);
  const fileActions = input.actions.filter(
    (action): action is GeneratedCodeAction & { filePath: string } =>
      action.type === 'file' && Boolean(action.filePath)
  );
  const lastPath = fileActions.at(-1)?.filePath ?? null;
  const steps = new Map<string, BuilderChatFileStep>();

  for (const action of fileActions) {
    if (steps.has(action.filePath)) continue;
    steps.set(action.filePath, {
      path: action.filePath,
      operation: input.starterPaths.has(action.filePath) ? 'update' : 'create',
      status: 'done',
      detail: null,
    });
  }

  if (lastPath) {
    const last = steps.get(lastPath)!;
    if (isRunning) steps.set(lastPath, { ...last, status: 'writing' });
    else if (input.codegenStatus === 'failed') steps.set(lastPath, { ...last, status: 'stopped' });
  }

  return [...steps.values()];
}
