import { describe, expect, test } from 'bun:test';
import { scheduleRecurringMaintenanceTask } from 'code-generation-events-gateway/src/maintenance/schedule-maintenance-task.ts';

/** A manual timer: `tick()` fires the registered interval callback once; no wall-clock waits. */
function createManualScheduler() {
  const timers = new Map<number, () => void>();
  let nextHandle = 1;
  const scheduler = {
    setInterval(callback: () => void, _milliseconds: number) {
      const handle = nextHandle++;
      timers.set(handle, callback);
      return handle as unknown as ReturnType<typeof setInterval>;
    },
    clearInterval(handle: ReturnType<typeof setInterval>) {
      timers.delete(handle as unknown as number);
    },
  };
  return {
    scheduler,
    activeTimers: () => timers.size,
    tick() {
      for (const callback of [...timers.values()]) callback();
    },
  };
}

/** Lets queued promise callbacks run. */
const flushPromises = async () => {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('scheduleRecurringMaintenanceTask', () => {
  // TP11 (R12, E10, E11)
  test('TP11 a failing pass is reported to onError and the next tick runs again', async () => {
    const manual = createManualScheduler();
    const errors: unknown[] = [];
    let passes = 0;
    const loop = scheduleRecurringMaintenanceTask({
      intervalMs: 60_000,
      scheduler: manual.scheduler,
      async runOnce() {
        passes += 1;
        if (passes === 1) throw new Error('database down');
      },
      onError: (error) => errors.push(error),
    });

    manual.tick();
    await flushPromises();
    manual.tick();
    await flushPromises();

    expect(passes).toBe(2);
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('database down');
    await loop.stop();
  });

  // TP11 (R12, E12)
  test('TP11 a tick while the previous pass is still running is skipped', async () => {
    const manual = createManualScheduler();
    const slowPass = deferred();
    let started = 0;
    const loop = scheduleRecurringMaintenanceTask({
      intervalMs: 60_000,
      scheduler: manual.scheduler,
      async runOnce() {
        started += 1;
        if (started === 1) await slowPass.promise;
      },
      onError: () => undefined,
    });

    manual.tick();
    await flushPromises();
    manual.tick();
    await flushPromises();
    expect(started).toBe(1);

    slowPass.resolve();
    await flushPromises();
    manual.tick();
    await flushPromises();
    expect(started).toBe(2);
    await loop.stop();
  });

  test('TP11 stop() waits for the running pass and no tick runs afterwards', async () => {
    const manual = createManualScheduler();
    const slowPass = deferred();
    let started = 0;
    let finished = 0;
    const loop = scheduleRecurringMaintenanceTask({
      intervalMs: 60_000,
      scheduler: manual.scheduler,
      async runOnce() {
        started += 1;
        await slowPass.promise;
        finished += 1;
      },
      onError: () => undefined,
    });

    manual.tick();
    await flushPromises();
    let stopped = false;
    const stopping = loop.stop().then(() => {
      stopped = true;
    });
    await flushPromises();
    expect(stopped).toBe(false);

    slowPass.resolve();
    await stopping;
    expect(finished).toBe(1);
    expect(manual.activeTimers()).toBe(0);
    manual.tick();
    await flushPromises();
    expect(started).toBe(1);
  });

  test('TP11 a synchronous throw from runOnce is also reported and does not escape the timer', async () => {
    const manual = createManualScheduler();
    const errors: unknown[] = [];
    const loop = scheduleRecurringMaintenanceTask({
      intervalMs: 60_000,
      scheduler: manual.scheduler,
      runOnce: () => {
        throw new Error('sync boom');
      },
      onError: (error) => errors.push(error),
    });

    expect(() => manual.tick()).not.toThrow();
    await flushPromises();
    manual.tick();
    await flushPromises();

    expect(errors).toHaveLength(2);
    await loop.stop();
  });
});
