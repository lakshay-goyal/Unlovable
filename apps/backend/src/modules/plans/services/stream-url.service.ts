import { env } from '@repo/utils/config/backend';

function createStreamUrl(baseUrl: string, path: string, jobId: string, token: string) {
  const url = new URL(path, baseUrl);

  // Type assertion needed because URL.protocol is read-only in TypeScript lib
  // but works at runtime
  if (url.protocol === 'http:') {
    (url as unknown as { protocol: string }).protocol = 'ws:';
  } else if (url.protocol === 'https:') {
    (url as unknown as { protocol: string }).protocol = 'wss:';
  }

  url.searchParams.set('jobId', jobId);
  url.searchParams.set('token', token);

  return url.toString();
}

class PlanStreamUrlService {
  getPlanStreamUrl(jobId: string, token: string) {
    return createStreamUrl(
      env.planOrchestratorWsUrl ?? env.planOrchestratorUrl,
      '/ws/plans',
      jobId,
      token
    );
  }

  getCodeGenerationStreamUrl(jobId: string, token: string) {
    return createStreamUrl(
      env.codegenOrchestratorWsUrl ?? env.codegenOrchestratorUrl,
      '/ws/codegen',
      jobId,
      token
    );
  }
}

export const planStreamUrlService = new PlanStreamUrlService();
