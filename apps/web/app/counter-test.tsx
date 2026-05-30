"use client";

import { useCounterStore } from "@repo/state-management";

export function CounterTest() {
  const count = useCounterStore((state) => state.count);
  const decrement = useCounterStore((state) => state.decrement);
  const increment = useCounterStore((state) => state.increment);
  const reset = useCounterStore((state) => state.reset);

  return (
    <section className="z-50 flex w-full max-w-sm flex-col items-center gap-4 rounded-lg border border-neutral-700/70 bg-black/30 px-5 py-4 text-center shadow-lg backdrop-blur">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-neutral-400">
          Zustand test
        </p>
        <p className="mt-2 text-5xl font-semibold tabular-nums">{count}</p>
      </div>

      <div className="grid w-full grid-cols-3 gap-2">
        <button
          className="rounded-md border border-neutral-700 px-3 py-2 text-sm font-medium transition hover:border-neutral-500 hover:bg-neutral-800"
          onClick={decrement}
          type="button"
        >
          -1
        </button>
        <button
          className="rounded-md border border-neutral-700 px-3 py-2 text-sm font-medium transition hover:border-neutral-500 hover:bg-neutral-800"
          onClick={reset}
          type="button"
        >
          Reset
        </button>
        <button
          className="rounded-md border border-neutral-700 px-3 py-2 text-sm font-medium transition hover:border-neutral-500 hover:bg-neutral-800"
          onClick={increment}
          type="button"
        >
          +1
        </button>
      </div>
    </section>
  );
}
