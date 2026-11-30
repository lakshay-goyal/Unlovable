/**
 * OpenRouter client: auth headers + the streaming code-generation request.
 *
 * `streamCodeGeneration` consumes the SSE response delta-by-delta. Each chunk is
 * (a) appended to the full artifact XML, (b) republished as an `xml_chunk` event,
 * (c) fed to `ArtifactMetadataParser` so the title is emitted early, and (d)
 * synced incrementally into the preview sandbox so files appear while streaming.
 * `getOpenRouterHeaders` is reused by the sandbox repair re-prompt.
 */

/**
 * OpenRouter client: auth headers + the streaming code-generation request.
 *
 * `streamCodeGeneration` consumes the SSE response delta-by-delta. Each chunk is
 * (a) appended to the full artifact XML, (b) republished as an `xml_chunk` event,
 * (c) fed to `ArtifactMetadataParser` so the title is emitted early, and (d)
 * synced incrementally into the preview sandbox so files appear while streaming.
 * `getOpenRouterHeaders` is reused by the sandbox repair re-prompt.
 */
/**
 * OpenRouter client: auth headers + the streaming code-generation request.
 *
 * `streamCodeGeneration` consumes the SSE response delta-by-delta. Each chunk is
 * (a) appended to the full artifact XML, (b) republished as an `xml_chunk` event,
 * (c) fed to `ArtifactMetadataParser` so the title is emitted early, and (d)
 * synced incrementally into the preview sandbox so files appear while streaming.
 * `getOpenRouterHeaders` is reused by the sandbox repair re-prompt.
 */
/**
 * OpenRouter client: auth headers + the streaming code-generation request.
 *
 * `streamCodeGeneration` consumes the SSE response delta-by-delta. Each chunk is
 * (a) appended to the full artifact XML, (b) republished as an `xml_chunk` event,
 * (c) fed to `ArtifactMetadataParser` so the title is emitted early, and (d)
 * synced incrementally into the preview sandbox so files appear while streaming.
 * `getOpenRouterHeaders` is reused by the sandbox repair re-prompt.
 */
import {
  codegenModel,
  codegenTemperature,
  readOpenRouterApiKey,
  openRouterSiteName,
  openRouterSiteUrl,
  openRouterUrl,
} from '@repo/utils/config/code-generation';

import { parseOpenRouterStreamLine } from '../../llm/openrouter/openrouter-chunk-parser';
import { ArtifactMetadataParser } from '../artifacts/artifact-parser';
import { createMessages } from '../prompts/prompts';

import { publishSafely, publishStageLog } from './events';

import type { SandboxPreviewRunner } from '../sandbox/sandbox-preview-runner';
import type { CodeGenerationWorkerJob } from '@repo/service-integrations/plans';

export function getOpenRouterHeaders() {
  const apiKey = readOpenRouterApiKey();

  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is required for code generation.');
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': openRouterSiteUrl,
    'X-Title': openRouterSiteName,
  };
}

export async function streamCodeGeneration(
  job: CodeGenerationWorkerJob,
  sandboxPreview: SandboxPreviewRunner | null
) {
  await publishStageLog(job, {
    stage: 'openrouter.request.start',
    message: 'Sending approved plan to OpenRouter.',
    metadata: {
      model: codegenModel,
    },
  });
  const response = await fetch(openRouterUrl, {
    method: 'POST',
    headers: getOpenRouterHeaders(),
    body: JSON.stringify({
      model: codegenModel,
      messages: createMessages(job),
      temperature: codegenTemperature,
      stream: true,
      // The default codegen model (moonshotai/kimi-k2.5) is a reasoning model.
      // With reasoning on it streams a long `delta.reasoning` phase while
      // `delta.content` stays empty; on a large codegen prompt it can spend the
      // entire generation budget reasoning and emit ZERO content — the stream
      // completes with 0 chunks and the artifact has no file actions. This
      // pipeline only consumes `delta.content` (the Bolt XML), so disable
      // reasoning to make the model emit the artifact directly.
      reasoning: { enabled: false },
    }),
  });

  if (!response.ok || !response.body) {
    const body = await response.text().catch(() => '');
    await publishStageLog(job, {
      stage: 'openrouter.request.failed',
      level: 'error',
      message: 'OpenRouter request failed before streaming.',
      metadata: {
        status: response.status,
      },
    });
    throw new Error(
      `OpenRouter code generation failed with ${response.status}: ${body.slice(0, 500)}`
    );
  }

  const decoder = new TextDecoder();
  const parser = new ArtifactMetadataParser(job, publishSafely);
  let sseBuffer = '';
  let artifactXml = '';
  let rawChunkIndex = 0;
  let hasReceivedFirstChunk = false;

  for await (const chunk of response.body as ReadableStream<Uint8Array>) {
    sseBuffer += decoder.decode(chunk, { stream: true });
    const lines = sseBuffer.split(/\r?\n/);
    sseBuffer = lines.pop() ?? '';

    for (const line of lines) {
      const parsed = parseOpenRouterStreamLine(line);

      if (parsed.kind === 'ignore' || parsed.kind === 'done') {
        continue;
      }

      if (parsed.kind === 'malformed') {
        await publishStageLog(job, {
          stage: 'openrouter.stream.malformed_chunk',
          level: 'warn',
          message: 'Skipped a malformed OpenRouter stream chunk.',
          metadata: { chunkIndex: rawChunkIndex },
        });
        continue;
      }

      if (parsed.kind === 'provider_error') {
        throw new Error(`OpenRouter code generation stream error: ${parsed.message}`);
      }

      const delta = parsed.textDelta;

      if (!delta) {
        continue;
      }

      artifactXml += delta;
      if (!hasReceivedFirstChunk) {
        hasReceivedFirstChunk = true;
        await publishStageLog(job, {
          stage: 'openrouter.first_chunk',
          message: 'Received first XML chunk from OpenRouter.',
          metadata: {
            chunkIndex: rawChunkIndex,
            chunkLength: delta.length,
          },
        });
      }
      await publishSafely({
        type: 'xml_chunk',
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
      await sandboxPreview?.syncXml(artifactXml);
    }
  }

  await publishStageLog(job, {
    stage: 'openrouter.stream.completed',
    message: 'OpenRouter XML stream completed.',
    metadata: {
      chunks: rawChunkIndex,
      characters: artifactXml.length,
    },
  });

  return artifactXml;
}
