import { describe, expect, test } from 'bun:test';
import {
  previewPatchFromProjectEvent,
  previewPatchFromSummary,
  PREVIEW_FAILED_FALLBACK_MESSAGE,
} from 'web/features/playground/utils/project-preview-state.ts';

import type { PreviewSessionSummary, ProjectStreamEvent } from '@repo/shared-types';

const PROJECT_ID = 'project-1';
const CREATED_AT = '2026-11-28T10:00:00.000Z';
const PREVIEW_URL = 'https://3000-sandbox-1.e2b.app';

function buildSummary(overrides: Partial<PreviewSessionSummary> = {}): PreviewSessionSummary {
  return {
    id: 'preview-1',
    projectId: PROJECT_ID,
    revisionId: 'revision-1',
    status: 'ready',
    previewUrl: PREVIEW_URL,
    lastHeartbeatAt: null,
    readyAt: CREATED_AT,
    pausedAt: null,
    errorMessage: null,
    ...overrides,
  };
}

describe('project stream preview events update the preview pane', () => {
  test('preview_ready shows the new preview url as ready', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_ready',
      projectId: PROJECT_ID,
      revisionId: 'revision-2',
      sandboxId: 'sandbox-2',
      previewUrl: 'https://3000-sandbox-2.e2b.app',
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)).toEqual({
      status: 'ready',
      previewUrl: 'https://3000-sandbox-2.e2b.app',
      errorMessage: null,
    });
  });

  test('preview_status installing shows progress and keeps the current url', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_status',
      projectId: PROJECT_ID,
      revisionId: 'revision-1',
      status: 'installing',
      message: 'Installing dependencies',
      createdAt: CREATED_AT,
    };

    const patch = previewPatchFromProjectEvent(event);

    expect(patch).toEqual({ status: 'installing', errorMessage: null });
    expect(patch && 'previewUrl' in patch).toBe(false);
  });

  test('preview_status applying is shown as syncing files', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_status',
      projectId: PROJECT_ID,
      revisionId: 'revision-1',
      status: 'applying',
      message: 'Applying revision',
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)?.status).toBe('syncing');
  });

  test('preview_status paused is shown as stopped', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_status',
      projectId: PROJECT_ID,
      revisionId: null,
      status: 'paused',
      message: 'Paused while idle',
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)?.status).toBe('stopped');
  });

  test('preview_status failed carries the message as the preview error', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_status',
      projectId: PROJECT_ID,
      revisionId: null,
      status: 'failed',
      message: 'Sandbox crashed',
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)).toEqual({
      status: 'failed',
      errorMessage: 'Sandbox crashed',
    });
  });

  test('preview_failed marks the preview failed with its message', () => {
    const event: ProjectStreamEvent = {
      type: 'preview_failed',
      projectId: PROJECT_ID,
      revisionId: 'revision-1',
      message: 'npm install failed',
      willRepair: false,
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)).toEqual({
      status: 'failed',
      errorMessage: 'npm install failed',
    });
  });

  test('turn events do not touch the preview pane', () => {
    const event: ProjectStreamEvent = {
      type: 'turn_started',
      projectId: PROJECT_ID,
      turnId: 'turn-1',
      kind: 'edit',
      createdAt: CREATED_AT,
    };

    expect(previewPatchFromProjectEvent(event)).toBeNull();
  });
});

describe('ensure and heartbeat preview summaries seed the preview pane', () => {
  test('a ready summary from the ensure call shows the preview url', () => {
    expect(previewPatchFromSummary(buildSummary())).toEqual({
      status: 'ready',
      previewUrl: PREVIEW_URL,
      errorMessage: null,
    });
  });

  test('a creating summary without a url only updates the status', () => {
    const patch = previewPatchFromSummary(buildSummary({ status: 'creating', previewUrl: null }));

    expect(patch).toEqual({ status: 'creating', errorMessage: null });
  });

  test('a failed summary without an error message still shows a failure reason', () => {
    const patch = previewPatchFromSummary(
      buildSummary({ status: 'failed', previewUrl: null, errorMessage: null })
    );

    expect(patch).toEqual({ status: 'failed', errorMessage: PREVIEW_FAILED_FALLBACK_MESSAGE });
  });

  test('no preview session yet leaves the pane unchanged', () => {
    expect(previewPatchFromSummary(null)).toBeNull();
  });
});
