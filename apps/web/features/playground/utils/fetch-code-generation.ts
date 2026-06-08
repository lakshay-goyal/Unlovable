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

  return {
    response,
    codeGeneration: payload?.data.codeGeneration ?? null,
    sandboxControl: payload?.data.sandboxControl ?? null,
  };
}
