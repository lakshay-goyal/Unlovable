import { codeGenerationResponseService } from 'backend/src/modules/plans/services/code-generation-response.service.ts';
import { describe, expect, test } from 'bun:test';

import { env } from '@repo/utils/config/backend';

describe('codeGenerationResponseService.enrichForResponse', () => {
  // TP19 (R16)
  test('TP19 the sandbox control block carries the preview heartbeat interval from env', () => {
    // Arrange
    const codeGeneration = {
      id: 'cg-1',
      jobId: 'job-1',
      planId: 'plan-1',
      projectId: 'project-1',
      turnId: 'turn-1',
    };
    const plan = { id: 'plan-1', techStack: 'reactjs', userId: 'user-owner' };

    // Act
    const enriched = codeGenerationResponseService.enrichForResponse(codeGeneration, plan);

    // Assert
    expect(enriched.sandboxControl?.heartbeatIntervalMs).toBe(env.previewHeartbeatIntervalMs);
    expect(enriched.codeGeneration).toMatchObject({ projectId: 'project-1', turnId: 'turn-1' });
  });
});
