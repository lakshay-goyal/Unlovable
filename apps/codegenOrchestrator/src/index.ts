import {
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_WORKER_QUEUE,
  type CodeGenerationRequestJob,
  type CodeGenerationStreamEvent,
  type CodeGenerationStreamTokenPayload,
  type CodeGenerationWorkerJob,
  logPlanProcess,
  redisJsonClient,
  sendWebSocketJson,
  verifyCodeGenerationStreamToken,
} from "@repo/config";
import type { ServerWebSocket } from "bun";

type WebSocketData = Pick<
  CodeGenerationStreamTokenPayload,
  "jobId" | "codeGenerationId" | "planId" | "userId"
>;

const port = Number(process.env.CODEGEN_ORCHESTRATOR_PORT ?? 3004);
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
  logPlanProcess("info", "codegen.orchestrator.websocket.open", {
    jobId: socket.data.jobId,
    planId: socket.data.planId,
    codeGenerationId: socket.data.codeGenerationId,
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

  logPlanProcess("info", "codegen.orchestrator.websocket.close", {
    jobId: socket.data.jobId,
    planId: socket.data.planId,
    codeGenerationId: socket.data.codeGenerationId,
    connectedClients: sockets.size,
  });
}

function broadcastEvent(event: CodeGenerationStreamEvent) {
  const sockets = socketsByJobId.get(event.jobId);

  if (!sockets) {
    logPlanProcess("debug", "codegen.orchestrator.event.no_clients", {
      jobId: event.jobId,
      planId: event.planId,
      codeGenerationId: event.codeGenerationId,
      eventType: event.type,
    });
    return;
  }

  for (const socket of sockets) {
    sendWebSocketJson(socket, event);
  }
}

function createWorkerId(jobId: string) {
  return `codegen-worker-${jobId.slice(0, 8)}`;
}

async function startQueueRouter() {
  logPlanProcess("info", "codegen.orchestrator.queue.router.start", {
    requestQueue: CODEGEN_REQUEST_QUEUE,
    workerQueue: CODEGEN_WORKER_QUEUE,
  });

  for (;;) {
    let job: CodeGenerationRequestJob | null = null;

    try {
      job = await queueClient.blockingPopJson<CodeGenerationRequestJob>(
        CODEGEN_REQUEST_QUEUE,
        0,
      );
    } catch (error) {
      logPlanProcess("error", "codegen.orchestrator.redis.queue_unavailable", {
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

    const workerJob: CodeGenerationWorkerJob = {
      ...job,
      workerId: createWorkerId(job.jobId),
      assignedAt: new Date().toISOString(),
    };

    try {
      await eventClient.publishJson<CodeGenerationStreamEvent>(
        CODEGEN_EVENTS_CHANNEL,
        {
          type: "queued",
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          planId: job.planId,
          message: "Code generation queued.",
          createdAt: new Date().toISOString(),
        },
      );

      await queueClient.pushJson(CODEGEN_WORKER_QUEUE, workerJob);
    } catch (error) {
      logPlanProcess("error", "codegen.orchestrator.worker.enqueue.failed", {
        jobId: job.jobId,
        planId: job.planId,
        codeGenerationId: job.codeGenerationId,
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
      await eventClient.subscribeJson<CodeGenerationStreamEvent>(
        CODEGEN_EVENTS_CHANNEL,
        (event) => {
          broadcastEvent(event);
        },
      );
      return;
    } catch (error) {
      logPlanProcess("error", "codegen.orchestrator.event.subscribe.failed", {
        channel: CODEGEN_EVENTS_CHANNEL,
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
      return Response.json({ ok: true });
    }

    if (url.pathname !== "/ws/codegen") {
      return new Response("Not found.", { status: 404 });
    }

    const jobId = url.searchParams.get("jobId");
    const token = url.searchParams.get("token");

    if (!jobId || !token) {
      return new Response("Missing WebSocket credentials.", { status: 400 });
    }

    const payload = verifyCodeGenerationStreamToken(token, { jobId });

    if (!payload) {
      return new Response("Invalid or expired stream token.", { status: 401 });
    }

    const upgraded = server.upgrade(request, {
      data: {
        jobId: payload.jobId,
        codeGenerationId: payload.codeGenerationId,
        planId: payload.planId,
        userId: payload.userId,
      },
    });

    return upgraded
      ? undefined
      : new Response("WebSocket upgrade failed.", { status: 400 });
  },
  websocket: {
    open(socket) {
      addSocket(socket);
      sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
        type: "heartbeat",
        jobId: socket.data.jobId,
        codeGenerationId: socket.data.codeGenerationId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
    close(socket) {
      removeSocket(socket);
    },
    message(socket) {
      sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
        type: "heartbeat",
        jobId: socket.data.jobId,
        codeGenerationId: socket.data.codeGenerationId,
        planId: socket.data.planId,
        createdAt: new Date().toISOString(),
      });
    },
  },
});

logPlanProcess("info", "codegen.orchestrator.server.listening", {
  port,
});
