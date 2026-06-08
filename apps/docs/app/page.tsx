import { Button } from '@repo/ui-web/components/button';

export default function Page() {
  return (
    <main className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center gap-5 p-8 text-center">
      <p className="bg-muted text-muted-foreground rounded-md border px-3 py-1 font-mono text-sm">
        apps/docs
      </p>
      <h1 className="text-4xl font-semibold tracking-tight">
        Shared shadcn package
      </h1>
      <p className="text-muted-foreground max-w-xl">
        Docs also resolves Button from @repo/ui-web, so both apps exercise the
        shared package.
      </p>
      <Button variant="outline">Docs button</Button>
    </main>
  );
}
