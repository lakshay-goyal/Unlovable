import { Button } from "@repo/ui-web/components/button";

export default function Page() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background p-8 text-center text-foreground">
      <p className="rounded-md border bg-muted px-3 py-1 font-mono text-sm text-muted-foreground">
        apps/docs
      </p>
      <h1 className="text-4xl font-semibold tracking-tight">
        Shared shadcn package
      </h1>
      <p className="max-w-xl text-muted-foreground">
        Docs also resolves Button from @repo/ui-web, so both apps exercise the
        shared package.
      </p>
      <Button variant="outline">Docs button</Button>
    </main>
  );
}
