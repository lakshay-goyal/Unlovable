import { describe, expect, test } from 'bun:test';

// The production module wires @repo/database at import time; a placeholder URL lets it load.
// No query is ever sent: the loop only talks to the fake sweeper below.
process.env.DATABASE_URL ??= 'postgresql://unit-test:unused@127.0.0.1:1/unused';
const { PreviewKeepAliveLoop } =
  await import('code-generation-worker/src/features/preview-presence/preview-keepalive-loop.ts');

type SweepResult = {
  sessionsChecked: number;
  extended: number;
  paused: number;
  stopped: number;
  failed: number;
};

const emptySweep: SweepResult = {
  sessionsChecked: 0,
  extended: 0,
  paused: 0,
  stopped: 0,
  failed: 0,
};

/** A sweep the test finishes by hand, so it can be "still running" when the next tick fires. */
class ControllableSweeper {
  sweepsStarted = 0;
  private pending: Array<{
    resolve: (result: SweepResult) => void;
    reject: (error: Error) => void;
  }> = [];

  runOneKeepAliveSweep(): Promise<SweepResult> {
    this.sweepsStarted += 1;
    return new Promise((resolve, reject) => this.pending.push({ resolve, reject }));
  }

  finishCurrentSweep(): void {
    this.pending.shift()?.resolve(emptySweep);
  }

  failCurrentSweep(): void {
    this.pending.shift()?.reject(new Error('Postgres went away'));
  }
}

/** A timer the test fires by hand. */
class ManualTimer {
  task: (() => void) | null = null;
  registeredIntervalMs: number | null = null;
  readonly clearedHandles: unknown[] = [];
  private readonly handle = { name: 'manual-interval' };

  setIntervalFunction = (task: () => void, ms: number): unknown => {
    this.task = task;
    this.registeredIntervalMs = ms;
    return this.handle;
  };

  clearIntervalFunction = (handle: unknown): void => {
    this.clearedHandles.push(handle);
  };

  tick(): void {
    this.task?.();
  }

  get wasCleared(): boolean {
    return this.clearedHandles.includes(this.handle);
  }
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
}

function buildLoop() {
  const sweeper = new ControllableSweeper();
  const timer = new ManualTimer();
  const loop = new PreviewKeepAliveLoop({
    sweeper,
    intervalMs: 30_000,
    setIntervalFunction: timer.setIntervalFunction,
    clearIntervalFunction: timer.clearIntervalFunction,
  });
  return { sweeper, timer, loop };
}

describe('PreviewKeepAliveLoop', () => {
  // TP13 (R1, E9)
  test('TP13 a tick that fires while the previous sweep still runs starts no second sweep', async () => {
    const { sweeper, timer, loop } = buildLoop();
    loop.start();
    expect(timer.registeredIntervalMs).toBe(30_000);

    timer.tick();
    timer.tick();
    await settle();
    expect(sweeper.sweepsStarted).toBe(1);

    sweeper.finishCurrentSweep();
    await settle();
    timer.tick();
    await settle();
    expect(sweeper.sweepsStarted).toBe(2);

    sweeper.finishCurrentSweep();
    await loop.stop();
  });

  // TP14 (R1)
  test('TP14 stop clears the timer and resolves only after the running sweep finishes', async () => {
    const { sweeper, timer, loop } = buildLoop();
    loop.start();
    timer.tick();
    await settle();

    let stopped = false;
    const stopping = loop.stop().then(() => {
      stopped = true;
    });
    await settle();

    expect(timer.wasCleared).toBe(true);
    expect(stopped).toBe(false);

    sweeper.finishCurrentSweep();
    await stopping;
    expect(stopped).toBe(true);
  });

  test('TP14 a sweep that fails does not crash the loop; the next tick sweeps again', async () => {
    const { sweeper, timer, loop } = buildLoop();
    loop.start();

    timer.tick();
    await settle();
    sweeper.failCurrentSweep();
    await settle();

    timer.tick();
    await settle();
    expect(sweeper.sweepsStarted).toBe(2);

    sweeper.finishCurrentSweep();
    await loop.stop();
  });
});
