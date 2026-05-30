"use client";

import { useState, useTransition } from "react";

import {
  decrementPersistedCounter,
  incrementPersistedCounter,
  resetPersistedCounter,
} from "./counter-actions";

export function CounterTest({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  const [isPending, startTransition] = useTransition();

  function runAction(action: () => Promise<number>) {
    startTransition(async () => {
      setCount(await action());
    });
  }

  return (
    <section className="z-50 flex w-full max-w-sm flex-col items-center gap-4 rounded-lg border bg-card px-5 py-4 text-center text-card-foreground shadow-lg">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Drizzle + Postgres test
        </p>
        <p className="mt-2 text-5xl font-semibold tabular-nums">{count}</p>
      </div>

      <div className="grid w-full grid-cols-3 gap-2">
        <button
          className="rounded-md border px-3 py-2 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isPending}
          onClick={() => runAction(decrementPersistedCounter)}
          type="button"
        >
          -1
        </button>
        <button
          className="rounded-md border px-3 py-2 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isPending}
          onClick={() => runAction(resetPersistedCounter)}
          type="button"
        >
          Reset
        </button>
        <button
          className="rounded-md border px-3 py-2 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isPending}
          onClick={() => runAction(incrementPersistedCounter)}
          type="button"
        >
          +1
        </button>
      </div>
    </section>
  );
}
