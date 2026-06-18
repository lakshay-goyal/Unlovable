import type { CodeGenerationResponse } from '@repo/types';

import { fetchBackend } from '@/shared/api/backend-api';

interface FetchCodeGenerationResult {
  response: Response;
  codeGeneration: CodeGenerationResponse['data']['codeGeneration'] | null;
  sandboxControl: CodeGenerationResponse['data']['sandboxControl'] | null;
}

export async function fetchCodeGenerationById(
  id: string,
  cookie: string
): Promise<FetchCodeGenerationResult> {
  const response = await fetchBackend(`/api/code-generations/${encodeURIComponent(id)}`, {
    headers: {
      cookie,
    },
  });

  const payload = (await response.json().catch(() => null)) as CodeGenerationResponse | null;

  // Error responses use the envelope `{ success, statusCode, message }` with no
  // `data` key (see backend ResponseWriter.error). In prod the session cookie is
  // cross-site/Partitioned and invisible to this web-origin SSR fetch, so it gets
  // a 401 error body — guard `data` too or `.codeGeneration` throws and crashes
  // the Server Components render. Nulls here let CodePlayground load client-side.
  // The success type marks `data` required, so the chain trips no-unnecessary-condition.
  /* eslint-disable @typescript-eslint/no-unnecessary-condition */
  const codeGeneration = payload?.data?.codeGeneration ?? null;
  const sandboxControl = payload?.data?.sandboxControl ?? null;
  /* eslint-enable @typescript-eslint/no-unnecessary-condition */

  return { response, codeGeneration, sandboxControl };
}
