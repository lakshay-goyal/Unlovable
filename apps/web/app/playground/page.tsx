import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { CodePlayground } from '@/features/playground/components/code-playground';
import { fetchCodeGenerationById } from '@/features/playground/utils/fetch-code-generation';
import { readStarterFilesForTechStack } from '@/features/playground/utils/starter-files';
import { BuilderBackdrop } from '@/shared/components/layout/app-topbar';

export const dynamic = 'force-dynamic';

interface PlaygroundPageProps {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
    replay?: string;
    stack?: string;
  }>;
}

const PlaygroundPage = async ({ searchParams }: PlaygroundPageProps) => {
  const { id, jobId, replay, stack } = await searchParams;
  const requestHeaders = await headers();

  if (!id) {
    redirect('/plan');
  }

  // The session cookie is set on the API origin (cross-site, Partitioned) and is
  // invisible to a web-origin server render, so an SSR 401 gate would redirect
  // authenticated users. Render the shell; CodePlayground loads the
  // backend-protected data client-side with credentials.
  const { codeGeneration, sandboxControl } = await fetchCodeGenerationById(
    id,
    requestHeaders.get('cookie') ?? ''
  );

  // `codeGeneration` is null on the cross-site SSR fetch, so its techStack is
  // unknown here — the approve flow forwards the plan's stack via `?stack=` so
  // the correct starter template renders immediately (before codegen streams)
  // instead of always defaulting to vite.
  const starterFiles = await readStarterFilesForTechStack(stack ?? codeGeneration?.techStack);
  const replayMode = replay === '1';

  return (
    <main className="bg-cream text-ink relative isolate h-svh overflow-hidden px-2 py-2 sm:px-3 sm:py-3">
      <BuilderBackdrop />
      <CodePlayground
        initialCodeGeneration={codeGeneration}
        initialSandboxControl={sandboxControl ?? null}
        initialStarterFiles={starterFiles}
        jobId={jobId ?? null}
        replayMode={replayMode}
      />
    </main>
  );
};

export default PlaygroundPage;
