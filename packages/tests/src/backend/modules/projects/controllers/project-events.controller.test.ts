import { NotFoundError, UnauthorizedError } from 'backend/src/errors/api-error.ts';
import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { asyncHandler, validateRequest } from 'backend/src/middleware/index.ts';
import { createProjectEventsController } from 'backend/src/modules/projects/controllers/project-events.controller.ts';
import {
  ProjectEventsQuerySchema,
  ProjectIdParamsSchema,
} from 'backend/src/modules/projects/validators/projects.schema.ts';
import { RedisChannelFanout } from 'backend/src/shared/sse/redis-channel-fanout.ts';
import { createResumableSseStreamer } from 'backend/src/shared/sse/resumable-sse-stream.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express, { type Request, Router } from 'express';

import { PROJECT_EVENTS_CHANNEL, buildProjectEventStreamKey } from '@repo/service-integrations';

import { InMemoryJobEventStream } from '../../../../durable-job-runtime/testing';
import { ManualIntervalTimers } from '../../../shared/sse/__tests__/fake-sse-response';

import type { ProjectStreamEvent } from '@repo/shared-types';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { Server } from 'node:http';

const ownerId = 'user-owner';
const projectId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const silentLog: PipelineLogger = () => {};

function turnQueued(turnId: string): ProjectStreamEvent {
  return {
    type: 'turn_queued',
    projectId,
    turnId,
    kind: 'edit',
    createdAt: '2026-11-28T09:00:00.000Z',
  };
}

/** Reads the signed-in user from a test header; no header means no session. */
async function readUserIdFromTestHeader(request: Request): Promise<string> {
  const userId = request.header('x-test-user-id');
  if (!userId) throw new UnauthorizedError('Please sign in to continue.');
  return userId;
}

async function requireOwnedTestProject(input: { userId: string; projectId: string }) {
  if (input.userId !== ownerId || input.projectId !== projectId) {
    throw new NotFoundError('Project not found.');
  }
  return { id: input.projectId, userId: input.userId };
}

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const stream = new InMemoryJobEventStream();
  for (const turnId of ['turn-1', 'turn-2']) {
    await stream.appendEvent({
      streamKey: buildProjectEventStreamKey(projectId),
      pubSubChannel: PROJECT_EVENTS_CHANNEL,
      event: turnQueued(turnId),
    });
  }
  const timers = new ManualIntervalTimers();
  const streamEvents = createResumableSseStreamer({
    reader: stream,
    fanout: new RedisChannelFanout({ reader: stream, log: silentLog }),
    log: silentLog,
    setIntervalFunction: timers.setIntervalFunction,
    clearIntervalFunction: timers.clearIntervalFunction,
  });
  const controller = createProjectEventsController({
    readUserId: readUserIdFromTestHeader,
    requireOwnedProject: requireOwnedTestProject,
    streamEvents,
  });

  const router = Router();
  router.get(
    '/api/projects/:projectId/events',
    validateRequest(ProjectIdParamsSchema, 'params'),
    validateRequest(ProjectEventsQuerySchema, 'query'),
    asyncHandler(controller)
  );
  const app = express();
  app.use(router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => {
  server.close();
});

/** Opens the stream, reads until `untilText` shows up (or 2 s pass), then disconnects. */
async function openStream(options: {
  userId?: string;
  query?: string;
  lastEventIdHeader?: string;
  untilText: string;
}) {
  const headers: Record<string, string> = {};
  if (options.userId) headers['x-test-user-id'] = options.userId;
  if (options.lastEventIdHeader !== undefined) headers['last-event-id'] = options.lastEventIdHeader;
  const response = await fetch(
    `${baseUrl}/api/projects/${projectId}/events${options.query ?? ''}`,
    { headers }
  );
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('text/event-stream')) {
    return { status: response.status, contentType, text: await response.text() };
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + 2000;
  while (!text.includes(options.untilText) && Date.now() < deadline) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise<{ done: true; value: undefined }>((resolve) =>
        setTimeout(
          () => resolve({ done: true, value: undefined }),
          Math.max(0, deadline - Date.now())
        )
      ),
    ]);
    if (chunk.done) break;
    text += decoder.decode(chunk.value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return { status: response.status, contentType, text };
}

describe('project events controller', () => {
  // TP28 (R14) — edge-case-finder
  test('TP28 a request without a session answers 401 JSON and opens no stream', async () => {
    const result = await openStream({ untilText: 'id:' });

    expect(result.status).toBe(401);
    expect(result.contentType).not.toContain('text/event-stream');
  });

  // TP28 (R3, E9)
  test("TP28 another user's project answers 404 Project not found and opens no stream", async () => {
    const result = await openStream({ userId: 'user-stranger', untilText: 'id:' });

    expect(result.status).toBe(404);
    expect(result.contentType).not.toContain('text/event-stream');
    expect((JSON.parse(result.text) as Record<string, unknown>).message).toBe('Project not found.');
  });

  // TP28 (R9)
  test('TP28 a valid Last-Event-ID header resumes after that id', async () => {
    const result = await openStream({
      userId: ownerId,
      lastEventIdHeader: '1-0',
      untilText: 'id: 2-0',
    });

    expect(result.status).toBe(200);
    expect(result.text).toContain('id: 2-0');
    expect(result.text).not.toContain('id: 1-0');
  });

  test('TP28 without a header the lastEventId query parameter is used', async () => {
    const result = await openStream({
      userId: ownerId,
      query: '?lastEventId=1-0',
      untilText: 'id: 2-0',
    });

    expect(result.text).toContain('id: 2-0');
    expect(result.text).not.toContain('id: 1-0');
  });

  test('TP28 a malformed or empty Last-Event-ID header is ignored and the stream replays from the start', async () => {
    for (const header of ['abc', '']) {
      const result = await openStream({
        userId: ownerId,
        lastEventIdHeader: header,
        untilText: 'id: 2-0',
      });

      expect({ header, status: result.status }).toEqual({ header, status: 200 });
      expect(result.text).toContain('id: 1-0');
      expect(result.text).toContain('id: 2-0');
    }
  });
});
