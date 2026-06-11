import { expo } from '@better-auth/expo';
import { db } from '@repo/db';
import * as schema from '@repo/db/schema';
import bcrypt from 'bcryptjs';
import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer, jwt } from 'better-auth/plugins';

import { getTrustedOrigins } from './origins';

const baseURL = process.env.BETTER_AUTH_URL;
const secret = process.env.BETTER_AUTH_SECRET;
const googleClientId = process.env.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_WEB_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const githubClientId = process.env.GITHUB_CLIENT_ID;
const githubClientSecret = process.env.GITHUB_CLIENT_SECRET;
const jwtIssuer = process.env.BETTER_AUTH_JWT_ISSUER ?? baseURL;
const jwtAudience = process.env.BETTER_AUTH_JWT_AUDIENCE ?? 'unlovable';

function getSocialProviders(): BetterAuthOptions['socialProviders'] {
  return {
    ...(googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            accessType: 'offline',
            prompt: 'consent',
          },
        }
      : {}),
    ...(githubClientId && githubClientSecret
      ? {
          github: {
            clientId: githubClientId,
            clientSecret: githubClientSecret,
          },
        }
      : {}),
  };
}

const authOptions: BetterAuthOptions = {
  appName: 'Unlovable',
  ...(baseURL ? { baseURL } : {}),
  ...(secret ? { secret } : {}),
  trustedOrigins: getTrustedOrigins(),
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    password: {
      hash: async (password) => await bcrypt.hash(password, 12),
      verify: async ({ hash, password }) => await bcrypt.compare(password, hash),
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5,
      strategy: 'jwt',
    },
  },
  account: {
    updateAccountOnSignIn: true,
  },
  plugins: [
    expo(),
    bearer(),
    jwt({
      jwt: {
        ...(jwtIssuer ? { issuer: jwtIssuer } : {}),
        audience: jwtAudience,
        expirationTime: '15m',
        definePayload: ({ user, session }) => {
          return {
            sub: user.id,
            email: user.email,
            name: user.name,
            sid: session.id,
          };
        },
      },
    }),
  ],
  socialProviders: getSocialProviders(),
};

export const auth: Auth = betterAuth(authOptions);

export type AuthInstance = typeof auth;
export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
