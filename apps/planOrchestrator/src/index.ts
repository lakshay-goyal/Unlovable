import {
  PLAN_EVENTS_CHANNEL,
  PLAN_REQUEST_QUEUE,
  PLAN_WORKER_QUEUE,
  type PlanRequestJob,
  type PlanStreamEvent,
  type PlanStreamTokenPayload,
  type PlanWorkerJob,
  logPlanProcess,
  redisJsonClient,
  sendWebSocketJson,
  verifyPlanStreamToken,
} from "@repo/config";
import type { ServerWebSocket } from "bun";

type WebSocketData = Pick<PlanStreamTokenPayload, "jobId" | "planId" | "userId">;

const port = Number(process.env.PLAN_ORCHESTRATOR_PORT ?? 3003);
const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
let queueClient = redisJsonClient(redisUrl);
let eventClient = redisJsonClient(redisUrl);
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const socketsByJobId = new Map<string, Set<ServerWebSocket<WebSocketData>>>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function addSocket(socket: ServerWebSocket<WebSocketData>) {
  const sockets = socketsByJobId.get(socket.data.jobId) ?? new Set();
  sockets.add(socket);
  socketsByJobId.set(socket.data.jobId, sockets);
  logPlanProcess("info", "orchestrator.websocket.open", {
    jobId: socket.data.jobId,
    planId: socket.data.planId,
    userId: socket.data.userId,
    connectedClients: sockets.size,
  });
}

function removeSocket(socket: ServerWebSocket<WebSocketData>) {
  const sockets = socketsByJobId.get(socket.data.jobId);

  if (!sockets) {
    return;
  }

  sockets.delete(socket);

  if (sockets.size === 0) {
    socketsByJobId.delete(socket.data.jobId);
  }

  logPlanProcess("info", "orchestrator.websocket.close", {
    jobId: socket.data.jobId,
    planId: socket.data.planId,
    userId: socket.data.userId,
    connectedClients: sockets.size,
  });
}

function broadcastEvent(event: PlanStreamEvent) {
  const sockets = socketsByJobId.get(event.jobId);

  if (!sockets) {
    logPlanProcess("debug", "orchestrator.event.no_clients", {
      jobId: event.jobId,
      planId: event.planId,
      eventType: event.type,
    });
    return;
  }

  logPlanProcess("debug", "orchestrator.event.broadcast", {
    jobId: event.jobId,
    planId: event.planId,
    eventType: event.type,
    connectedClients: sockets.size,
  });

  for (const socket of sockets) {
    sendWebSocketJson(socket, event);
  }
}

function createWorkerId(jobId: string) {
  return `worker-${jobId.slice(0, 8)}`;
}

async function startQueueRouter() {
  logPlanProcess("info", "orchestrator.queue.router.start", {
    requestQueue: PLAN_REQUEST_QUEUE,
    workerQueue: PLAN_WORKER_QUEUE,
  });

  for (;;) {
    let job: PlanRequestJob | null = null;

    try {
      job = await queueClient.blockingPopJson<PlanRequestJob>(
        PLAN_REQUEST_QUEUE,
        0,
      );
    } catch (error) {
      logPlanProcess("error", "orchestrator.redis.queue_unavailable", {
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : "Unknown Redis error",
      });
      queueClient.disconnect();
      queueClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
      continue;
    }

    if (!job) {
      continue;
    }

    logPlanProcess("info", "orchestrator.queue.job.received", {
      jobId: job.jobId,
      planId: job.planId,
      userId: job.userId,
      techStack: job.techStack,
      mode: job.mode,
    });

    const workerJob: PlanWorkerJob = {
      ...job,
      workerId: createWorkerId(job.jobId),
      assignedAt: new Date().toISOString(),
    };

    try {
      logPlanProcess("debug", "orchestrator.event.queued.publish.start", {
        jobId: job.jobId,
        planId: job.planId,
        channel: PLAN_EVENTS_CHANNEL,
      });
      await eventClient.publishJson<PlanStreamEvent>(PLAN_EVENTS_CHANNEL, {
        type: "queued",
        jobId: job.jobId,
        planId: job.planId,
        message: "Plan request queued.",
        createdAt: new Date().toISOString(),
      });
      logPlanProcess("debug", "orchestrator.event.queued.publish.success", {
        jobId: job.jobId,
        planId: job.planId,
        channel: PLAN_EVENTS_CHANNEL,
      });

      logPlanProcess("info", "orchestrator.worker.enqueue.start", {
        jobId: workerJob.jobId,
        planId: workerJob.planId,
        workerId: workerJob.workerId,
        queue: PLAN_WORKER_QUEUE,
      });
      await queueClient.pushJson(PLAN_WORKER_QUEUE, workerJob);
      logPlanProcess("info", "orchestrator.worker.enqueue.success", {
        jobId: workerJob.jobId,
        planId: workerJob.planId,
        workerId: workerJob.workerId,
        queue: PLAN_WORKER_QUEUE,
      });
    } catch (error) {
      logPlanProcess("error", "orchestrator.worker.enqueue.failed", {
        jobId: job.jobId,
        planId: job.planId,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : "Unknown Redis error",
      });
      queueClient.disconnect();
      eventClient.disconnect();
      queueClient = redisJsonClient(redisUrl);
      eventClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
    }
  }
}

