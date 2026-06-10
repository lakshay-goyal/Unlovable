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

  const { response, codeGeneration, sandboxControl } = await fetchCodeGenerationById(
    id,
    requestHeaders.get('cookie') ?? ''
  );

  if (response.status === 401) {
    redirect('/signup');
  }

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
