import { describe, expect, test } from 'bun:test';
import {
  parseCodeGenerationStreamMessage,
  parsePlanStreamMessage,
  parseProjectStreamMessage,
} from 'web/shared/stream/parse-stream-message.ts';

import type {
  CodeGenerationStreamEvent,
  PlanStreamEvent,
  ProjectStreamEvent,
} from '@repo/shared-types';

const CREATED_AT = '2026-11-29T10:00:00.000Z';

const planClaimed: PlanStreamEvent = {
  type: 'claimed',
  jobId: 'job-1',
  planId: 'plan-1',
  createdAt: CREATED_AT,
  workerId: 'worker-1',
  message: 'Picked up.',
};

const codegenReady: CodeGenerationStreamEvent = {
  type: 'sandbox_ready',
  jobId: 'job-1',
  codeGenerationId: 'codegen-1',
  planId: 'plan-1',
  createdAt: CREATED_AT,
  workerId: 'worker-1',
  sandboxId: 'sandbox-1',
  template: 'vite',
  previewUrl: 'https://preview.example.test',
  port: 5173,
};

const projectPreviewReady: ProjectStreamEvent = {
  type: 'preview_ready',
  projectId: 'project-1',
  createdAt: CREATED_AT,
  revisionId: 'revision-1',
  sandboxId: 'sandbox-1',
  previewUrl: 'https://preview.example.test',
};

describe('parsePlanStreamMessage', () => {
  test('returns a plan event that matches the contract', () => {
    expect(parsePlanStreamMessage(JSON.stringify(planClaimed))).toEqual(planClaimed);
  });

  test('keeps relay fields such as streamId on a valid live message', () => {
    const live = { ...planClaimed, streamId: '1-0', streamKey: 'stream:events' };

    expect(parsePlanStreamMessage(JSON.stringify(live))).toEqual(live);
  });

  test('ignores a claimed event without a workerId', () => {
    const { workerId: _workerId, ...missingWorker } = planClaimed;

    expect(parsePlanStreamMessage(JSON.stringify(missingWorker))).toBeNull();
  });

  test('ignores an event with an unknown type', () => {
    expect(parsePlanStreamMessage(JSON.stringify({ ...planClaimed, type: 'surprise' }))).toBeNull();
  });

  test.each(['not json', '', 'null', '42', '[]', '{}'])('ignores message body %p', (data) => {
    expect(parsePlanStreamMessage(data)).toBeNull();
  });

  test('ignores a non-string message body such as a binary frame', () => {
    expect(parsePlanStreamMessage(new ArrayBuffer(4))).toBeNull();
  });
});

describe('parseCodeGenerationStreamMessage', () => {
  test('returns a codegen event that matches the contract', () => {
    expect(parseCodeGenerationStreamMessage(JSON.stringify(codegenReady))).toEqual(codegenReady);
  });

  test('ignores a sandbox_ready event whose port is a string', () => {
    expect(
      parseCodeGenerationStreamMessage(JSON.stringify({ ...codegenReady, port: '5173' }))
    ).toBeNull();
  });

  test('ignores a body that is not JSON', () => {
    expect(parseCodeGenerationStreamMessage('{"type":"queued"')).toBeNull();
  });
});

describe('parseProjectStreamMessage', () => {
  test('returns a project event that matches the contract', () => {
    expect(parseProjectStreamMessage(JSON.stringify(projectPreviewReady))).toEqual(
      projectPreviewReady
    );
  });

  test('ignores a preview_ready event without a previewUrl', () => {
    const { previewUrl: _previewUrl, ...missingUrl } = projectPreviewReady;

    expect(parseProjectStreamMessage(JSON.stringify(missingUrl))).toBeNull();
  });

  test('ignores a body that is not JSON', () => {
    expect(parseProjectStreamMessage('not json')).toBeNull();
  });
});
