import {
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_WORKER_QUEUE,
  type CodeGenerationStreamEvent,
  type CodeGenerationWorkerJob,
  type GeneratedCodeAction,
  type GeneratedCodeFile,
  logPlanProcess,
  redisJsonClient,
} from "@repo/config";
import { db } from "@repo/db";
import { codeGeneration } from "@repo/db/schema";
import { eq } from "drizzle-orm";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
let workerClient = redisJsonClient(redisUrl);
let eventClient = redisJsonClient(redisUrl);
const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
const defaultCodegenModel = "moonshotai/kimi-k2.5";
const openRouterUrl = "https://openrouter.ai/api/v1/chat/completions";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLanguageFromPath(filePath: string) {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  const langMap: Record<string, string> = {
    css: "css",
    html: "html",
    js: "javascript",
    jsx: "javascript",
    json: "json",
    md: "markdown",
    py: "python",
    sh: "shell",
    ts: "typescript",
    tsx: "typescript",
  };

  return langMap[ext] || "plaintext";
}

function decodeEntities(value: string) {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&amp;", "&");
}

function parseAttributes(value: string) {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ""] = decodeEntities(match[2] ?? "");
  }

  return attrs;
}

function normalizeActionType(value?: string): GeneratedCodeAction["type"] {
  if (
    value === "chatbot-header" ||
    value === "chatbot-footer" ||
    value === "shell" ||
    value === "file"
  ) {
    return value;
  }

  return "shell";
}

function parseCompletedActions(xml: string) {
  const actions: GeneratedCodeAction[] = [];
  const actionRegex =
    /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
  let actionIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = actionRegex.exec(xml))) {
    const attrs = parseAttributes(match[1] ?? "");
    const type = normalizeActionType(attrs.type);
    const action: GeneratedCodeAction = {
      id: `action-${actionIndex}`,
      type,
      filePath: attrs.filePath,
      content: match[2] ?? "",
    };
    actions.push(action);
    actionIndex += 1;
  }

  const files = actions
    .filter((action) => action.type === "file" && action.filePath)
    .map(
      (action): GeneratedCodeFile => ({
        path: action.filePath ?? "",
        content: action.content.trim(),
        language: getLanguageFromPath(action.filePath ?? ""),
      }),
    );

  return { actions, files };
}

class ArtifactMetadataParser {
  private buffer = "";
  private hasPublishedMetadata = false;

  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly onEvent: (event: CodeGenerationStreamEvent) => Promise<void>,
  ) {}

  async push(delta: string) {
    this.buffer += delta;
    await this.publishMetadataIfReady();
    if (this.buffer.length > 4096) {
      this.buffer = this.buffer.slice(-4096);
    }
  }

  private async publishMetadataIfReady() {
    if (this.hasPublishedMetadata) {
      return;
    }

    const artifactMatch = this.buffer.match(/<boltArtifact\b([^>]*)>/);

    if (!artifactMatch) {
      return;
    }

    const attrs = parseAttributes(artifactMatch[1] ?? "");
    this.hasPublishedMetadata = true;
    await this.onEvent({
      type: "artifact_metadata",
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      artifactId: attrs.id ?? this.job.codeGenerationId,
      title: attrs.title ?? "Generated code",
      createdAt: new Date().toISOString(),
    });
  }
}

async function publish(event: CodeGenerationStreamEvent) {
  await eventClient.publishJson(CODEGEN_EVENTS_CHANNEL, event);
}

async function publishSafely(event: CodeGenerationStreamEvent) {
  try {
    await publish(event);
  } catch (error) {
    logPlanProcess("error", "codegen.worker.event.publish.failed", {
      jobId: event.jobId,
      codeGenerationId: event.codeGenerationId,
      eventType: event.type,
      error: error instanceof Error ? error.message : "Unknown Redis error",
    });
    eventClient.disconnect();
    eventClient = redisJsonClient(redisUrl);
  }
}

async function publishStageLog(
  job: CodeGenerationWorkerJob,
  input: {
    stage: string;
    level?: "debug" | "info" | "warn" | "error";
    message: string;
    metadata?: Record<string, string | number | boolean | null>;
  },
) {
  logPlanProcess(input.level ?? "info", `codegen.${input.stage}`, {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
    ...(input.metadata ?? {}),
  });
  await publishSafely({
    type: "stage_log",
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    stage: input.stage,
    level: input.level ?? "info",
    message: input.message,
    metadata: input.metadata,
    createdAt: new Date().toISOString(),
  });
}