async function startEventSubscriber() {
  for (;;) {
    try {
      logPlanProcess("info", "orchestrator.event.subscribe.start", {
        channel: PLAN_EVENTS_CHANNEL,
      });
      await eventClient.subscribeJson<PlanStreamEvent>(
        PLAN_EVENTS_CHANNEL,
        (event) => {
          broadcastEvent(event);
        },
      );
      logPlanProcess("info", "orchestrator.event.subscribe.success", {
        channel: PLAN_EVENTS_CHANNEL,
      });
      return;
    } catch (error) {
      logPlanProcess("error", "orchestrator.event.subscribe.failed", {
        channel: PLAN_EVENTS_CHANNEL,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : "Unknown Redis error",
      });
      eventClient.disconnect();
      eventClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
    }
  }
}

void startEventSubscriber();
void startQueueRouter();

Bun.serve<WebSocketData>({
  port,
  fetch(request, server) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      logPlanProcess("debug", "orchestrator.health.request", {});
      return Response.json({ ok: true });
    }

    if (url.pathname !== "/ws/plans") {
      return new Response("Not found.", { status: 404 });
    }

    const jobId = url.searchParams.get("jobId");
    const token = url.searchParams.get("token");

    if (!jobId || !token) {
      logPlanProcess("warn", "orchestrator.websocket.missing_credentials", {
        hasJobId: Boolean(jobId),
        hasToken: Boolean(token),
      });
      return new Response("Missing WebSocket credentials.", { status: 400 });
    }

    logPlanProcess("info", "orchestrator.websocket.upgrade.request", {
      jobId,
    });

    const payload = verifyPlanStreamToken(token, { jobId });

    if (!payload) {
      logPlanProcess("warn", "orchestrator.websocket.invalid_token", {
        jobId,
      });
      return new Response("Invalid or expired stream token.", { status: 401 });
    }

    logPlanProcess("info", "orchestrator.websocket.token.valid", {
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
          logPlanProcess("warn", "orchestrator.websocket.upgrade.failed", {
            jobId: payload.jobId,
            planId: payload.planId,
          });
          return new Response("WebSocket upgrade failed.", { status: 400 });
        })();
  },
  websocket: {
    open(socket) {
      addSocket(socket);
      sendWebSocketJson<PlanStreamEvent>(socket, {
        type: "heartbeat",
        jobId: socket.data.jobId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
    close(socket) {
      removeSocket(socket);
    },
    message(socket) {
      logPlanProcess("debug", "orchestrator.websocket.message", {
        jobId: socket.data.jobId,
        planId: socket.data.planId,
      });
      sendWebSocketJson<PlanStreamEvent>(socket, {
        type: "heartbeat",
        jobId: socket.data.jobId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
  },
});

logPlanProcess("info", "orchestrator.server.listening", {
  port,
});
