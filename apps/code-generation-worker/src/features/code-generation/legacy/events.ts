/**
 * Redis pub/sub fan-out for code generation stream events.
 *
 * All worker progress (claimed → xml chunks → sandbox status → completed/error)
 * is published to a single Redis channel that the orchestrator subscribes to and
 * relays over WebSocket. `publishSafely` swallows + reconnects on Redis errors so
 * a transient outage never crashes the worker mid-job. `publishStageLog` both
 * persists to the worker log and emits a `stage_log` event in one call.
 */

/**
 * Redis pub/sub fan-out for code generation stream events.
 *
 * All worker progress (claimed → xml chunks → sandbox status → completed/error)
 * is published to a single Redis channel that the orchestrator subscribes to and
 * relays over WebSocket. `publishSafely` swallows + reconnects on Redis errors so
 * a transient outage never crashes the worker mid-job. `publishStageLog` both
 * persists to the worker log and emits a `stage_log` event in one call.
 */
/**
 * Redis pub/sub fan-out for code generation stream events.
 *
 * All worker progress (claimed → xml chunks → sandbox status → completed/error)
 * is published to a single Redis channel that the orchestrator subscribes to and
 * relays over WebSocket. `publishSafely` swallows + reconnects on Redis errors so
 * a transient outage never crashes the worker mid-job. `publishStageLog` both
 * persists to the worker log and emits a `stage_log` event in one call.
 */
/**
 * Redis pub/sub fan-out for code generation stream events.
 *
 * All worker progress (claimed → xml chunks → sandbox status → completed/error)
 * is published to a single Redis channel that the orchestrator subscribes to and
 * relays over WebSocket. `publishSafely` swallows + reconnects on Redis errors so
 * a transient outage never crashes the worker mid-job. `publishStageLog` both
 * persists to the worker log and emits a `stage_log` event in one call.
 */
import {
  logGenerationPipelineEvent,
  type CodeGenerationStreamEvent,
  type CodeGenerationWorkerJob,
} from '@repo/service-integrations/plans';
import { createRedisJsonClient } from '@repo/service-integrations/redis';
import { redisUrl } from '@repo/utils/config/code-generation';
import { CODEGEN_EVENTS_CHANNEL } from '@repo/utils/constants';

let eventClient = createRedisJsonClient(redisUrl);

async function publish(event: CodeGenerationStreamEvent) {
  await eventClient.publishJson(CODEGEN_EVENTS_CHANNEL, event);
}

export async function publishSafely(event: CodeGenerationStreamEvent) {
  try {
    await publish(event);
  } catch (error) {
    logGenerationPipelineEvent('error', 'codegen.worker.event.publish.failed', {
      jobId: event.jobId,
      codeGenerationId: event.codeGenerationId,
      eventType: event.type,
      error: error instanceof Error ? error.message : 'Unknown Redis error',
    });
    await eventClient.disconnect();
    eventClient = createRedisJsonClient(redisUrl);
  }
}

export async function publishStageLog(
  job: CodeGenerationWorkerJob,
  input: {
    stage: string;
    level?: 'debug' | 'info' | 'warn' | 'error';
    message: string;
    metadata?: Record<string, string | number | boolean | null>;
  }
) {
  logGenerationPipelineEvent(input.level ?? 'info', `codegen.${input.stage}`, {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
    // Persist the message to the worker log too (previously only streamed over
    // SSE), so build/install stderr is recoverable for post-mortem debugging.
    ...(input.message ? { message: input.message.slice(-1_000) } : {}),
    ...(input.metadata ?? {}),
  });
  await publishSafely({
    type: 'stage_log',
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    stage: input.stage,
    level: input.level ?? 'info',
    message: input.message,
    metadata: input.metadata,
    createdAt: new Date().toISOString(),
  });
}
