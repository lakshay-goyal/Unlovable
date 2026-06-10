import {
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_WORKER_QUEUE,
} from '@repo/config';
import {
  logPlanProcess,
  verifyCodeGenerationStreamToken,
  type CodeGenerationRequestJob,
  type CodeGenerationStreamEvent,
  type CodeGenerationStreamTokenPayload,
  type CodeGenerationWorkerJob,
} from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';
import {
  EventSubscriber,
  QueueRouter,
  SocketRegistry,
  createWorkerId,
  sendWebSocketJson,
} from '@repo/pipeline-runtime';

type WebSocketData = Pick<
  CodeGenerationStreamTokenPayload,
  'jobId' | 'codeGenerationId' | 'planId' | 'userId'
>;

const port = Number(process.env.CODEGEN_ORCHESTRATOR_PORT ?? 3004);
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const createRedisClient = () => redisJsonClient(redisUrl);

const socketRegistry = new SocketRegistry<WebSocketData, CodeGenerationStreamEvent>({
  log: logPlanProcess,
  openStage: 'codegen.orchestrator.websocket.open',
  closeStage: 'codegen.orchestrator.websocket.close',
  noClientsStage: 'codegen.orchestrator.event.no_clients',
  getFields: (data) => ({
    jobId: data.jobId,
    planId: data.planId,
    codeGenerationId: data.codeGenerationId,
    userId: data.userId,
  }),
  getEventFields: (event) => ({
    jobId: event.jobId,
    planId: event.planId,
    codeGenerationId: event.codeGenerationId,
  }),
});

const queueRouter = new QueueRouter<CodeGenerationRequestJob, CodeGenerationWorkerJob>({
  requestQueue: CODEGEN_REQUEST_QUEUE,
  workerQueue: CODEGEN_WORKER_QUEUE,
  redisRetryMs,
  createClient: createRedisClient,
  log: logPlanProcess,
  routerStartStage: 'codegen.orchestrator.queue.router.start',
  queueUnavailableStage: 'codegen.orchestrator.redis.queue_unavailable',
  workerEnqueueFailedStage: 'codegen.orchestrator.worker.enqueue.failed',
  getJobFields: (job) => ({
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
  }),
  createWorkerJob: (job) => ({
    ...job,
    workerId: createWorkerId('codegen-worker', job.jobId),
    assignedAt: new Date().toISOString(),
  }),
  publishQueuedEvent: (eventClient, job) =>
    eventClient.publishJson<CodeGenerationStreamEvent>(CODEGEN_EVENTS_CHANNEL, {
      type: 'queued',
      jobId: job.jobId,
      codeGenerationId: job.codeGenerationId,
      planId: job.planId,
      message: 'Code generation queued.',
      createdAt: new Date().toISOString(),
    }) as Promise<void>,
});

const eventSubscriber = new EventSubscriber<CodeGenerationStreamEvent>({
  channel: CODEGEN_EVENTS_CHANNEL,
  redisRetryMs,
  createClient: createRedisClient,
  onEvent: (event) => socketRegistry.broadcast(event),
  log: logPlanProcess,
  subscribeFailedStage: 'codegen.orchestrator.event.subscribe.failed',
});

void eventSubscriber.start();
void queueRouter.start();

Bun.serve<WebSocketData>({
  port,
  fetch(request, server) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return Response.json({ ok: true });
    }

    if (url.pathname !== '/ws/codegen') {
      return new Response('Not found.', { status: 404 });
    }

    const jobId = url.searchParams.get('jobId');
    const token = url.searchParams.get('token');

    if (!jobId || !token) {
      return new Response('Missing WebSocket credentials.', { status: 400 });
    }

    const payload = verifyCodeGenerationStreamToken(token, { jobId });

    if (!payload) {
      return new Response('Invalid or expired stream token.', { status: 401 });
    }

    const upgraded = server.upgrade(request, {
      data: {
        jobId: payload.jobId,
        codeGenerationId: payload.codeGenerationId,
        planId: payload.planId,
        userId: payload.userId,
      },
    });

    return upgraded ? undefined : new Response('WebSocket upgrade failed.', { status: 400 });
  },
  websocket: {
    open(socket) {
      socketRegistry.add(socket);
      sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
        type: 'heartbeat',
        jobId: socket.data.jobId,
        codeGenerationId: socket.data.codeGenerationId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
    close(socket) {
      socketRegistry.remove(socket);
    },
    message(socket) {
      sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
        type: 'heartbeat',
        jobId: socket.data.jobId,
        codeGenerationId: socket.data.codeGenerationId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
  },
});

logPlanProcess('info', 'codegen.orchestrator.server.listening', {
  port,
});
