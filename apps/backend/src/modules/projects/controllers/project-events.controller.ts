import { buildProjectEventStreamKey, PROJECT_EVENTS_CHANNEL } from '@repo/config';
import { parseProjectStreamEvent } from '@repo/validation';
import type { Request, RequestHandler } from 'express';
import type { z } from 'zod';

import { streamResumableEventsToResponse } from '../../../shared/sse/resumable-sse-stream';
import { isValidStreamId } from '../../../shared/sse/stream-id-comparison';
import { requireSessionUserId } from '../../../utils/require-session-user';
import { projectReadService } from '../services/project-read.service';
import type {
  ProjectEventsQuerySchema,
  ProjectIdParamsSchema,
} from '../validators/projects.schema';
import type { ProjectEventsControllerDependencies } from '@repo/types/backend/modules/projects/controllers/project-events.controller';

type ProjectEventsQuery = z.infer<typeof ProjectEventsQuerySchema>;
type ProjectIdParams = z.infer<typeof ProjectIdParamsSchema>;

/** The Last-Event-ID header when it is a stream id, else ?lastEventId=, else null (replay all). */
function readLastEventId(request: Request): string | null {
  const header = request.header('last-event-id');
  if (header !== undefined && isValidStreamId(header)) {
    return header;
  }
  return (request.query as ProjectEventsQuery).lastEventId ?? null;
}

/** GET /api/projects/:projectId/events — the owner's resumable project event stream. */
export function createProjectEventsController(
  dependencies: ProjectEventsControllerDependencies = {}
): RequestHandler {
  const readUserId = dependencies.readUserId ?? requireSessionUserId;
  // Archived projects answer 404 like every other spec 10 read route (R3).
  const requireOwnedProject =
    dependencies.requireOwnedProject ??
    ((input: { userId: string; projectId: string }) =>
      projectReadService.requireReadableProjectForUser(input));
  const streamEvents = dependencies.streamEvents ?? streamResumableEventsToResponse;

  return async (request, response) => {
    const userId = await readUserId(request);
    const { projectId } = request.params as ProjectIdParams;
    await requireOwnedProject({ userId, projectId });

    await streamEvents({
      request,
      response,
      streamKey: buildProjectEventStreamKey(projectId),
      pubSubChannel: PROJECT_EVENTS_CHANNEL,
      lastEventId: readLastEventId(request),
      eventsToSendWhenStreamIsEmpty: [],
      parseEvent: parseProjectStreamEvent,
      logContext: { projectId, userId },
    });
  };
}

export const streamProjectEventsController = createProjectEventsController();
