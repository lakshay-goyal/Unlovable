import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { CodePlayground } from '@/features/playground/components/code-playground';
import { fetchCodeGenerationById } from '@/features/playground/utils/fetch-code-generation';
import { readStarterFilesForTechStack } from '@/features/playground/utils/starter-files';
import { Navbar } from '@/shared/components/layout/navbar';

export const dynamic = 'force-dynamic';

interface PlaygroundPageProps {
  searchParams: Promise<{
    id?: string;
    jobId?: string;
  }>;
}

const PlaygroundPage = async ({ searchParams }: PlaygroundPageProps) => {
  const { id, jobId } = await searchParams;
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

  return (
    <>
      <Navbar />
      <main className="h-[calc(100svh-7rem)] overflow-hidden bg-[#f7f7f6] px-4 py-4 text-[#252525]">
        <CodePlayground
          initialCodeGeneration={codeGeneration}
          initialSandboxControl={sandboxControl ?? null}
          initialStarterFiles={starterFiles}
          jobId={jobId ?? null}
        />
      </main>
    </>
  );
};

export default PlaygroundPage;
