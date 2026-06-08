import { fetchBackend } from '@/shared/api/backend-api';

import type { CodeGenerationResponse } from '@repo/types';

export async function fetchCodeGenerationById(id: string, cookie: string) {
  const response = await fetchBackend(
    `/api/code-generations/${encodeURIComponent(id)}`,
    {
      headers: {
        cookie,
      },
    }
  );

  const payload = (await response
    .json()
    .catch(() => null)) as CodeGenerationResponse | null;

  return {
    response,
    codeGeneration: payload?.data?.codeGeneration ?? null,
    sandboxControl: payload?.data?.sandboxControl ?? null,
  };
}
