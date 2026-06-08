import { env } from '../../../config/env';

function createStreamUrl(
  baseUrl: string,
  path: string,
  jobId: string,
  token: string
) {
  const url = new URL(path, baseUrl);

  if (url.protocol === 'http:') {
    url.protocol = 'ws:';
  } else if (url.protocol === 'https:') {
    url.protocol = 'wss:';
  }

  url.searchParams.set('jobId', jobId);
  url.searchParams.set('token', token);

  return url.toString();
}

export class PlanStreamUrlService {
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
