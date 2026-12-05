import { describe, expect, test } from 'bun:test';
import {
  advanceCodegenStatus,
  shouldApplyGenerationXmlFiles,
  shouldConnectCodegenStream,
} from 'web/features/playground/utils/codegen-stream.ts';

describe('legacy codegen stream in project mode', () => {
  test('a reopened project generation does not open the legacy stream at all', () => {
    expect(
      shouldConnectCodegenStream({
        codeGenerationId: 'generation-1',
        status: 'completed',
        replayMode: true,
        sandboxStatus: 'creating',
        projectId: 'project-1',
      })
    ).toBe(false);
  });

  test('a live project create generation streams until it completes', () => {
    const base = {
      codeGenerationId: 'generation-1',
      replayMode: false,
      sandboxStatus: null,
      projectId: 'project-1',
    } as const;

    expect(shouldConnectCodegenStream({ ...base, status: 'running' })).toBe(true);
    expect(shouldConnectCodegenStream({ ...base, status: 'completed' })).toBe(false);
  });

  test('a reopened legacy generation streams until its sandbox is ready', () => {
    const base = {
      codeGenerationId: 'generation-1',
      status: 'completed',
      replayMode: true,
      projectId: null,
    } as const;

    expect(shouldConnectCodegenStream({ ...base, sandboxStatus: 'creating' })).toBe(true);
    expect(shouldConnectCodegenStream({ ...base, sandboxStatus: 'ready' })).toBe(false);
  });

  test('no generation id or a failed generation never connects', () => {
    expect(
      shouldConnectCodegenStream({
        codeGenerationId: null,
        status: 'running',
        replayMode: false,
        sandboxStatus: null,
        projectId: null,
      })
    ).toBe(false);
    expect(
      shouldConnectCodegenStream({
        codeGenerationId: 'generation-1',
        status: 'failed',
        replayMode: false,
        sandboxStatus: null,
        projectId: null,
      })
    ).toBe(false);
  });
});

describe('first-generation XML replay never overwrites a loaded revision', () => {
  test('replay chunks write files while no revision has been applied', () => {
    expect(shouldApplyGenerationXmlFiles({ appliedRevisionNumber: null })).toBe(true);
  });

  test('replay chunks after HEAD revision files loaded leave the file tree alone', () => {
    expect(shouldApplyGenerationXmlFiles({ appliedRevisionNumber: 3 })).toBe(false);
  });
});

describe('advanceCodegenStatus', () => {
  test('a replayed queued event does not send a running generation back to the queue', () => {
    expect(advanceCodegenStatus('running', 'queued')).toBe('running');
  });

  test('a finished generation keeps its final status when old events are replayed', () => {
    expect(advanceCodegenStatus('completed', 'queued')).toBe('completed');
    expect(advanceCodegenStatus('completed', 'running')).toBe('completed');
    expect(advanceCodegenStatus('failed', 'running')).toBe('failed');
  });

  test('statuses still move forward from queued to running', () => {
    expect(advanceCodegenStatus('queued', 'running')).toBe('running');
    expect(advanceCodegenStatus('idle', 'queued')).toBe('queued');
    expect(advanceCodegenStatus('queued', 'queued')).toBe('queued');
  });
});
