import { describe, expect, test } from 'bun:test';

import * as pipelineRuntime from '@repo/pipeline-runtime/src/index.ts';

describe('@repo/pipeline-runtime exports', () => {
  test('the legacy BLPOP QueueRouter is no longer exported (jobs go through Redis Streams)', () => {
    expect('QueueRouter' in pipelineRuntime).toBe(false);
  });

  test('the orchestrator WebSocket helpers and the stream queue are still exported', () => {
    expect(typeof pipelineRuntime.EventSubscriber).toBe('function');
    expect(typeof pipelineRuntime.SocketRegistry).toBe('function');
    expect(typeof pipelineRuntime.RedisStreamJobQueue).toBe('function');
    expect(typeof pipelineRuntime.RedisStreamJobConsumer).toBe('function');
  });
});
