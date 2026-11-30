/**
 * Spec 08 (001-architecture-revamp) TP36: the real interval timer behind the preview job
 * keep-alive. A failing tick must not stop later ticks, a slow tick is never overlapped, and
 * `stop()` ends it. Uses real timers with short intervals.
 */
/**
 * Spec 08 (001-architecture-revamp) TP36: the real interval timer behind the preview job
 * keep-alive. A failing tick must not stop later ticks, a slow tick is never overlapped, and
 * `stop()` ends it. Uses real timers with short intervals.
 */
import { describe, expect, test } from 'bun:test';
import { createIntervalRepeatingTimer } from 'code-generation-worker/src/features/preview/locking/job-keepalive-ticker.ts';

describe('createIntervalRepeatingTimer', () => {
  test('TP36 keeps ticking after a task throws, without an unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    const timer = createIntervalRepeatingTimer();
    let tickCount = 0;
    try {
      timer.start(async () => {
        tickCount += 1;
        if (tickCount === 1) throw new Error('Redis blip while extending the lease');
      }, 5);
      await Bun.sleep(60);
    } finally {
      timer.stop();
      process.off('unhandledRejection', onUnhandled);
    }

    expect(tickCount).toBeGreaterThanOrEqual(2);
    expect(unhandled).toEqual([]);
  });

  test('TP36 never runs a slow task twice at the same time', async () => {
    const timer = createIntervalRepeatingTimer();
    let runningNow = 0;
    let mostAtOnce = 0;
    let tickCount = 0;
    try {
      timer.start(async () => {
        tickCount += 1;
        runningNow += 1;
        mostAtOnce = Math.max(mostAtOnce, runningNow);
        await Bun.sleep(30);
        runningNow -= 1;
      }, 5);
      await Bun.sleep(100);
    } finally {
      timer.stop();
    }

    expect(tickCount).toBeGreaterThanOrEqual(2);
    expect(mostAtOnce).toBe(1);
  });

  test('TP36 stop() ends the ticking', async () => {
    const timer = createIntervalRepeatingTimer();
    let tickCount = 0;
    timer.start(async () => {
      tickCount += 1;
    }, 5);
    await Bun.sleep(30);
    timer.stop();
    const ticksAtStop = tickCount;
    await Bun.sleep(30);

    expect(ticksAtStop).toBeGreaterThanOrEqual(1);
    expect(tickCount).toBe(ticksAtStop);
  });
});
