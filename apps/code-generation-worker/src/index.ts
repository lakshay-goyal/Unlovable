/**
 * Code generation service entrypoint.
 *
 * Boots the sandbox control plane, then each role this replica runs
 * (`CODEGENERATION_ROLES`): codegen jobs, preview jobs and the preview keep-alive loop.
 */

/**
 * Code generation service entrypoint.
 *
 * Boots the sandbox control plane, then each role this replica runs
 * (`CODEGENERATION_ROLES`): codegen jobs, preview jobs and the preview keep-alive loop.
 */
/**
 * Code generation service entrypoint.
 *
 * Boots the sandbox control plane, then each role this replica runs
 * (`CODEGENERATION_ROLES`): codegen jobs, preview jobs and the preview keep-alive loop.
 */
/**
 * Code generation service entrypoint.
 *
 * Boots the sandbox control plane, then each role this replica runs
 * (`CODEGENERATION_ROLES`): codegen jobs, preview jobs and the preview keep-alive loop.
 */
import { stopAllLoops } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import { assertRequiredSecretsArePresent } from '@repo/utils/env/secrets/required-secrets';

import {
  startCodegenJobConsumer,
  stopCodegenJobConsumer,
} from './features/code-generation/create/codegen-job-consumer';
import { startSandboxControlServer } from './features/code-generation/sandbox/sandbox-control-server';
import {
  startPreviewJobConsumer,
  stopPreviewJobConsumer,
} from './features/preview/jobs/preview-job-consumer';
import {
  startPreviewKeepAliveLoop,
  stopPreviewKeepAliveLoop,
} from './features/preview-presence/preview-keepalive-loop';

assertRequiredSecretsArePresent('codegeneration');
startSandboxControlServer();

if (serviceConfiguration.roles.includes('codegen')) void startCodegenJobConsumer();
if (serviceConfiguration.roles.includes('preview')) void startPreviewJobConsumer();
if (serviceConfiguration.roles.includes('presence')) void startPreviewKeepAliveLoop();

async function shutDown(signal: string) {
  logGenerationPipelineEvent('info', 'codegen.service.shutdown', { signal });
  try {
    // One failing stop must not keep the other loops from draining.
    await stopAllLoops(
      [
        { name: 'codegen', stop: stopCodegenJobConsumer },
        { name: 'preview', stop: stopPreviewJobConsumer },
        { name: 'presence', stop: stopPreviewKeepAliveLoop },
      ],
      (loop, error) =>
        logGenerationPipelineEvent('error', 'codegen.service.shutdown.failed', {
          signal,
          loop,
          error: error instanceof Error ? error.message : String(error),
        })
    );
  } finally {
    process.exit(0);
  }
}

process.once('SIGTERM', () => void shutDown('SIGTERM'));
process.once('SIGINT', () => void shutDown('SIGINT'));
