import { describe, expect, test } from 'bun:test';

import {
  buildCodegenEventStreamKey,
  buildDeadLetterStreamKey,
  buildJobDeduplicationKey,
  buildPreviewEnsureJobId,
  buildPreviewLockKey,
  buildProjectEventStreamKey,
  buildRateLimitKey,
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_JOBS_STREAM,
  CODEGEN_WORKERS_GROUP,
  EVENT_STREAM_MAX_LENGTH,
  PLAN_JOBS_STREAM,
  PLAN_WORKERS_GROUP,
  PREVIEW_JOBS_STREAM,
  PREVIEW_WORKERS_GROUP,
  PROJECT_EVENTS_CHANNEL,
} from '@repo/service-integrations/src/constants/queues.ts';
import {
  EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS,
  JOB_DEDUPLICATE_SECONDS,
  JOB_DEFAULT_MAX_ATTEMPTS,
  JOB_RETRY_DELAYS_MS,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  PREVIEW_HEARTBEAT_INTERVAL_MS,
  PREVIEW_PAUSED_KILL_AFTER_MS,
  PREVIEW_PRESENCE_WINDOW_MS,
  PREVIEW_SANDBOX_IDLE_TIMEOUT_MS,
} from '@repo/service-integrations/src/constants/timeouts.ts';

describe('stream, group and channel names', () => {
  // TP08 (R5)
  test('TP08 stream and group names match the contract and legacy names stay', () => {
    expect(PLAN_JOBS_STREAM).toBe('stream:jobs:plan');
    expect(CODEGEN_JOBS_STREAM).toBe('stream:jobs:codegen');
    expect(PREVIEW_JOBS_STREAM).toBe('stream:jobs:preview');
    expect(PLAN_WORKERS_GROUP).toBe('plan-workers');
    expect(CODEGEN_WORKERS_GROUP).toBe('codegen-workers');
    expect(PREVIEW_WORKERS_GROUP).toBe('preview-workers');
    expect(PROJECT_EVENTS_CHANNEL).toBe('project:events');
    expect(EVENT_STREAM_MAX_LENGTH).toBe(5_000);
    expect(CODEGEN_EVENTS_CHANNEL).toBe('codegen:events');
  });

  test('TP08 key builders produce the documented keys for sample ids', () => {
    expect(buildDeadLetterStreamKey('stream:jobs:codegen')).toBe('stream:jobs:codegen:dead');
    expect(buildProjectEventStreamKey('p-1')).toBe('stream:events:project:p-1');
    expect(buildCodegenEventStreamKey('cg-1')).toBe('stream:events:codegen:cg-1');
    expect(buildJobDeduplicationKey('stream:jobs:plan', 'job-1')).toBe(
      'dedupe:stream:jobs:plan:job-1'
    );
    expect(buildPreviewLockKey('p-1')).toBe('lock:preview:p-1');
    expect(buildRateLimitKey('turns.create', 'user-1', 1_700_000_000)).toBe(
      'ratelimit:turns.create:user-1:1700000000'
    );
  });

  test('TP08 preview ensure job id uses "warm" when there is no revision yet', () => {
    expect(buildPreviewEnsureJobId('p-1', 'rev-9')).toBe('preview-ensure:p-1:rev-9');
    expect(buildPreviewEnsureJobId('p-1', null)).toBe('preview-ensure:p-1:warm');
  });

  test('TP08 timeout defaults match the contract', () => {
    expect(PREVIEW_HEARTBEAT_INTERVAL_MS).toBe(30_000);
    expect(PREVIEW_PRESENCE_WINDOW_MS).toBe(90_000);
    expect(PREVIEW_SANDBOX_IDLE_TIMEOUT_MS).toBe(300_000);
    expect(PREVIEW_PAUSED_KILL_AFTER_MS).toBe(86_400_000);
    expect(PREVIEW_ENSURE_DEDUPLICATE_SECONDS).toBe(60);
    expect(JOB_DEFAULT_MAX_ATTEMPTS).toBe(3);
    expect([...JOB_RETRY_DELAYS_MS]).toEqual([2_000, 10_000, 30_000]);
    expect(JOB_DEDUPLICATE_SECONDS).toBe(86_400);
    expect(EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS).toBe(86_400);
  });
});
