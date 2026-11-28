import { assertRequiredSecretsArePresent } from '@repo/config/env';
import { PLAN_EVENTS_CHANNEL, PLAN_REQUEST_QUEUE, PLAN_WORKER_QUEUE } from '@repo/config';
import {
  logPlanProcess,
  verifyPlanStreamToken,
  type PlanRequestJob,
  type PlanStreamEvent,
  type PlanStreamTokenPayload,
  type PlanWorkerJob,
} from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';
import {
  EventSubscriber,
  QueueRouter,
  SocketRegistry,
  createWorkerId,
  sendWebSocketJson,
} from '@repo/pipeline-runtime';

assertRequiredSecretsArePresent('plan-orchestrator');

type WebSocketData = Pick<PlanStreamTokenPayload, 'jobId' | 'planId' | 'userId'>;

const port = Number(process.env.PLAN_ORCHESTRATOR_PORT ?? 3003);
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const createRedisClient = () => redisJsonClient(redisUrl);

const socketRegistry = new SocketRegistry<WebSocketData, PlanStreamEvent>({
  log: logPlanProcess,
  openStage: 'orchestrator.websocket.open',
  closeStage: 'orchestrator.websocket.close',
  noClientsStage: 'orchestrator.event.no_clients',
  broadcastStage: 'orchestrator.event.broadcast',
  getFields: (data) => ({
    jobId: data.jobId,
    planId: data.planId,
    userId: data.userId,
  }),
  getEventFields: (event) => ({
    jobId: event.jobId,
    planId: event.planId,
  }),
});

const queueRouter = new QueueRouter<PlanRequestJob, PlanWorkerJob>({
  requestQueue: PLAN_REQUEST_QUEUE,
  workerQueue: PLAN_WORKER_QUEUE,
  redisRetryMs,
  createClient: createRedisClient,
  log: logPlanProcess,
  routerStartStage: 'orchestrator.queue.router.start',
  queueUnavailableStage: 'orchestrator.redis.queue_unavailable',
  jobReceivedStage: 'orchestrator.queue.job.received',
  workerEnqueueStartStage: 'orchestrator.worker.enqueue.start',
  workerEnqueueSuccessStage: 'orchestrator.worker.enqueue.success',
  workerEnqueueFailedStage: 'orchestrator.worker.enqueue.failed',
  getJobFields: (job) => ({
    jobId: job.jobId,
    planId: job.planId,
    userId: job.userId,
    techStack: job.techStack,
    mode: job.mode,
  }),
  getWorkerJobFields: (job) => ({
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  }),
  createWorkerJob: (job) => ({
    ...job,
    workerId: createWorkerId('worker', job.jobId),
    assignedAt: new Date().toISOString(),
  }),
  publishQueuedEvent: async (eventClient, job) => {
    logPlanProcess('debug', 'orchestrator.event.queued.publish.start', {
      jobId: job.jobId,
      planId: job.planId,
      channel: PLAN_EVENTS_CHANNEL,
    });
    await eventClient.publishJson<PlanStreamEvent>(PLAN_EVENTS_CHANNEL, {
      type: 'queued',
      jobId: job.jobId,
      planId: job.planId,
      message: 'Plan request queued.',
      createdAt: new Date().toISOString(),
    });
    logPlanProcess('debug', 'orchestrator.event.queued.publish.success', {
      jobId: job.jobId,
      planId: job.planId,
      channel: PLAN_EVENTS_CHANNEL,
    });
  },
});

const eventSubscriber = new EventSubscriber<PlanStreamEvent>({
  channel: PLAN_EVENTS_CHANNEL,
  redisRetryMs,
  createClient: createRedisClient,
  onEvent: (event) => socketRegistry.broadcast(event),
  log: logPlanProcess,
  subscribeStartStage: 'orchestrator.event.subscribe.start',
  subscribeSuccessStage: 'orchestrator.event.subscribe.success',
  subscribeFailedStage: 'orchestrator.event.subscribe.failed',
});

void eventSubscriber.start();
void queueRouter.start();

Bun.serve<WebSocketData>({
  port,
  fetch(request, server) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      logPlanProcess('debug', 'orchestrator.health.request', {});
      return Response.json({ ok: true });
    }

    if (url.pathname !== '/ws/plans') {
      return new Response('Not found.', { status: 404 });
    }

    const jobId = url.searchParams.get('jobId');
    const token = url.searchParams.get('token');

    if (!jobId || !token) {
      logPlanProcess('warn', 'orchestrator.websocket.missing_credentials', {
        hasJobId: Boolean(jobId),
        hasToken: Boolean(token),
      });
      return new Response('Missing WebSocket credentials.', { status: 400 });
    }

    logPlanProcess('info', 'orchestrator.websocket.upgrade.request', {
      jobId,
    });

    const payload = verifyPlanStreamToken(token, { jobId });

    if (!payload) {
      logPlanProcess('warn', 'orchestrator.websocket.invalid_token', {
        jobId,
      });
      return new Response('Invalid or expired stream token.', { status: 401 });
    }

    logPlanProcess('info', 'orchestrator.websocket.token.valid', {
      jobId: payload.jobId,
      planId: payload.planId,
      userId: payload.userId,
    });

    const upgraded = server.upgrade(request, {
      data: {
        jobId: payload.jobId,
        planId: payload.planId,
        userId: payload.userId,
      },
    });

    return upgraded
      ? undefined
      : (() => {
          logPlanProcess('warn', 'orchestrator.websocket.upgrade.failed', {
            jobId: payload.jobId,
            planId: payload.planId,
          });
          return new Response('WebSocket upgrade failed.', { status: 400 });
        })();
  },
  websocket: {
    open(socket) {
      socketRegistry.add(socket);
      sendWebSocketJson<PlanStreamEvent>(socket, {
        type: 'heartbeat',
        jobId: socket.data.jobId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
    close(socket) {
      socketRegistry.remove(socket);
    },
    message(socket) {
      logPlanProcess('debug', 'orchestrator.websocket.message', {
        jobId: socket.data.jobId,
        planId: socket.data.planId,
      });
      sendWebSocketJson<PlanStreamEvent>(socket, {
        type: 'heartbeat',
        jobId: socket.data.jobId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
  },
});

logPlanProcess('info', 'orchestrator.server.listening', {
  port,
});
