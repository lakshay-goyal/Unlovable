/**
 * Code generation service entrypoint.
 *
 * Boots the sandbox control plane, then each role this replica runs
 * (`CODEGENERATION_ROLES`): codegen jobs, preview jobs and the preview keep-alive loop.
 */

import { assertRequiredSecretsArePresent } from '@repo/config/env';
import { logPlanProcess } from '@repo/config/plans';
import { stopAllLoops } from '@repo/pipeline-runtime';

import { serviceConfiguration } from './config/service-config';
import {
  startCodegenJobConsumer,
  stopCodegenJobConsumer,
} from './features/codegen/codegen-job-consumer';
import { startSandboxControlServer } from './features/codegen/sandbox-control-server';
import {
  startPreviewJobConsumer,
  stopPreviewJobConsumer,
} from './features/preview/preview-job-consumer';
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
  logPlanProcess('info', 'codegen.service.shutdown', { signal });
  try {
    // One failing stop must not keep the other loops from draining.
    await stopAllLoops(
      [
        { name: 'codegen', stop: stopCodegenJobConsumer },
        { name: 'preview', stop: stopPreviewJobConsumer },
        { name: 'presence', stop: stopPreviewKeepAliveLoop },
      ],
      (loop, error) =>
        logPlanProcess('error', 'codegen.service.shutdown.failed', {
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
