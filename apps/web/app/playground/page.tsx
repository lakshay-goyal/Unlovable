import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { CodePlayground } from '@/features/playground/components/code-playground';
import { fetchCodeGenerationById } from '@/features/playground/utils/fetch-code-generation';
import { readStarterFilesForTechStack } from '@/features/playground/utils/starter-files';

export const dynamic = 'force-dynamic';

interface PlaygroundPageProps {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
    replay?: string;
  }>;
}

const PlaygroundPage = async ({ searchParams }: PlaygroundPageProps) => {
  const { id, jobId, replay } = await searchParams;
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

  const starterFiles = await readStarterFilesForTechStack(codeGeneration?.techStack);
  const replayMode = replay === '1';

  return (
    <main className="h-svh overflow-hidden bg-[#f7f7f6] px-4 py-4 text-[#252525]">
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
