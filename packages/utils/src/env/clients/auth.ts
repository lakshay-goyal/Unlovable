import { DEFAULT_AUTH_SCHEME } from '@repo/utils/constants/network/network';

import type { Environment } from '@repo/utils/env/secrets/types';

export function readAuthConfiguration(environment: Environment = process.env) {
  const baseURL = environment.BETTER_AUTH_URL;
  return {
    baseURL,
    secret: environment.BETTER_AUTH_SECRET,
    googleClientId: environment.GOOGLE_CLIENT_ID ?? environment.GOOGLE_WEB_CLIENT_ID,
    googleClientSecret: environment.GOOGLE_CLIENT_SECRET,
    githubClientId: environment.GITHUB_CLIENT_ID,
    githubClientSecret: environment.GITHUB_CLIENT_SECRET,
    jwtIssuer: environment.BETTER_AUTH_JWT_ISSUER ?? baseURL,
    jwtAudience: environment.BETTER_AUTH_JWT_AUDIENCE ?? DEFAULT_AUTH_SCHEME,
  };
}
