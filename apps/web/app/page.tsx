import { Button } from "@repo/ui-web/components/button";
import { CounterTest } from "./counter-test";
import { getPersistedCounter } from "./counter-actions";

export const dynamic = "force-dynamic";

export default async function Page() {
  const count = await getPersistedCounter();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-background p-8 text-foreground">
      <section className="flex w-full max-w-xl flex-col items-center gap-5 text-center">
        <p className="rounded-md border bg-muted px-3 py-1 font-mono text-sm text-muted-foreground">
          apps/web
        </p>
        <div className="space-y-3">
          <h1 className="text-4xl font-semibold tracking-tight">
            shadcn/ui-web smoke test
          </h1>
          <p className="text-muted-foreground">
            This page imports Button from the shared @repo/ui-web package.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Button>Primary button</Button>
          <Button variant="outline">Outline button</Button>
          <Button variant="secondary">Secondary button</Button>
        </div>
      </section>

      <CounterTest initialCount={count} />
    </main>
  );
}