async function markRunning(job: CodeGenerationWorkerJob) {
  await db
    .update(codeGeneration)
    .set({
      status: "running",
      workerId: job.workerId,
      startedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

async function markCompleted(
  job: CodeGenerationWorkerJob,
  artifactXml: string,
  files: GeneratedCodeFile[],
  actions: GeneratedCodeAction[],
) {
  await db
    .update(codeGeneration)
    .set({
      status: "completed",
      artifactXml,
      files,
      actions,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

async function markFailed(job: CodeGenerationWorkerJob, message: string) {
  await db
    .update(codeGeneration)
    .set({
      status: "failed",
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, job.codeGenerationId));
}

function createMessages(job: CodeGenerationWorkerJob) {
  return [
    {
      role: "system",
      content:
        'You are a code generation service for a frontend playground. Return only one XML document in the Bolt format. Use <boltArtifact id="..." title="..."> with multiple <boltAction> children. Each action content must be wrapped in <![CDATA[...]]>. Supported actions are type="chatbot-header", type="shell", type="file" with filePath, and type="chatbot-footer". You must include at least one type="file" action with a valid filePath, and for complete projects include package/config/source files. The host product has shadcn-style shared UI components available in @repo/ui-web/components, including Button, Card, Badge, Textarea, ScrollArea, Resizable, Separator, Tabs, Sheet, Dialog, Tooltip, Input, and related cn utilities. When generating code for this monorepo, prefer those imports; when generating a standalone project, use shadcn/ui-inspired component structure, accessible controls, restrained styling, and reusable local components instead of raw one-off markup. Do not include markdown fences or prose outside XML.',
    },
    {
      role: "user",
      content: JSON.stringify({
        userQuery: job.prompt,
        techStack: job.techStack,
        mode: job.mode,
        queryMeaning: job.queryMeaning,
        approvedPlan: job.generatedPlan,
        requiredOutput:
          "Generate implementation code that follows the user query and approved plan. Include package files, source files, config files, and install shell commands when needed.",
      }),
    },
  ];
}

function getOpenRouterHeaders() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is required for code generation.");
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer":
      process.env.OPENROUTER_SITE_URL ?? "https://unlovable.local",
    "X-Title": process.env.OPENROUTER_SITE_NAME ?? "Unlovable",
  };
}

async function streamCodeGeneration(job: CodeGenerationWorkerJob) {
  await publishStageLog(job, {
    stage: "openrouter.request.start",
    message: "Sending approved plan to OpenRouter.",
    metadata: {
      model: process.env.OPENROUTER_CODEGEN_MODEL ?? defaultCodegenModel,
    },
  });
  const response = await fetch(openRouterUrl, {
    method: "POST",
    headers: getOpenRouterHeaders(),
    body: JSON.stringify({
      model: process.env.OPENROUTER_CODEGEN_MODEL ?? defaultCodegenModel,
      messages: createMessages(job),
      temperature: Number(process.env.OPENROUTER_CODEGEN_TEMPERATURE ?? 0.2),
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const body = await response.text().catch(() => "");
    await publishStageLog(job, {
      stage: "openrouter.request.failed",
      level: "error",
      message: "OpenRouter request failed before streaming.",
      metadata: {
        status: response.status,
      },
    });
    throw new Error(
      `OpenRouter code generation failed with ${response.status}: ${body.slice(0, 500)}`,
    );
  }

  const decoder = new TextDecoder();
  const parser = new ArtifactMetadataParser(job, publishSafely);
  let sseBuffer = "";
  let artifactXml = "";
  let rawChunkIndex = 0;
  let hasReceivedFirstChunk = false;

  for await (const chunk of response.body) {
    sseBuffer += decoder.decode(chunk, { stream: true });
    const lines = sseBuffer.split(/\r?\n/);
    sseBuffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed.startsWith("data:")) {
        continue;
      }

      const data = trimmed.slice(5).trim();

      if (!data || data === "[DONE]") {
        continue;
      }

      const parsed = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: string } }>;
      };
      const delta = parsed.choices?.[0]?.delta?.content ?? "";

      if (!delta) {
        continue;
      }

      artifactXml += delta;
      if (!hasReceivedFirstChunk) {
        hasReceivedFirstChunk = true;
        await publishStageLog(job, {
          stage: "openrouter.first_chunk",
          message: "Received first XML chunk from OpenRouter.",
          metadata: {
            chunkIndex: rawChunkIndex,
            chunkLength: delta.length,
          },
        });
      }
      await publishSafely({
        type: "xml_chunk",
        jobId: job.jobId,
        codeGenerationId: job.codeGenerationId,
        planId: job.planId,
        workerId: job.workerId,
        chunkIndex: rawChunkIndex,
        delta,
        createdAt: new Date().toISOString(),
      });
      rawChunkIndex += 1;
      await parser.push(delta);
    }
  }

  await publishStageLog(job, {
    stage: "openrouter.stream.completed",
    message: "OpenRouter XML stream completed.",
    metadata: {
      chunks: rawChunkIndex,
      characters: artifactXml.length,
    },
  });

  return artifactXml;
}

async function processJob(job: CodeGenerationWorkerJob) {
  logPlanProcess("info", "codegen.worker.job.start", {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    workerId: job.workerId,
  });
  await markRunning(job);
  await publishStageLog(job, {
    stage: "worker.claimed",
    message: "Code generation worker claimed the job.",
  });
  await publishSafely({
    type: "claimed",
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    message: "Worker started generating code.",
    createdAt: new Date().toISOString(),
  });

  const artifactXml = await streamCodeGeneration(job);
  await publishStageLog(job, {
    stage: "xml.parse.start",
    message: "Parsing completed XML artifact for persistence.",
    metadata: {
      characters: artifactXml.length,
    },
  });
  const { files, actions } = parseCompletedActions(artifactXml);

  if (files.length === 0) {
    await publishStageLog(job, {
      stage: "xml.parse.empty_files",
      level: "error",
      message: "Completed XML did not contain any file actions.",
      metadata: {
        actions: actions.length,
      },
    });
    throw new Error("Code generation finished without any file actions.");
  }

  await markCompleted(job, artifactXml, files, actions);
  await publishStageLog(job, {
    stage: "db.persist.completed",
    message: "Persisted generated XML and parsed files.",
    metadata: {
      files: files.length,
      actions: actions.length,
    },
  });
  await publishSafely({
    type: "completed",
    jobId: job.jobId,
    codeGenerationId: job.codeGenerationId,
    planId: job.planId,
    workerId: job.workerId,
    filesCount: files.length,
    actionsCount: actions.length,
    createdAt: new Date().toISOString(),
  });
}

async function startWorker() {
  logPlanProcess("info", "codegen.worker.start", {
    queue: CODEGEN_WORKER_QUEUE,
  });

  for (;;) {
    let job: CodeGenerationWorkerJob | null = null;

    try {
      job = await workerClient.blockingPopJson<CodeGenerationWorkerJob>(
        CODEGEN_WORKER_QUEUE,
        0,
      );
    } catch (error) {
      logPlanProcess("error", "codegen.worker.redis.queue_unavailable", {
        queue: CODEGEN_WORKER_QUEUE,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : "Unknown Redis error",
      });
      workerClient.disconnect();
      workerClient = redisJsonClient(redisUrl);
      await sleep(redisRetryMs);
      continue;
    }

    if (!job) {
      continue;
    }

    try {
      await processJob(job);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Code generation failed.";

      logPlanProcess("error", "codegen.worker.job.failed", {
        jobId: job.jobId,
        planId: job.planId,
        codeGenerationId: job.codeGenerationId,
        workerId: job.workerId,
        error: message,
      });

      try {
        await markFailed(job, message);
      } catch (markFailedError) {
        logPlanProcess("error", "codegen.worker.db.mark_failed.failed", {
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          error:
            markFailedError instanceof Error
              ? markFailedError.message
              : "Unknown database error",
        });
      }

      await publishSafely({
        type: "error",
        jobId: job.jobId,
        codeGenerationId: job.codeGenerationId,
        planId: job.planId,
        workerId: job.workerId,
        message,
        createdAt: new Date().toISOString(),
      });
    }
  }
}

void startWorker();
