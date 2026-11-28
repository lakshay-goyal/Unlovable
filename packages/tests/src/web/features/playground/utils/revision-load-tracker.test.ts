import { describe, expect, test } from 'bun:test';

import { createRevisionLoadTracker } from 'web/features/playground/utils/revision-load-tracker.ts';

describe('revision loads only ever show the newest revision', () => {
  test('a replayed burst r1..r5 whose r3 response lands last still shows r5', () => {
    const tracker = createRevisionLoadTracker();
    const requested = [1, 2, 3, 4, 5].filter((number) => tracker.request(number));

    expect(requested).toEqual([1, 2, 3, 4, 5]);
    // r5 resolves first, r3 resolves after it.
    expect(tracker.shouldApply(5)).toBe(true);
    tracker.markApplied(5);
    expect(tracker.shouldApply(3)).toBe(false);
    expect(tracker.appliedRevisionNumber()).toBe(5);
  });

  test('an older revision_committed after a newer one is not fetched', () => {
    const tracker = createRevisionLoadTracker();

    expect(tracker.request(4)).toBe(true);
    expect(tracker.request(2)).toBe(false);
    expect(tracker.request(4)).toBe(false);
  });

  test('an older response that lands before the newer request resolves is dropped', () => {
    const tracker = createRevisionLoadTracker();

    tracker.request(1);
    tracker.request(2);

    expect(tracker.shouldApply(1)).toBe(false);
    expect(tracker.shouldApply(2)).toBe(true);
  });

  test('after cleanup an in-flight response is not applied to the view', () => {
    const tracker = createRevisionLoadTracker();

    tracker.request(7);
    tracker.cancel();

    expect(tracker.shouldApply(7)).toBe(false);
    expect(tracker.request(8)).toBe(false);
  });

  test('nothing applied yet reports no applied revision', () => {
    expect(createRevisionLoadTracker().appliedRevisionNumber()).toBeNull();
  });
});
