import { describe, expect, test } from 'bun:test';

import {
  startPreviewKeepAliveLoop,
  stopPreviewKeepAliveLoop,
} from 'codegeneration/src/features/preview-presence/preview-keepalive-loop.ts';
import {
  startPreviewJobConsumer,
  stopPreviewJobConsumer,
} from 'codegeneration/src/features/preview/preview-job-consumer.ts';
import { stopCodegenJobConsumer } from 'codegeneration/src/features/codegen/codegen-job-consumer.ts';

// Specs 06, 08 and 09 replace these stubs; until then the service must boot without them.
describe('entry point stubs while only spec 00 is merged', () => {
  // TP28 (R10)
  test('TP28 the preview consumer stub starts and stops without throwing', async () => {
    await expect(startPreviewJobConsumer()).resolves.toBeUndefined();
    await expect(stopPreviewJobConsumer()).resolves.toBeUndefined();
  });

  test('TP28 the preview keep-alive stub starts and stops without throwing', async () => {
    await expect(startPreviewKeepAliveLoop()).resolves.toBeUndefined();
    await expect(stopPreviewKeepAliveLoop()).resolves.toBeUndefined();
  });

  test('TP28 stopping the codegen consumer stub resolves', async () => {
    await expect(stopCodegenJobConsumer()).resolves.toBeUndefined();
  });
});
