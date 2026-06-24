/**
 * HTTP control plane for live preview sandboxes.
 *
 * The playground client holds a short-lived control token and calls this server
 * to keep a sandbox alive (`/sandbox/heartbeat`, which extends the E2B timeout)
 * or tear it down (`/sandbox/stop`). Every request is authenticated by verifying
 * the token against the `codeGeneration` row it claims to control before any E2B
 * action is taken.
 */

import {
  logPlanProcess,
  verifyCodeGenerationSandboxControlToken,
} from '@repo/config/plans';
import { db } from '@repo/db';
import { codeGeneration } from '@repo/db/schema';
import { eq } from 'drizzle-orm';
import { Sandbox, SandboxNotFoundError } from 'e2b';
import {
  sandboxControlAllowedOrigins,
  sandboxControlPort,
  sandboxHeartbeatTimeoutMs,
} from './config';
import { updateSandboxControlState } from './repository';

function getCorsHeaders(request: Request) {
  const origin = request.headers.get('origin');
  const allowOrigin =
    origin &&
    (sandboxControlAllowedOrigins.includes('*') || sandboxControlAllowedOrigins.includes(origin))
      ? origin
      : (sandboxControlAllowedOrigins[0] ?? 'http://localhost:3001');

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json',
  };
}

function jsonResponse(request: Request, status: number, data: Record<string, unknown>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: getCorsHeaders(request),
  });
}

async function readSandboxControlRequest(request: Request) {
  const url = new URL(request.url);
  const authHeader = request.headers.get('authorization');
  let token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : '';
  let codeGenerationId = url.searchParams.get('codeGenerationId') ?? '';

  if (!token || !codeGenerationId) {
    const body = await request.text().catch(() => '');

    if (body) {
      try {
        const parsed = JSON.parse(body) as {
          token?: unknown;
          codeGenerationId?: unknown;
        };
        if (!token && typeof parsed.token === 'string') {
          token = parsed.token;
        }
        if (!codeGenerationId && typeof parsed.codeGenerationId === 'string') {
          codeGenerationId = parsed.codeGenerationId;
        }
      } catch {
        if (!token) {
          token = body.trim();
        }
      }
    }
  }

  return { token, codeGenerationId };
}

type ControlledSandbox =
  | {
      error: Response;
    }
  | {
      payload: NonNullable<ReturnType<typeof verifyCodeGenerationSandboxControlToken>>;
      record: typeof codeGeneration.$inferSelect;
    };

async function getControlledSandbox(request: Request): Promise<ControlledSandbox> {
  const { token, codeGenerationId } = await readSandboxControlRequest(request);

  if (!token || !codeGenerationId) {
    return {
      error: jsonResponse(request, 400, {
        success: false,
        message: 'Sandbox control token and code generation ID are required.',
      }),
    };
  }

  const payload = verifyCodeGenerationSandboxControlToken(token, {
    codeGenerationId,
  });

  if (!payload) {
    return {
      error: jsonResponse(request, 401, {
        success: false,
        message: 'Invalid or expired sandbox control token.',
      }),
    };
  }

  const [record] = await db
    .select()
    .from(codeGeneration)
    .where(eq(codeGeneration.id, payload.codeGenerationId))
    .limit(1);

  if (!record) {
    return {
      error: jsonResponse(request, 404, {
        success: false,
        message: 'Code generation not found.',
      }),
    };
  }

  if (
    record.userId !== payload.userId ||
    record.planId !== payload.planId ||
    record.jobId !== payload.jobId
  ) {
    return {
      error: jsonResponse(request, 401, {
        success: false,
        message: 'Sandbox control token does not match this code generation.',
      }),
    };
  }

  return { payload, record };
}

async function handleSandboxHeartbeat(request: Request) {
  const controlled = await getControlledSandbox(request);

  if ('error' in controlled) {
    return controlled.error;
  }

  const { record } = controlled;

  if (!record.sandboxId) {
    return jsonResponse(request, 400, {
      success: false,
      message: 'Code generation does not have a sandbox yet.',
    });
  }

  if (record.sandboxStatus === 'stopped') {
    return jsonResponse(request, 200, {
      success: true,
      sandboxId: record.sandboxId,
      stopped: true,
      timeoutMs: sandboxHeartbeatTimeoutMs,
    });
  }

  try {
    await Sandbox.setTimeout(record.sandboxId, sandboxHeartbeatTimeoutMs, {
      requestTimeoutMs: 30_000,
    });
    await updateSandboxControlState(record.id, {
      errorMessage: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to extend E2B sandbox.';
    await updateSandboxControlState(record.id, {
      status: 'failed',
      errorMessage: message,
    });

    if (error instanceof SandboxNotFoundError) {
      return jsonResponse(request, 404, {
        success: false,
        message: 'Sandbox was not found or already timed out.',
      });
    }

    throw error;
  }

  return jsonResponse(request, 200, {
    success: true,
    sandboxId: record.sandboxId,
    timeoutMs: sandboxHeartbeatTimeoutMs,
  });
}

async function handleSandboxStop(request: Request) {
  const controlled = await getControlledSandbox(request);

  if ('error' in controlled) {
    return controlled.error;
  }

  const { record } = controlled;

  if (!record.sandboxId) {
    return jsonResponse(request, 200, {
      success: true,
      stopped: true,
    });
  }

  try {
    await Sandbox.kill(record.sandboxId, {
      requestTimeoutMs: 30_000,
    });
  } catch (error) {
    if (!(error instanceof SandboxNotFoundError)) {
      const message = error instanceof Error ? error.message : 'Unable to stop E2B sandbox.';
      await updateSandboxControlState(record.id, {
        status: 'failed',
        errorMessage: message,
      });
      throw error;
    }
  }

  await updateSandboxControlState(record.id, {
    status: 'stopped',
    errorMessage: null,
  });

  return jsonResponse(request, 200, {
    success: true,
    stopped: true,
    sandboxId: record.sandboxId,
  });
}

export function startSandboxControlServer() {
  Bun.serve({
    port: sandboxControlPort,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: getCorsHeaders(request),
        });
      }

      try {
        if (request.method === 'POST' && url.pathname === '/sandbox/heartbeat') {
          return await handleSandboxHeartbeat(request);
        }

        if (request.method === 'POST' && url.pathname === '/sandbox/stop') {
          return await handleSandboxStop(request);
        }

        return jsonResponse(request, 404, {
          success: false,
          message: 'Sandbox control route not found.',
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Sandbox control failed.';
        logPlanProcess('error', 'codegen.sandbox.control.failed', {
          path: url.pathname,
          error: message,
        });
        return jsonResponse(request, 500, {
          success: false,
          message,
        });
      }
    },
  });

  logPlanProcess('info', 'codegen.sandbox.control.start', {
    port: sandboxControlPort,
  });
}
